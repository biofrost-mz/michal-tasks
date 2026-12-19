-- One private schedule per member and workspace. Task deadlines stay on tasks.
create table public.personal_work_plans (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  revision uuid not null default gen_random_uuid(),
  plan jsonb not null default '{}'::jsonb check (jsonb_typeof(plan) = 'object'),
  primary key (workspace_id, user_id)
);
create index personal_work_plans_user_idx on public.personal_work_plans(user_id);
alter table public.personal_work_plans enable row level security;
revoke all on public.personal_work_plans from public, anon, authenticated;
grant select, insert, update(plan, revision) on public.personal_work_plans to authenticated;

create policy plan_read on public.personal_work_plans for select to authenticated
  using (user_id = (select auth.uid()) and workspace_id = any(public.user_workspace_ids()));
create policy plan_insert on public.personal_work_plans for insert to authenticated
  with check (user_id = (select auth.uid()) and workspace_id = any(public.user_editor_workspace_ids()));
create policy plan_update on public.personal_work_plans for update to authenticated
  using (user_id = (select auth.uid()) and workspace_id = any(public.user_editor_workspace_ids()))
  with check (user_id = (select auth.uid()) and workspace_id = any(public.user_editor_workspace_ids()));
