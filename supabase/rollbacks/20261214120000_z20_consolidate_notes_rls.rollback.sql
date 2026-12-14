-- Přesný rollback pro Z20 (20261214120000_z20_consolidate_notes_rls.sql),
-- sestavený z reálného exportu živé Supabase databáze dne 2026-12-14.
-- POZOR: Použít výhradně při nouzovém rollbacku, nikoli automaticky při běžné aplikační chybě
-- (obnovuje původní zranitelné překrývající se politiky a EXECUTE práva pro anon/PUBLIC).

BEGIN;

-- 1. Obnova původních definic helperů (bez SET search_path) a původních EXECUTE grantů
CREATE OR REPLACE FUNCTION public.user_workspace_ids()
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
AS $function$
  SELECT COALESCE(array_agg(workspace_id), '{}')
  FROM workspace_members
  WHERE user_id = auth.uid();
$function$;

GRANT EXECUTE ON FUNCTION public.user_workspace_ids() TO PUBLIC;
GRANT EXECUTE ON FUNCTION public.user_workspace_ids() TO anon;
GRANT EXECUTE ON FUNCTION public.user_workspace_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_workspace_ids() TO service_role;

CREATE OR REPLACE FUNCTION public.user_editor_workspace_ids()
 RETURNS uuid[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
AS $function$
  SELECT COALESCE(array_agg(workspace_id), '{}')
  FROM workspace_members
  WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'member');
$function$;

REVOKE ALL ON FUNCTION public.user_editor_workspace_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.user_editor_workspace_ids() TO anon;
GRANT EXECUTE ON FUNCTION public.user_editor_workspace_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_editor_workspace_ids() TO service_role;

-- 2. Obnova všech sedmi původních RLS politik na public.notes (role public)
DROP POLICY IF EXISTS "notes_select" ON public.notes;
CREATE POLICY "notes_select" ON public.notes
  AS PERMISSIVE FOR SELECT TO public
  USING ((workspace_id = ANY (user_workspace_ids())));

DROP POLICY IF EXISTS "notes_insert" ON public.notes;
CREATE POLICY "notes_insert" ON public.notes
  AS PERMISSIVE FOR INSERT TO public
  WITH CHECK ((workspace_id = ANY (user_editor_workspace_ids())));

DROP POLICY IF EXISTS "notes_update" ON public.notes;
CREATE POLICY "notes_update" ON public.notes
  AS PERMISSIVE FOR UPDATE TO public
  USING ((workspace_id = ANY (user_editor_workspace_ids())))
  WITH CHECK ((workspace_id = ANY (user_editor_workspace_ids())));

DROP POLICY IF EXISTS "notes_delete" ON public.notes;
CREATE POLICY "notes_delete" ON public.notes
  AS PERMISSIVE FOR DELETE TO public
  USING ((workspace_id = ANY (user_editor_workspace_ids())));

DROP POLICY IF EXISTS "Manage notes" ON public.notes;
CREATE POLICY "Manage notes" ON public.notes
  AS PERMISSIVE FOR ALL TO public
  USING (((workspace_id IS NULL) OR can_write(workspace_id, auth.uid())))
  WITH CHECK (((workspace_id IS NULL) OR can_write(workspace_id, auth.uid())));

DROP POLICY IF EXISTS "View notes" ON public.notes;
CREATE POLICY "View notes" ON public.notes
  AS PERMISSIVE FOR SELECT TO public
  USING (((workspace_id IS NULL) OR is_workspace_member(workspace_id, auth.uid())));

DROP POLICY IF EXISTS "owner" ON public.notes;
CREATE POLICY "owner" ON public.notes
  AS PERMISSIVE FOR ALL TO public
  USING ((auth.uid() = owner));

COMMIT;
