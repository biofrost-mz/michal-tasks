-- Atomic tag studio changes. Existing workspace policies remain in force.
CREATE OR REPLACE FUNCTION public.tag_studio_change(
  p_workspace_id uuid, p_action text, p_tag_id uuid,
  p_target_id uuid DEFAULT NULL, p_snapshot jsonb DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  source public.tags%ROWTYPE;
  linked uuid[];
  affected integer;
BEGIN
  IF auth.uid() IS NULL OR NOT COALESCE(p_workspace_id = ANY(public.user_editor_workspace_ids()), false) THEN
    RAISE EXCEPTION 'Workspace access denied' USING ERRCODE = '42501';
  END IF;
  IF p_action = 'restore' THEN
    IF p_snapshot IS NULL OR p_snapshot->>'id' IS DISTINCT FROM p_tag_id::text
      OR p_snapshot->>'workspaceId' IS DISTINCT FROM p_workspace_id::text
      OR length(trim(p_snapshot->>'name')) NOT BETWEEN 1 AND 160
      OR NOT COALESCE(p_snapshot->>'color' ~ '^#[0-9A-Fa-f]{6}$', false)
      OR jsonb_typeof(p_snapshot->'taskIds') IS DISTINCT FROM 'array'
    THEN RAISE EXCEPTION 'Invalid tag snapshot'; END IF;
    SELECT COALESCE(array_agg(DISTINCT value::uuid), ARRAY[]::uuid[]) INTO linked
      FROM jsonb_array_elements_text(p_snapshot->'taskIds');
    IF EXISTS (SELECT 1 FROM unnest(linked) x LEFT JOIN public.tasks t ON t.id=x AND t.workspace_id=p_workspace_id WHERE t.id IS NULL)
    THEN RAISE EXCEPTION 'A linked task is no longer available'; END IF;
    IF EXISTS (SELECT 1 FROM public.tags WHERE workspace_id=p_workspace_id AND lower(trim(name))=lower(trim(p_snapshot->>'name')))
    THEN RAISE EXCEPTION 'Tag name already exists'; END IF;
    INSERT INTO public.tags (id,workspace_id,owner,created_by,name,color)
      VALUES (p_tag_id,p_workspace_id,auth.uid(),auth.uid(),trim(p_snapshot->>'name'),p_snapshot->>'color');
    INSERT INTO public.task_tags (task_id,tag_id,owner)
      SELECT x,p_tag_id,auth.uid() FROM unnest(linked) x;
    RETURN jsonb_build_object('id',p_tag_id,'taskIds',linked,'name',p_snapshot->>'name','color',p_snapshot->>'color','workspaceId',p_workspace_id);
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('delete','merge') THEN RAISE EXCEPTION 'Invalid action'; END IF;
  -- Acquire locks in deterministic order. FK checks for new task_tags inserts
  -- must wait until the transaction has finished.
  PERFORM id FROM public.tags WHERE workspace_id=p_workspace_id
    AND id IN (p_tag_id,p_target_id) ORDER BY id FOR UPDATE;
  SELECT * INTO STRICT source FROM public.tags WHERE id=p_tag_id AND workspace_id=p_workspace_id;
  SELECT COALESCE(array_agg(tt.task_id), ARRAY[]::uuid[]) INTO linked
    FROM public.task_tags tt JOIN public.tasks t ON t.id=tt.task_id
    WHERE tt.tag_id=p_tag_id AND t.workspace_id=p_workspace_id;
  IF p_action='merge' THEN
    IF p_target_id IS NULL OR p_target_id=p_tag_id OR NOT EXISTS (
      SELECT 1 FROM public.tags WHERE id=p_target_id AND workspace_id=p_workspace_id
    ) THEN RAISE EXCEPTION 'Invalid merge destination'; END IF;
    INSERT INTO public.task_tags (task_id,tag_id,owner)
      SELECT x,p_target_id,auth.uid() FROM unnest(linked) x ON CONFLICT (task_id,tag_id) DO NOTHING;
  END IF;
  DELETE FROM public.tags WHERE id=p_tag_id AND workspace_id=p_workspace_id;
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected<>1 THEN RAISE EXCEPTION 'Tag was not removed'; END IF;
  RETURN jsonb_build_object('id',source.id,'name',source.name,'color',source.color,
    'workspaceId',p_workspace_id,'taskIds',linked,'targetId',p_target_id);
END;
$$;
REVOKE ALL ON FUNCTION public.tag_studio_change(uuid,text,uuid,uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tag_studio_change(uuid,text,uuid,uuid,jsonb) TO authenticated;
