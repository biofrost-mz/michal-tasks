-- Run only against an empty, isolated PostgreSQL database.
BEGIN;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT NULLIF(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE TABLE public.workspace_members (workspace_id uuid,user_id uuid,role text,PRIMARY KEY(workspace_id,user_id));
CREATE FUNCTION public.user_admin_workspace_ids() RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT COALESCE(array_agg(workspace_id),ARRAY[]::uuid[]) FROM public.workspace_members WHERE user_id=auth.uid() AND role IN ('owner','admin')
$$;
CREATE FUNCTION public.can_write(w uuid,u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.workspace_members WHERE workspace_id=w AND user_id=u AND role IN ('owner','admin','member'))
$$;
CREATE FUNCTION public.can_read(w uuid,u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.workspace_members WHERE workspace_id=w AND user_id=u)
$$;
CREATE TABLE public.projects (id uuid PRIMARY KEY, workspace_id uuid NOT NULL, name text NOT NULL, status text NOT NULL);
CREATE TABLE public.tasks (id uuid PRIMARY KEY,project_id uuid REFERENCES public.projects ON DELETE SET NULL);
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
CREATE POLICY projects_select ON public.projects FOR SELECT TO authenticated USING(public.can_read(workspace_id,auth.uid()));
CREATE POLICY projects_update ON public.projects FOR UPDATE TO authenticated USING(public.can_write(workspace_id,auth.uid())) WITH CHECK(public.can_write(workspace_id,auth.uid()));
CREATE POLICY projects_delete ON public.projects FOR DELETE TO authenticated USING(workspace_id=ANY(public.user_admin_workspace_ids()));
CREATE POLICY "Delete projects" ON public.projects FOR DELETE TO authenticated USING(public.can_write(workspace_id,auth.uid()));
GRANT SELECT,UPDATE,DELETE ON public.projects TO authenticated;
\ir ../migrations/20261219150000_project_delete_owner_admin.sql

INSERT INTO public.workspace_members VALUES
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','owner'),
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','admin'),
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000003','member'),
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000004','viewer'),
 ('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000005','owner');
INSERT INTO public.projects VALUES
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Project','active'),
 ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','Other project','active'),
 ('30000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000002','Foreign project','active');
INSERT INTO public.tasks VALUES ('40000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000003',true);
DO $$
BEGIN
 UPDATE public.projects SET status='archived',name='Edited' WHERE id='30000000-0000-0000-0000-000000000001';
 IF NOT FOUND THEN RAISE EXCEPTION 'member cannot edit/archive'; END IF;
 BEGIN
   UPDATE public.projects SET status='deleted' WHERE id='30000000-0000-0000-0000-000000000001';
   RAISE EXCEPTION 'member moved project to trash';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 DELETE FROM public.projects WHERE id='30000000-0000-0000-0000-000000000001';
 IF FOUND THEN RAISE EXCEPTION 'member deleted project'; END IF;
 UPDATE public.projects SET name='wrong' WHERE id='30000000-0000-0000-0000-000000000003';
 IF FOUND THEN RAISE EXCEPTION 'cross-workspace edit'; END IF;
END $$;

SELECT set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000004',true);
DO $$
BEGIN
 UPDATE public.projects SET name='wrong' WHERE id='30000000-0000-0000-0000-000000000001';
 IF FOUND THEN RAISE EXCEPTION 'viewer edited project'; END IF;
 DELETE FROM public.projects WHERE id='30000000-0000-0000-0000-000000000001';
 IF FOUND THEN RAISE EXCEPTION 'viewer deleted project'; END IF;
END $$;

SELECT set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000002',true);
DO $$
BEGIN
 UPDATE public.projects SET status='deleted' WHERE id='30000000-0000-0000-0000-000000000001';
 IF NOT FOUND THEN RAISE EXCEPTION 'admin cannot move project to trash'; END IF;
 DELETE FROM public.projects WHERE id='30000000-0000-0000-0000-000000000001';
 IF NOT FOUND THEN RAISE EXCEPTION 'admin cannot delete project'; END IF;
 DELETE FROM public.projects WHERE id='30000000-0000-0000-0000-000000000003';
 IF FOUND THEN RAISE EXCEPTION 'admin deleted a foreign project'; END IF;
END $$;

SELECT set_config('request.jwt.claim.sub','20000000-0000-0000-0000-000000000001',true);
DO $$
BEGIN
 UPDATE public.projects SET status='deleted' WHERE id='30000000-0000-0000-0000-000000000002';
 IF NOT FOUND THEN RAISE EXCEPTION 'owner cannot move project to trash'; END IF;
 DELETE FROM public.projects WHERE id='30000000-0000-0000-0000-000000000002';
 IF NOT FOUND THEN RAISE EXCEPTION 'owner cannot delete project'; END IF;
END $$;
RESET ROLE;
DO $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.tasks WHERE project_id IS NULL) THEN RAISE EXCEPTION 'linked task lost'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.projects WHERE id='30000000-0000-0000-0000-000000000003') THEN RAISE EXCEPTION 'foreign project lost'; END IF;
END $$;
SELECT 'project deletion integration passed';
ROLLBACK;
