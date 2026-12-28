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
\ir ../migrations/20261228190000_assistant_history.sql
insert into auth.users values (md5('a')::uuid),(md5('b')::uuid);
insert into public.workspaces values (md5('one')::uuid),(md5('two')::uuid);
insert into public.workspace_members values (md5('one')::uuid,md5('a')::uuid,'owner'),(md5('one')::uuid,md5('b')::uuid,'member'),(md5('two')::uuid,md5('b')::uuid,'viewer');
set local role authenticated;
select set_config('request.jwt.claim.sub',md5('a'),true);
insert into public.assistant_history(user_id,workspace_id,turns) values(auth.uid(),md5('one')::uuid,'[{}]');
do $$
begin
 begin
 insert into public.assistant_history(user_id,workspace_id,turns) values(auth.uid(),md5('two')::uuid,'[{}]');
 raise exception 'foreign workspace'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',md5('b'),true);
 if exists(select from public.assistant_history) then raise exception 'foreign read'; end if;
 delete from public.assistant_history;
 begin
 insert into public.assistant_history(user_id,workspace_id,turns) values(auth.uid(),md5('two')::uuid,'[{}]');
 raise exception 'viewer'; exception when insufficient_privilege then null; end;
 begin
 insert into public.assistant_history(user_id,workspace_id,turns) values(md5('a')::uuid,md5('one')::uuid,'[{}]');
 raise exception 'spoof'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',md5('a'),true);
 if (select count(*) from public.assistant_history)<>1 then raise exception 'missing'; end if;
 delete from public.assistant_history;
 if exists(select from public.assistant_history) then raise exception 'delete'; end if;
end $$;
rollback;
