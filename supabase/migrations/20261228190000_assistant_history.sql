create table public.assistant_history (
 id uuid primary key default gen_random_uuid(),
 workspace_id uuid not null references public.workspaces(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now(),
 turns jsonb not null check (jsonb_typeof(turns)='array' and jsonb_array_length(turns) between 1 and 8 and octet_length(turns::text)<=262144)
);
create index assistant_history_by_owner on public.assistant_history(user_id,workspace_id,created_at desc);
alter table public.assistant_history enable row level security;
revoke all on public.assistant_history from public, anon, authenticated;
grant select, delete, insert(user_id,workspace_id,turns) on public.assistant_history to authenticated;
create policy assistant_personal on public.assistant_history for all to authenticated
 using (user_id=(select auth.uid()) and workspace_id=any(public.user_editor_workspace_ids()))
 with check (user_id=(select auth.uid()) and workspace_id=any(public.user_editor_workspace_ids()));
