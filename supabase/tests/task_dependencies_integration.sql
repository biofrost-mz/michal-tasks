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
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE TABLE public.workspaces (id uuid PRIMARY KEY);
CREATE FUNCTION public.user_workspace_ids() RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT array_agg(workspace_id) FROM public.workspace_members WHERE user_id=auth.uid()
$$;
CREATE FUNCTION public.user_editor_workspace_ids() RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT array_agg(workspace_id) FROM public.workspace_members WHERE user_id=auth.uid() AND role IN ('owner','admin','member')
$$;
CREATE TABLE public.tasks(workspace_id uuid, id uuid, UNIQUE(workspace_id,id));
\ir ../migrations/20261228153000_task_dependencies.sql
INSERT INTO public.workspace_members VALUES
 (md5('a')::uuid,md5('me')::uuid,'member'),
 (md5('a')::uuid,md5('reader')::uuid,'viewer'),
 (md5('b')::uuid,md5('other')::uuid,'owner');
INSERT INTO public.tasks SELECT md5('a')::uuid,md5(n::text)::uuid FROM generate_series(1,3) n;
INSERT INTO public.tasks VALUES(md5('b')::uuid,md5('4')::uuid);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',md5('me')::uuid::text,true);
DO $$
DECLARE a uuid:=md5('a')::uuid; t uuid:=md5('1')::uuid; u uuid:=md5('2')::uuid; v uuid:=md5('3')::uuid;
BEGIN
 INSERT INTO task_dependencies VALUES (a,t,u),(a,u,v);
 BEGIN
  INSERT INTO task_dependencies VALUES (a,v,t);
  RAISE EXCEPTION 'cycle accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'dependency_cycle' THEN RAISE; END IF; END;
 BEGIN
  INSERT INTO task_dependencies VALUES (a,t,md5('4')::uuid);
  RAISE EXCEPTION 'foreign task accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',md5('other')::uuid::text,true);
 IF EXISTS(SELECT FROM task_dependencies) THEN RAISE EXCEPTION 'wrong workspace'; END IF;
 PERFORM set_config('request.jwt.claim.sub',md5('reader')::uuid::text,true);
 BEGIN
  INSERT INTO task_dependencies VALUES (a,t,v);
  RAISE EXCEPTION 'viewer write';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'dependency_forbidden' THEN RAISE; END IF; END;
 DELETE FROM task_dependencies;
 IF (SELECT count(*) FROM task_dependencies)<>2 THEN RAISE EXCEPTION 'viewer delete'; END IF;
 PERFORM set_config('request.jwt.claim.sub',md5('me')::uuid::text,true);
 DELETE FROM task_dependencies;
 IF EXISTS(SELECT FROM task_dependencies) THEN RAISE EXCEPTION 'member delete'; END IF;
END $$;
ROLLBACK;
