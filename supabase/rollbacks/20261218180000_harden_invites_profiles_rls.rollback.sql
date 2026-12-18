-- Rollback migrace 20261218180000_harden_invites_profiles_rls.sql.
-- Obnoví širší starší pravidla (pozvánky čte každý člen, profily čte kdokoli přihlášený,
-- admin smí upravit prostor). Použít jen při prokázané regresi a hned připravit náhradní opravu.
-- Opravu RPC pozvánek (kvalifikované extensions.*) záměrně NEvrací — původní verze nefungovala.

BEGIN;

DROP POLICY IF EXISTS invites_select ON public.workspace_invites;
CREATE POLICY invites_select ON public.workspace_invites FOR SELECT
  USING (workspace_id = ANY (public.user_workspace_ids()));

DROP POLICY IF EXISTS invites_delete ON public.workspace_invites;
CREATE POLICY invites_delete ON public.workspace_invites FOR DELETE
  USING (workspace_id = ANY (public.user_admin_workspace_ids()));

DROP POLICY IF EXISTS "Profiles readable" ON public.user_profiles;
CREATE POLICY "Profiles readable" ON public.user_profiles FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Update workspace" ON public.workspaces;
CREATE POLICY "Update workspace" ON public.workspaces FOR UPDATE
  USING (public.workspace_role(id, auth.uid()) = ANY (ARRAY['owner'::text, 'admin'::text]));

COMMIT;
