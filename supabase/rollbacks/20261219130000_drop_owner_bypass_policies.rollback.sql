-- Rollback migrace 20261219130000_drop_owner_bypass_policies.sql.
-- Obnoví NEBEZPEČNÁ pravidla *_own (zápis do cizího prostoru, obcházení členství).
-- Použít jen při prokázané regresi a hned připravit náhradní opravu.

BEGIN;

DROP POLICY IF EXISTS "Manage attachments" ON public.attachments;
DROP POLICY IF EXISTS "View attachments" ON public.attachments;
CREATE POLICY "Manage attachments" ON public.attachments AS PERMISSIVE FOR ALL TO public USING (((workspace_id IS NULL) OR can_write(workspace_id, auth.uid()))) WITH CHECK (((workspace_id IS NULL) OR can_write(workspace_id, auth.uid())));
CREATE POLICY "View attachments" ON public.attachments AS PERMISSIVE FOR SELECT TO public USING (((workspace_id IS NULL) OR is_workspace_member(workspace_id, auth.uid())));
CREATE POLICY projects_delete_own ON public.projects AS PERMISSIVE FOR DELETE TO public USING ((owner = auth.uid()));
CREATE POLICY projects_insert_own ON public.projects AS PERMISSIVE FOR INSERT TO public WITH CHECK ((owner = auth.uid()));
CREATE POLICY projects_select_own ON public.projects AS PERMISSIVE FOR SELECT TO public USING ((owner = auth.uid()));
CREATE POLICY projects_update_own ON public.projects AS PERMISSIVE FOR UPDATE TO public USING ((owner = auth.uid()));
CREATE POLICY projects_write_own ON public.projects AS PERMISSIVE FOR INSERT TO public WITH CHECK ((owner = auth.uid()));
CREATE POLICY tags_delete_own ON public.tags AS PERMISSIVE FOR DELETE TO public USING ((owner = auth.uid()));
CREATE POLICY tags_insert_own ON public.tags AS PERMISSIVE FOR INSERT TO public WITH CHECK ((owner = auth.uid()));
CREATE POLICY tags_select_own ON public.tags AS PERMISSIVE FOR SELECT TO public USING ((owner = auth.uid()));
CREATE POLICY tags_update_own ON public.tags AS PERMISSIVE FOR UPDATE TO public USING ((owner = auth.uid()));
CREATE POLICY tags_write_own ON public.tags AS PERMISSIVE FOR INSERT TO public WITH CHECK ((owner = auth.uid()));
CREATE POLICY task_tags_delete_own ON public.task_tags AS PERMISSIVE FOR DELETE TO public USING ((owner = auth.uid()));
CREATE POLICY task_tags_insert_own ON public.task_tags AS PERMISSIVE FOR INSERT TO public WITH CHECK ((owner = auth.uid()));
CREATE POLICY task_tags_select_own ON public.task_tags AS PERMISSIVE FOR SELECT TO public USING ((owner = auth.uid()));
CREATE POLICY task_tags_write_own ON public.task_tags AS PERMISSIVE FOR INSERT TO public WITH CHECK ((owner = auth.uid()));
CREATE POLICY tasks_delete_own ON public.tasks AS PERMISSIVE FOR DELETE TO public USING ((owner = auth.uid()));
CREATE POLICY tasks_insert_own ON public.tasks AS PERMISSIVE FOR INSERT TO public WITH CHECK ((owner = auth.uid()));
CREATE POLICY tasks_select_own ON public.tasks AS PERMISSIVE FOR SELECT TO public USING ((owner = auth.uid()));
CREATE POLICY tasks_update_own ON public.tasks AS PERMISSIVE FOR UPDATE TO public USING ((owner = auth.uid()));
CREATE POLICY tasks_write_own ON public.tasks AS PERMISSIVE FOR INSERT TO public WITH CHECK ((owner = auth.uid()));

COMMIT;
