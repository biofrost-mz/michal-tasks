-- Osobní nastavení, pohledy a šablony společné pro všechna zařízení jednoho účtu.
-- Čte a zapisuje je jen vlastník řádku. Návrat:
--   drop table public.user_preferences;
--   alter table public.notification_preferences drop column digest_email_sent_on, drop column digest_push_sent_on;

create table public.user_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null check (key ~ '^[a-z]+(:[0-9a-f-]{36})?$'),
  workspace_id uuid references public.workspaces(id) on delete cascade,
  value jsonb not null check (jsonb_typeof(value) = 'object' and octet_length(value::text) <= 524288),
  revision uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now(),
  primary key (user_id, key),
  check (key = split_part(key, ':', 1) || coalesce(':' || workspace_id::text, ''))
);
create index user_preferences_workspace_idx on public.user_preferences(workspace_id);
alter table public.user_preferences enable row level security;
revoke all on public.user_preferences from public, anon, authenticated;
grant select, insert, update(value, revision) on public.user_preferences to authenticated;

-- Vlastní nastavení smí měnit i pozorovatel, obsahu prostoru se netýká.
create policy user_preferences_read on public.user_preferences for select to authenticated
  using (user_id = (select auth.uid()) and (workspace_id is null or workspace_id = any(public.user_workspace_ids())));
create policy user_preferences_insert on public.user_preferences for insert to authenticated
  with check (user_id = (select auth.uid()) and (workspace_id is null or workspace_id = any(public.user_workspace_ids())));
create policy user_preferences_update on public.user_preferences for update to authenticated
  using (user_id = (select auth.uid()) and (workspace_id is null or workspace_id = any(public.user_workspace_ids())))
  with check (user_id = (select auth.uid()) and (workspace_id is null or workspace_id = any(public.user_workspace_ids())));

create function public.touch_user_preferences() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
revoke all on function public.touch_user_preferences() from public, anon, authenticated;
create trigger user_preferences_touch before update on public.user_preferences
  for each row execute function public.touch_user_preferences();

-- Denní souhrn ve zvolenou hodinu: poznámka, že dnešní už odešel.
alter table public.notification_preferences
  add column if not exists digest_email_sent_on date,
  add column if not exists digest_push_sent_on date;
