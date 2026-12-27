-- Private journal. Keep task IDs, never copy titles, notes or reservation reasons.
create table public.work_plan_events (
  id bigint generated always as identity primary key,
  workspace_id uuid not null,
  user_id uuid not null,
  revision uuid not null,
  occurred_at timestamptz not null default clock_timestamp(),
  field text not null,
  item text,
  old_value jsonb,
  new_value jsonb,
  foreign key (workspace_id,user_id) references public.personal_work_plans on delete cascade
);
create index work_plan_events_recent on public.work_plan_events(workspace_id,user_id,id desc);
alter table public.work_plan_events enable row level security;
revoke all on public.work_plan_events from public, anon, authenticated;
grant select on public.work_plan_events to authenticated;
create policy journal_read on public.work_plan_events for select to authenticated
  using (user_id = (select auth.uid()) and workspace_id = any(public.user_workspace_ids()));

-- Only the trigger can append. Also covers older clients while rolling out.
create schema plan_internal;
revoke all on schema plan_internal from public, anon, authenticated;
create function plan_internal.log_changes() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  prior jsonb := coalesce(old.plan, '{}');
begin
  if auth.uid() is distinct from new.user_id then return new; end if;
  insert into public.work_plan_events(workspace_id,user_id,revision,field,item,old_value,new_value)
  with changes as (
    select f, null::text as k, prior->f as a, new.plan->f as b
      from unnest(array['capacity','start','weekdays']) f
    union all
    select f, k, prior->f->k, new.plan->f->k
    from unnest(array['dates','exceptions']) f
    cross join lateral jsonb_object_keys(
      (case when jsonb_typeof(prior->f)='object' then prior->f else '{}' end) ||
      (case when jsonb_typeof(new.plan->f)='object' then new.plan->f else '{}' end)
    ) k
  )
  select new.workspace_id,new.user_id,new.revision,f,k,
    case when jsonb_typeof(a)='object' then a-'reason' else a end,
    case when jsonb_typeof(b)='object' then b-'reason' else b end
  from changes where a is distinct from b;
  return new;
end $$;
revoke all on function plan_internal.log_changes() from public, anon, authenticated;
create trigger journal_plan after insert or update of plan on public.personal_work_plans
  for each row execute function plan_internal.log_changes();

-- Compare only touched entries, under one row lock. NULL after means removal.
create function public.patch_work_plan(p_workspace uuid, p_user uuid, p_changes jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  r public.personal_work_plans%rowtype;
  result jsonb;
  change jsonb;
  f text;
  k text;
  path text[];
  current_value jsonb;
begin
  if auth.uid() is null or p_user is distinct from auth.uid() or (p_workspace = any(public.user_editor_workspace_ids())) is not true then
    raise insufficient_privilege;
  end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes)=0 then
    raise exception 'invalid changes';
  end if;
  insert into public.personal_work_plans(workspace_id,user_id)
    values(p_workspace,auth.uid()) on conflict do nothing;
  select * into strict r from public.personal_work_plans
    where workspace_id=p_workspace and user_id=auth.uid() for update;
  result := r.plan;
  for change in select value from jsonb_array_elements(p_changes) loop
    f := change->>'field';
    k := change->>'item';
    if jsonb_typeof(change) <> 'object' or not (change ?& array['before','after']) then
      raise exception 'invalid change';
    end if;
    if f in ('dates','exceptions') and length(k)>0 then
      path := array[f,k];
    elsif f in ('capacity','weekdays','start') and k is null then
      path := array[f];
    else
      raise exception 'invalid plan field';
    end if;
    current_value := coalesce(result #> path,'null'::jsonb);
    if current_value = change->'after' then continue; end if;
    if current_value is distinct from change->'before' then
      raise exception 'plan_conflict' using errcode='PT409';
    end if;
    if change->'after' = 'null'::jsonb then
      result := result #- path;
    else
      if k is not null and not (result ? f) then
        result := jsonb_set(result,array[f],'{}');
      end if;
      result := jsonb_set(result,path,change->'after');
      if result #> path is distinct from change->'after' then raise exception 'invalid plan'; end if;
    end if;
  end loop;
  if result is distinct from r.plan then
    update public.personal_work_plans set plan=result,revision=gen_random_uuid()
      where workspace_id=p_workspace and user_id=auth.uid() returning * into strict r;
  end if;
  return jsonb_build_object('revision',r.revision,'plan',r.plan);
end $$;
revoke all on function public.patch_work_plan(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.patch_work_plan(uuid,uuid,jsonb) to authenticated;

-- Task fields follow the shared task's read policy, never expose personal plan data.
create table public.task_field_events (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces on delete cascade,
  task_id uuid not null references public.tasks on delete cascade,
  occurred_at timestamptz not null default now(),
  field text not null,
  old_value jsonb,
  new_value jsonb
);
create index task_field_events_recent on public.task_field_events(workspace_id,task_id,id desc);
alter table public.task_field_events enable row level security;
revoke all on public.task_field_events from public, anon, authenticated;
grant select on public.task_field_events to authenticated;
create policy task_journal_read on public.task_field_events for select to authenticated
  using (workspace_id = any(public.user_workspace_ids()) and exists (
    select 1 from public.tasks t where t.id=task_field_events.task_id
      and t.workspace_id=task_field_events.workspace_id
  ));

create function plan_internal.log_task_fields() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.workspace_id is null or new.workspace_id is distinct from old.workspace_id then return new; end if;
  insert into public.task_field_events(workspace_id,task_id,field,old_value,new_value)
  select new.workspace_id,new.id,f,a,b from (values
    ('status',to_jsonb(old.status),to_jsonb(new.status)),
    ('priority',to_jsonb(old.priority),to_jsonb(new.priority)),
    ('due_date',to_jsonb(old.due_date),to_jsonb(new.due_date)),
    ('estimate_minutes',to_jsonb(old.estimate_minutes),to_jsonb(new.estimate_minutes))
  ) v(f,a,b) where a is distinct from b;
  return new;
end $$;
revoke all on function plan_internal.log_task_fields() from public, anon, authenticated;
create trigger journal_task after update of status,priority,due_date,estimate_minutes on public.tasks
  for each row execute function plan_internal.log_task_fields();
