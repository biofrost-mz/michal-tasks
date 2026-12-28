-- Rollback: revert frontend first. Keep rows and revoke client writes until re-enabled.
create table public.task_dependencies (
 workspace_id uuid not null,
 task_id uuid not null,
 prerequisite_id uuid not null,
 primary key(workspace_id,task_id,prerequisite_id),
 check(task_id <> prerequisite_id),
 foreign key(workspace_id,task_id) references public.tasks(workspace_id,id) on delete cascade,
 foreign key(workspace_id,prerequisite_id) references public.tasks(workspace_id,id) on delete cascade
);
create index task_dependencies_reverse on public.task_dependencies(workspace_id,prerequisite_id);
alter table public.task_dependencies enable row level security;
revoke all on public.task_dependencies from public,anon,authenticated;
grant select,insert,delete on public.task_dependencies to authenticated;
create policy dependencies_read on public.task_dependencies for select to authenticated
 using (workspace_id=any(public.user_workspace_ids()));
create policy dependencies_write on public.task_dependencies for all to authenticated
 using (workspace_id=any(public.user_editor_workspace_ids()))
 with check (workspace_id=any(public.user_editor_workspace_ids()));

create function public.check_task_dependency() returns trigger
 language plpgsql security invoker set search_path='' as $$
begin
 if (new.workspace_id=any(public.user_editor_workspace_ids())) is not true then
   raise exception 'dependency_forbidden';
 end if;
 -- Serialize concurrent edge additions in the same workspace before walking the graph.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.workspace_id::text,316));
 if exists (
   with recursive chain(id) as (
     select new.prerequisite_id
     union
     select d.prerequisite_id from public.task_dependencies d join chain c on d.task_id=c.id
      where d.workspace_id=new.workspace_id
   ) select 1 from chain where id=new.task_id
 ) then raise exception 'dependency_cycle'; end if;
 return new;
end $$;
revoke all on function public.check_task_dependency() from public,anon,authenticated;
create trigger check_task_dependency before insert on public.task_dependencies
 for each row execute function public.check_task_dependency();
