-- Rollback migrace 20261218160000_harden_workspace_membership_policies.sql.
-- Obnoví nebezpečná starší pravidla! Použít jen při prokázané regresi a hned připravit náhradní opravu.

DROP POLICY IF EXISTS members_insert_new_workspace ON public.workspace_members;
DROP POLICY IF EXISTS invites_update ON public.workspace_invites;
DROP POLICY IF EXISTS members_insert ON public.workspace_members;
CREATE POLICY members_insert ON public.workspace_members FOR INSERT
  WITH CHECK (workspace_id = ANY (public.user_admin_workspace_ids()));
CREATE POLICY "Join workspace" ON public.workspace_members FOR INSERT
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Manage members" ON public.workspace_members
  USING (public.workspace_role(workspace_id, auth.uid()) = ANY (ARRAY['owner','admin']))
  WITH CHECK (public.workspace_role(workspace_id, auth.uid()) = ANY (ARRAY['owner','admin']));
CREATE POLICY "View invites" ON public.workspace_invites FOR SELECT
  USING (public.is_workspace_member(workspace_id, auth.uid()) OR true);
CREATE POLICY "Manage invites" ON public.workspace_invites
  USING (public.workspace_role(workspace_id, auth.uid()) = ANY (ARRAY['owner','admin']))
  WITH CHECK (public.workspace_role(workspace_id, auth.uid()) = ANY (ARRAY['owner','admin']));
DROP FUNCTION IF EXISTS public.can_claim_new_workspace(uuid);
