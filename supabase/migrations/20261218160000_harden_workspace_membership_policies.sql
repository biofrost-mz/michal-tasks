-- Odstranění starších, ručně vytvořených RLS pravidel pro členství a pozvánky.
--
-- Pravidla níže existovala jen na živé databázi (nejsou v žádné předchozí migraci)
-- a byla permisivní, tedy se sčítala s přísnějšími pravidly members_* a invites_*:
--   "Join workspace"  INSERT do workspace_members s jedinou podmínkou user_id = auth.uid():
--                     kdokoli přihlášený se mohl vložit do libovolného prostoru s libovolnou rolí.
--   "View invites"    SELECT na workspace_invites s "... OR true": pozvánky všech prostorů
--                     (e-mail, role, ID prostoru) četl kdokoli přihlášený.
--   "Manage members"  ALL pro owner/admin: správce mohl zvýšit sám sebe na vlastníka
--                     nebo změnit či odebrat vlastníka.
--   "Manage invites"  ALL pro owner/admin: správce mohl vytvářet nebo měnit pozvánky na roli admin.
--
-- Zůstávají pravidla members_select/insert/update/delete a invites_select/insert/delete.
-- Doplňuje se:
--   members_insert_new_workspace  zakladatel nového prostoru (workspaces.created_by) se smí
--                                 vložit jako owner, jen dokud prostor nemá žádného člena
--                                 (potřebuje workspaceService.createWorkspace).
--   members_insert                zpřísněno stejně jako members_update (správce nepřidá vlastníka
--                                 ani dalšího správce).
--   invites_update                zrušení pozvánky (revoked_at) dříve umožňovalo jen "Manage invites".
--
-- Návrat (rollback) – obnoví původní stav živé databáze k 18. 12. 2026:
--   DROP POLICY IF EXISTS members_insert_new_workspace ON public.workspace_members;
--   DROP POLICY IF EXISTS invites_update ON public.workspace_invites;
--   DROP POLICY IF EXISTS members_insert ON public.workspace_members;
--   CREATE POLICY members_insert ON public.workspace_members FOR INSERT
--     WITH CHECK (workspace_id = ANY (public.user_admin_workspace_ids()));
--   CREATE POLICY "Join workspace" ON public.workspace_members FOR INSERT
--     WITH CHECK (auth.uid() = user_id);
--   CREATE POLICY "Manage members" ON public.workspace_members
--     USING (public.workspace_role(workspace_id, auth.uid()) = ANY (ARRAY['owner','admin']))
--     WITH CHECK (public.workspace_role(workspace_id, auth.uid()) = ANY (ARRAY['owner','admin']));
--   CREATE POLICY "View invites" ON public.workspace_invites FOR SELECT
--     USING (public.is_workspace_member(workspace_id, auth.uid()) OR true);
--   CREATE POLICY "Manage invites" ON public.workspace_invites
--     USING (public.workspace_role(workspace_id, auth.uid()) = ANY (ARRAY['owner','admin']))
--     WITH CHECK (public.workspace_role(workspace_id, auth.uid()) = ANY (ARRAY['owner','admin']));
--   DROP FUNCTION IF EXISTS public.can_claim_new_workspace(uuid);

CREATE OR REPLACE FUNCTION public.can_claim_new_workspace(p_workspace_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
           SELECT 1 FROM public.workspaces AS w
           WHERE w.id = p_workspace_id AND w.created_by = auth.uid()
         )
     AND NOT EXISTS (
           SELECT 1 FROM public.workspace_members AS m
           WHERE m.workspace_id = p_workspace_id
         );
$$;

REVOKE ALL ON FUNCTION public.can_claim_new_workspace(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_claim_new_workspace(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.can_claim_new_workspace(uuid) TO authenticated;

DROP POLICY IF EXISTS "Join workspace" ON public.workspace_members;
DROP POLICY IF EXISTS "Manage members" ON public.workspace_members;
DROP POLICY IF EXISTS "View invites" ON public.workspace_invites;
DROP POLICY IF EXISTS "Manage invites" ON public.workspace_invites;

DROP POLICY IF EXISTS members_insert_new_workspace ON public.workspace_members;
CREATE POLICY members_insert_new_workspace ON public.workspace_members
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND role = 'owner'
    AND public.can_claim_new_workspace(workspace_id)
  );

DROP POLICY IF EXISTS members_insert ON public.workspace_members;
CREATE POLICY members_insert ON public.workspace_members
  FOR INSERT TO authenticated
  WITH CHECK (
    workspace_id = ANY (public.user_admin_workspace_ids())
    AND role <> 'owner'
    AND (
      workspace_id = ANY (public.user_owner_workspace_ids())
      OR role <> ALL (ARRAY['owner', 'admin'])
    )
  );

DROP POLICY IF EXISTS invites_update ON public.workspace_invites;
CREATE POLICY invites_update ON public.workspace_invites
  FOR UPDATE TO authenticated
  USING (
    workspace_id = ANY (public.user_admin_workspace_ids())
    AND (
      workspace_id = ANY (public.user_owner_workspace_ids())
      OR role <> ALL (ARRAY['owner', 'admin'])
    )
  )
  WITH CHECK (
    workspace_id = ANY (public.user_admin_workspace_ids())
    AND role <> 'owner'
    AND (
      workspace_id = ANY (public.user_owner_workspace_ids())
      OR role <> ALL (ARRAY['owner', 'admin'])
    )
  );
