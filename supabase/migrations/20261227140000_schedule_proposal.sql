-- Only a proposal depends on the entire capacity snapshot. Individual edits still merge.
create function public.accept_schedule_proposal(
  p_workspace uuid, p_user uuid, p_revision uuid, p_changes jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null or p_user is distinct from auth.uid()
      or (p_workspace = any(public.user_editor_workspace_ids())) is not true then
    raise insufficient_privilege;
  end if;
  if p_revision is null then
    -- First ever plan. A concurrent insert invalidates this preview too.
    insert into public.personal_work_plans(workspace_id,user_id)
      values (p_workspace,p_user) on conflict do nothing;
  else
    perform 1 from public.personal_work_plans
      where workspace_id=p_workspace and user_id=p_user and revision=p_revision for update;
  end if;
  if not found then
    raise exception 'stale_proposal' using errcode='PT409';
  end if;
  return public.patch_work_plan(p_workspace,p_user,p_changes);
end $$;
revoke all on function public.accept_schedule_proposal(uuid,uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.accept_schedule_proposal(uuid,uuid,uuid,jsonb) to authenticated;
