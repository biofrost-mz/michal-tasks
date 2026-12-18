-- PostgreSQL combines permissive policies with OR. Keep the existing
-- projects_delete owner/admin policy as the single DELETE policy.
DROP POLICY IF EXISTS "Delete projects" ON public.projects;

-- Application deletion normally moves a project to the trash using UPDATE.
-- Preserve editing for workspace members while requiring owner/admin for
-- this particular state transition. Service-role maintenance still works.
CREATE OR REPLACE FUNCTION public.guard_project_trash_transition()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'deleted'
     AND OLD.status IS DISTINCT FROM NEW.status
     AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role')
     AND NOT (
       COALESCE(OLD.workspace_id = ANY(public.user_admin_workspace_ids()), false)
       AND COALESCE(NEW.workspace_id = ANY(public.user_admin_workspace_ids()), false)
     ) THEN
    RAISE EXCEPTION 'Only a workspace owner or administrator may delete a project'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_project_trash_transition ON public.projects;
CREATE TRIGGER guard_project_trash_transition
BEFORE UPDATE OF status ON public.projects
FOR EACH ROW EXECUTE FUNCTION public.guard_project_trash_transition();
