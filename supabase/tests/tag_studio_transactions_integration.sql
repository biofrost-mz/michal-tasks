-- Run only against an empty, isolated PostgreSQL database.
BEGIN;
CREATE ROLE authenticated;
CREATE ROLE anon;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE TABLE public.workspace_members (workspace_id uuid,user_id uuid,role text,PRIMARY KEY(workspace_id,user_id));
CREATE FUNCTION public.user_editor_workspace_ids() RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT COALESCE(array_agg(workspace_id),ARRAY[]::uuid[]) FROM public.workspace_members WHERE user_id=auth.uid() AND role IN ('owner','admin','member')
$$;
CREATE TABLE public.tags (id uuid PRIMARY KEY,workspace_id uuid NOT NULL,owner uuid NOT NULL,created_by uuid NOT NULL,name text NOT NULL,color text NOT NULL);
CREATE TABLE public.tasks (id uuid PRIMARY KEY,workspace_id uuid NOT NULL,status text NOT NULL);
CREATE TABLE public.task_tags (task_id uuid REFERENCES public.tasks ON DELETE CASCADE,tag_id uuid REFERENCES public.tags ON DELETE CASCADE,owner uuid NOT NULL,PRIMARY KEY(task_id,tag_id));
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_tags ENABLE ROW LEVEL SECURITY;
CREATE POLICY tags_editor ON public.tags FOR ALL TO authenticated USING(workspace_id=ANY(public.user_editor_workspace_ids())) WITH CHECK(workspace_id=ANY(public.user_editor_workspace_ids()));
CREATE POLICY tasks_editor ON public.tasks FOR SELECT TO authenticated USING(workspace_id=ANY(public.user_editor_workspace_ids()));
CREATE POLICY task_tags_editor ON public.task_tags FOR ALL TO authenticated USING(EXISTS(SELECT 1 FROM public.tasks t WHERE t.id=task_id)) WITH CHECK(EXISTS(SELECT 1 FROM public.tasks t WHERE t.id=task_id));
GRANT SELECT,INSERT,UPDATE,DELETE ON public.tags,public.tasks,public.task_tags TO authenticated;
\ir ../migrations/20261219120000_tag_studio_transactions.sql
INSERT INTO public.workspace_members VALUES
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','owner'),
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','viewer');
INSERT INTO public.tasks VALUES
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','todo'),
 ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','deleted');
INSERT INTO public.tags VALUES
 ('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Zdroj','#123456'),
 ('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Cíl','#123456'),
 ('40000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Cizí','#123456');
INSERT INTO public.task_tags VALUES
 ('30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001'),
 ('30000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001'),
 ('30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',true);
DO $$
DECLARE ws uuid:='10000000-0000-0000-0000-000000000001';
 src uuid:='40000000-0000-0000-0000-000000000001';
 dest uuid:='40000000-0000-0000-0000-000000000002';
 foreign_tag uuid:='40000000-0000-0000-0000-000000000003';
 snap jsonb;
BEGIN
 BEGIN
   PERFORM public.tag_studio_change(ws,'merge',src,foreign_tag);
   RAISE EXCEPTION 'cross workspace merge allowed' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN NULL; END;
 IF (SELECT count(*) FROM public.task_tags WHERE tag_id=src)<>2 THEN RAISE EXCEPTION 'failed merge lost links'; END IF;
 PERFORM public.tag_studio_change(ws,'merge',src,dest);
 IF EXISTS(SELECT 1 FROM public.tags WHERE id=src) OR (SELECT count(*) FROM public.task_tags WHERE tag_id=dest)<>2 THEN RAISE EXCEPTION 'merge not atomic'; END IF;
 snap:=public.tag_studio_change(ws,'delete',dest);
 IF jsonb_array_length(snap->'taskIds')<>2 OR EXISTS(SELECT 1 FROM public.tags WHERE id=dest) THEN RAISE EXCEPTION 'snapshot incorrect'; END IF;
 PERFORM public.tag_studio_change(ws,'restore',dest,NULL,snap);
 IF (SELECT count(*) FROM public.task_tags WHERE tag_id=dest)<>2 THEN RAISE EXCEPTION 'restore lost links'; END IF;
 BEGIN
   PERFORM public.tag_studio_change(ws,'restore',dest,NULL,snap);
   RAISE EXCEPTION 'duplicate recovery allowed' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception OR unique_violation THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000002',true);
DO $$
BEGIN
 BEGIN
   PERFORM public.tag_studio_change('10000000-0000-0000-0000-000000000001','delete','40000000-0000-0000-0000-000000000002');
   RAISE EXCEPTION 'viewer allowed' USING ERRCODE='XX000';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SELECT 'tag studio transactions passed';
ROLLBACK;
