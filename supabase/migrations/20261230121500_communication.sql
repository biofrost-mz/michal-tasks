-- A single review is all-or-nothing. Lock in UUID order across clients.
create function public.record_task_replies(p_space uuid, p_batch uuid, p_contact uuid, p_changes jsonb)
returns int language plpgsql security invoker set search_path='' as $$
declare
  item jsonb; t public.tasks; sender public.directory_entries;
  action text; body text; who text; summary text; promised date; check_day date;
  event jsonb; changes int := 0;
  stamp bigint := floor(extract(epoch from statement_timestamp())*1000);
begin
  if (p_space=any(public.user_editor_workspace_ids())) is not true then raise insufficient_privilege; end if;
  if p_batch is null or jsonb_typeof(p_changes) is distinct from 'array'
    or jsonb_array_length(p_changes) not between 1 and 20 then raise invalid_parameter_value; end if;
  if p_contact is not null then
    select * into strict sender from public.directory_entries where workspace_id=p_space and id=p_contact;
  end if;
  for item in select value from jsonb_array_elements(p_changes) order by (value->>'id')::uuid loop
    select * into strict t from public.tasks where workspace_id=p_space and id=(item->>'id')::uuid for update;
    if t.status not in ('todo','doing','waiting')
      or t.title is distinct from item->>'title' or t.status is distinct from item->>'status'
      or t.project_id is distinct from (item->>'project')::uuid
      or coalesce(t.phases,'[]') is distinct from item->'phases'
      or t.waiting_for is distinct from item->>'waiting'
      or coalesce(t.waiting_context,'null'::jsonb) is distinct from item->'context'
      or t.phases @> jsonb_build_array(jsonb_build_object('id',p_batch))
    then raise exception using errcode='PT409', message='reply_conflict'; end if;
    action := item->>'action';
    body := trim(item->>'text');
    who := trim(item->>'who');
    promised := nullif(item->>'promised','')::date;
    check_day := nullif(item->>'checkOn','')::date;
    if action is null or action not in ('received','promise','note')
      or coalesce(length(body),0) not between 1 and 500 or length(who)>120
      or (action='promise' and (coalesce(who,'')='' or check_day is null or check_day<=promised))
    then raise invalid_parameter_value; end if;
    summary := who||': '||body;
    event := jsonb_build_object('id',p_batch,'date',stamp,'text',
      concat('Odpověď',case when sender.id is not null then ' · '||sender.name end,' · ',body),
      'reply',jsonb_build_object('contact',sender.id,'company',sender.company_id,'project',t.project_id,
        'action',action,'who',who,'promised',promised,'checkOn',check_day));
    update public.tasks set
      phases=coalesce(t.phases,'[]')||jsonb_build_array(event),
      status=case when action='promise' then 'waiting' when action='received' and t.status='waiting' then 'todo' else t.status end,
      waiting_for=case when action='promise' then summary when action='received' then null else t.waiting_for end,
      waiting_context=case when action='promise' then jsonb_build_object('summary',summary,'people',jsonb_build_array(who),
        'reason',body,'promised',promised,'checkOn',check_day)
        when action='received' then null else t.waiting_context end,
      updated_at=clock_timestamp()
      where id=t.id and workspace_id=p_space;
    if not found then raise insufficient_privilege; end if;
    changes := changes+1;
  end loop;
  return changes;
end $$;
revoke all on function public.record_task_replies(uuid,uuid,uuid,jsonb) from public,anon;
grant execute on function public.record_task_replies(uuid,uuid,uuid,jsonb) to authenticated;

-- Keep all 3.34 rules except the waiting threshold when a review date exists.
create or replace function plan_internal.refresh_assistant_signals() returns void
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
        (t.status='waiting' and (case
          when t.waiting_context->>'summary'=t.waiting_for and (t.waiting_context->>'checkOn') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
            then t.waiting_context->>'checkOn' <= to_char(now() at time zone 'Europe/Prague','YYYY-MM-DD')
          else t.updated_at<=now()-interval '7 days' end) and u.value @> '{"ai":{"follow":true}}'::jsonb)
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
