-- Z20 Security Hotfix: Konsolidace RLS politik na public.notes a zabezpečení workspace helperů
-- 1. Ověří, že na public.notes neexistují poznámky s workspace_id IS NULL.
-- 2. Uzavře search_path na '' a plně kvalifikuje objekty u user_workspace_ids() a user_editor_workspace_ids().
-- 3. Odebere EXECUTE práva pro PUBLIC i anon (ponechá authenticated a service_role).
-- 4. Ponechá na public.notes výhradně 4 kanonické politiky (notes_select, notes_insert, notes_update, notes_delete)
--    a odstraní starší překrývající se politiky ("Manage notes", "View notes", "owner").

BEGIN;

DO $$
DECLARE
  null_ws_count bigint;
BEGIN
  SELECT COUNT(*) INTO null_ws_count
  FROM public.notes
  WHERE workspace_id IS NULL;

  IF null_ws_count > 0 THEN
    RAISE EXCEPTION 'Z20 abort: found % notes with workspace_id IS NULL', null_ws_count;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.user_workspace_ids()
RETURNS uuid[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(pg_catalog.array_agg(wm.workspace_id), '{}'::uuid[])
  FROM public.workspace_members AS wm
  WHERE wm.user_id = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.user_workspace_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.user_workspace_ids() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.user_editor_workspace_ids()
RETURNS uuid[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(pg_catalog.array_agg(wm.workspace_id), '{}'::uuid[])
  FROM public.workspace_members AS wm
  WHERE wm.user_id = auth.uid()
    AND wm.role IN ('owner', 'admin', 'member');
$$;

REVOKE ALL ON FUNCTION public.user_editor_workspace_ids() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.user_editor_workspace_ids() TO authenticated, service_role;

ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notes_select" ON public.notes;
CREATE POLICY "notes_select" ON public.notes FOR SELECT
  TO authenticated
  USING (workspace_id = ANY(public.user_workspace_ids()));

DROP POLICY IF EXISTS "notes_insert" ON public.notes;
CREATE POLICY "notes_insert" ON public.notes FOR INSERT
  TO authenticated
  WITH CHECK (workspace_id = ANY(public.user_editor_workspace_ids()));

DROP POLICY IF EXISTS "notes_update" ON public.notes;
CREATE POLICY "notes_update" ON public.notes FOR UPDATE
  TO authenticated
  USING (workspace_id = ANY(public.user_editor_workspace_ids()))
  WITH CHECK (workspace_id = ANY(public.user_editor_workspace_ids()));

DROP POLICY IF EXISTS "notes_delete" ON public.notes;
CREATE POLICY "notes_delete" ON public.notes FOR DELETE
  TO authenticated
  USING (workspace_id = ANY(public.user_editor_workspace_ids()));

DROP POLICY IF EXISTS "Manage notes" ON public.notes;
DROP POLICY IF EXISTS "View notes" ON public.notes;
DROP POLICY IF EXISTS "owner" ON public.notes;

DO $$
DECLARE
  unexpected_count integer;
  unexpected_names text;
BEGIN
  SELECT COUNT(*), pg_catalog.string_agg(policyname, ', ' ORDER BY policyname)
  INTO unexpected_count, unexpected_names
  FROM pg_catalog.pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'notes'
    AND policyname NOT IN ('notes_select', 'notes_insert', 'notes_update', 'notes_delete');

  IF unexpected_count > 0 THEN
    RAISE EXCEPTION 'Z20 abort: unexpected policies remain on public.notes: %', unexpected_names;
  END IF;
END $$;

COMMIT;
