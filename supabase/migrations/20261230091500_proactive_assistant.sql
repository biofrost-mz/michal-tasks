-- Private recommendations contain references only. The client can defer, never generate.
create table public.assistant_signals (
  workspace_id uuid not null,
  user_id uuid not null references auth.users on delete cascade,
  task_id uuid not null,
  kind text not null check (kind in ('waiting','next','ready')),
  task_updated_at timestamptz not null,
  generated_at timestamptz not null default now(),
  muted_until timestamptz,
  primary key (workspace_id,user_id,task_id,kind),
  foreign key (workspace_id,task_id) references public.tasks(workspace_id,id) on delete cascade
);
alter table public.assistant_signals enable row level security;
revoke all on public.assistant_signals from public,anon,authenticated;
grant select,update(muted_until) on public.assistant_signals to authenticated;
create policy personal on public.assistant_signals to authenticated
  using (user_id=(select auth.uid()) and workspace_id=any(public.user_editor_workspace_ids()))
  with check (user_id=(select auth.uid()) and workspace_id=any(public.user_editor_workspace_ids()));

create function plan_internal.refresh_assistant_signals() returns void
language plpgsql security invoker set search_path='' as $$
begin
  if not pg_try_advisory_xact_lock(hashtext('zentero.assistant_signals')) then return; end if;
  with candidates as materialized (
    select t.workspace_id,u.user_id,t.id,t.updated_at,
      case when t.status='waiting' then 'waiting' when t.status='done' then 'next' else 'ready' end kind
    from public.user_preferences u
    join public.workspace_members m using(workspace_id,user_id)
    join public.tasks t on t.workspace_id=u.workspace_id and coalesce(t.assignee_user_id,t.created_by,t.owner)=u.user_id
    left join public.projects p on p.workspace_id=t.workspace_id and p.id=t.project_id
    where u.key='space:'||u.workspace_id::text and m.role in ('owner','admin','member')
      and u.value @> '{"features":{"ai":true},"ai":{"proactive":true}}'::jsonb
      and (u.value->'suggestions') is distinct from 'false'::jsonb
      and (t.project_id is null or (p.status='active' and jsonb_typeof(u.value#>'{ai,excluded}')='array'
        and not ((u.value#>'{ai,excluded}') ? t.project_id::text)))
      and t.updated_at is not null and (
        (t.status='waiting' and t.updated_at<=now()-interval '7 days' and u.value @> '{"ai":{"follow":true}}'::jsonb)
        or (t.status='done' and p.id is not null and t.completed_at>=now()-interval '7 days'
          and not exists (select from public.tasks x where x.workspace_id=t.workspace_id and x.project_id=p.id
            and x.status<>'deleted' and (x.status<>'done' or (x.completed_at,x.id)>(t.completed_at,t.id))))
        or (t.status='todo' and exists (
          select from public.task_dependencies d join public.tasks x on x.id=d.prerequisite_id and x.workspace_id=d.workspace_id
          where d.workspace_id=t.workspace_id and d.task_id=t.id
          group by d.task_id having bool_and(x.status='done') and max(x.completed_at)>=now()-interval '3 days'
          and bool_and(x.project_id is null or not ((u.value#>'{ai,excluded}') ? x.project_id::text))))
      )
  ), written as (
    insert into public.assistant_signals as s(workspace_id,user_id,task_id,kind,task_updated_at)
    select workspace_id,user_id,id,kind,updated_at from candidates
    on conflict(workspace_id,user_id,task_id,kind) do update
      set task_updated_at=excluded.task_updated_at,generated_at=now(),muted_until=null
      where s.task_updated_at<>excluded.task_updated_at
  )
  delete from public.assistant_signals s where not exists (
    select from candidates c where (c.workspace_id,c.user_id,c.id,c.kind)=(s.workspace_id,s.user_id,s.task_id,s.kind));
end $$;
revoke all on function plan_internal.refresh_assistant_signals() from public,anon,authenticated;
-- Local test databases may lack pg_cron.
do $$
begin
  if to_regnamespace('cron') is not null then
    perform cron.schedule('zentero-proactive','17 * * * *','select plan_internal.refresh_assistant_signals()');
  end if;
end $$;
