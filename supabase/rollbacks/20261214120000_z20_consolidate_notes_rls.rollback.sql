-- Rollback šablona pro Z20 (20261214120000_z20_consolidate_notes_rls.sql)
-- POZOR: Před případným spuštěním migrace Z20 je nutné uložit přesné definice
-- původních 3 starších politik na public.notes z živé DB pomocí:
--   SELECT policyname, permissive, roles, cmd, qual, with_check
--   FROM pg_policies
--   WHERE schemaname = 'public' AND tablename = 'notes'
--   ORDER BY policyname;
-- a doplnit je níže místo zástupných komentářů.

BEGIN;

-- 1. Obnova předchozí definice helperů (bez SET search_path, původní granty)
CREATE OR REPLACE FUNCTION public.user_workspace_ids()
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT COALESCE(array_agg(workspace_id), '{}')
  FROM workspace_members
  WHERE user_id = auth.uid();
$$;

GRANT EXECUTE ON FUNCTION public.user_workspace_ids() TO PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.user_editor_workspace_ids()
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT COALESCE(array_agg(workspace_id), '{}')
  FROM workspace_members
  WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'member');
$$;

REVOKE ALL ON FUNCTION public.user_editor_workspace_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.user_editor_workspace_ids() TO anon, authenticated, service_role;

-- 2. Obnova kanonických politik na public.notes bez explicitního TO authenticated
DROP POLICY IF EXISTS "notes_select" ON public.notes;
CREATE POLICY "notes_select" ON public.notes FOR SELECT
  USING (workspace_id = ANY(public.user_workspace_ids()));

DROP POLICY IF EXISTS "notes_insert" ON public.notes;
CREATE POLICY "notes_insert" ON public.notes FOR INSERT
  WITH CHECK (workspace_id = ANY(public.user_editor_workspace_ids()));

DROP POLICY IF EXISTS "notes_update" ON public.notes;
CREATE POLICY "notes_update" ON public.notes FOR UPDATE
  USING (workspace_id = ANY(public.user_editor_workspace_ids()))
  WITH CHECK (workspace_id = ANY(public.user_editor_workspace_ids()));

DROP POLICY IF EXISTS "notes_delete" ON public.notes;
CREATE POLICY "notes_delete" ON public.notes FOR DELETE
  USING (workspace_id = ANY(public.user_editor_workspace_ids()));

-- 3. Zde případně obnovit přesné exportované CREATE POLICY pro:
--    - "Manage notes"
--    - "View notes"
--    - "owner"
--    (Použít jen v případě nouzového rollbacku, nikoli automaticky při běžné aplikační chybě.)

COMMIT;
