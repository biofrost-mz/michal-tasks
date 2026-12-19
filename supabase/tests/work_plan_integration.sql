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
\ir ../migrations/20261219180000_personal_work_plans.sql
INSERT INTO auth.users VALUES (md5('me')::uuid),(md5('owner')::uuid);
INSERT INTO public.workspaces VALUES (md5('a')::uuid),(md5('b')::uuid);
INSERT INTO public.workspace_members VALUES
 (md5('a')::uuid,md5('me')::uuid,'member'),
 (md5('a')::uuid,md5('owner')::uuid,'owner'),
 (md5('b')::uuid,md5('me')::uuid,'viewer');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',md5('me')::uuid::text,true);
DO $$
DECLARE old_rev uuid;
BEGIN
 INSERT INTO personal_work_plans(workspace_id,user_id) VALUES(md5('a')::uuid,auth.uid()) RETURNING revision INTO old_rev;
 UPDATE personal_work_plans SET plan='{"capacity":240}',revision=gen_random_uuid() WHERE revision=old_rev;
 IF NOT FOUND THEN RAISE EXCEPTION 'member update failed'; END IF;
 UPDATE personal_work_plans SET plan='{}' WHERE revision=old_rev;
 IF FOUND THEN RAISE EXCEPTION 'stale revision accepted'; END IF;
 BEGIN
   INSERT INTO personal_work_plans(workspace_id,user_id) VALUES(md5('b')::uuid,auth.uid());
   RAISE EXCEPTION 'viewer inserted plan';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
   INSERT INTO personal_work_plans(workspace_id,user_id) VALUES(md5('a')::uuid,md5('owner')::uuid);
   RAISE EXCEPTION 'foreign insert';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub',md5('owner')::uuid::text,true);
 IF EXISTS(SELECT FROM personal_work_plans) THEN RAISE EXCEPTION 'owner read another plan'; END IF;
 UPDATE personal_work_plans SET plan='{}';
 IF FOUND THEN RAISE EXCEPTION 'owner changed another plan'; END IF;
END $$;
RESET ROLE;
UPDATE workspace_members SET role='viewer' WHERE user_id=md5('me')::uuid;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',md5('me')::uuid::text,true);
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM personal_work_plans) THEN RAISE EXCEPTION 'viewer cannot read own plan'; END IF;
 UPDATE personal_work_plans SET plan='{}';
 IF FOUND THEN RAISE EXCEPTION 'viewer updated plan'; END IF;
END $$;
RESET ROLE;
DELETE FROM workspace_members WHERE user_id=md5('me')::uuid;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF EXISTS(SELECT FROM personal_work_plans) THEN RAISE EXCEPTION 'removed member access'; END IF;
END $$;
SELECT 'work plan RLS OK' AS result;
ROLLBACK;
