-- Porovnáváme jen zapisovaná pole, pod stejným zámkem jako zápis.
create function public.patch_task_checked(p_space uuid, p_task uuid, p_before jsonb, p_patch jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  current_task public.tasks;
  original jsonb;
  desired jsonb;
  actual jsonb;
  field text;
  assignments text[] := '{}';
  changed boolean := false;
begin
  if jsonb_typeof(p_patch) is distinct from 'object' or p_patch = '{}'
     or jsonb_typeof(p_before) is distinct from 'object' then
    raise exception using errcode='22023', message='Invalid patch';
  end if;
  select * into strict current_task from public.tasks where workspace_id=p_space and id=p_task for update;
  actual := to_jsonb(current_task);
  original := to_jsonb(jsonb_populate_record(null::public.tasks,p_before));
  desired := to_jsonb(jsonb_populate_record(null::public.tasks,p_patch));
  for field in select jsonb_object_keys(p_patch) loop
    if field not in ('title','description','status','priority','position','starred','phases','subtasks',
      'recurrence','collaborators','project_id','due_date','remind_at','assignee_user_id','waiting_for',
      'waiting_context','estimate_minutes','completed_at','updated_at') or not (actual ? field) then
      raise exception using errcode='22023', message='Invalid task field';
    end if;
    if field = 'updated_at' then continue; end if;
    if not (p_before ? field) then raise exception using errcode='22023', message='Missing original value'; end if;
    if actual->field = desired->field then continue; end if;
    -- JS datum má přesnost milisekund, Postgres ukládá i mikrosekundy.
    if field='completed_at' and current_task.completed_at is not null and
       date_trunc('milliseconds', current_task.completed_at) = (p_before->>field)::timestamptz then
      original := jsonb_set(original,array[field],actual->field);
    end if;
    if actual->field <> original->field and not (
      actual->field = 'null'::jsonb and (
        (field in ('description','title') and original->field = '""'::jsonb)
        or (field in ('collaborators','subtasks','phases') and original->field = '[]'::jsonb)
        or (field = 'starred' and original->field = 'false'::jsonb)
      )
    ) then
      raise exception using errcode='PT409', message='Úkol se mezitím změnil na jiném zařízení.';
    end if;
    assignments := array_append(assignments,format('%I = v.%I',field,field));
  end loop;
  if cardinality(assignments)=0 then return false; end if;
  if current_task.status='deleted' and coalesce(p_patch->>'status','deleted')='deleted' then
    raise exception using errcode='PT409', message='Úkol už je v koši.';
  end if;
  execute format('update public.tasks t set %s, updated_at=clock_timestamp()
    from jsonb_populate_record(null::public.tasks,$1) v where t.workspace_id=$2 and t.id=$3 returning true',
    array_to_string(assignments,', ')) into changed using p_patch,p_space,p_task;
  if changed is not true then raise insufficient_privilege; end if;
  return true;
end $$;
revoke all on function public.patch_task_checked(uuid,uuid,jsonb,jsonb) from public,anon;
grant execute on function public.patch_task_checked(uuid,uuid,jsonb,jsonb) to authenticated;

-- Rezervace před předáním zprávy poskytovateli. Bez adres, těla a názvu úkolu.
create table public.reminder_deliveries (
  delivery_key text primary key check(length(delivery_key) between 1 and 300),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index reminder_delivery_age on public.reminder_deliveries(created_at);
alter table public.reminder_deliveries enable row level security;
revoke all on public.reminder_deliveries from public,anon,authenticated;
grant select,insert,update,delete on public.reminder_deliveries to service_role;
