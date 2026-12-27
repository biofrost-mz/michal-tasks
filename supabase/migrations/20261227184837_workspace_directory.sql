-- A directory entry grants no workspace membership. Associations are independent
-- of assignees and tags. A single transaction replaces a reviewed selection.
create table public.directory_entries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces on delete cascade,
  kind text not null check (kind in ('company','person','team')),
  name text not null check (length(btrim(name)) between 1 and 120),
  role_label text not null default '' check (length(role_label)<=120),
  email text not null default '' check (length(email)<=254),
  aliases text[] not null default '{}',
  company_id uuid,
  revision uuid not null default gen_random_uuid(),
  unique(workspace_id,id),
  check(company_id is null or (kind='person' and company_id<>id)),
  foreign key(workspace_id,company_id) references public.directory_entries(workspace_id,id)
);
create unique index directory_names on public.directory_entries(workspace_id,kind,lower(btrim(name)));
create index directory_companies on public.directory_entries(workspace_id,company_id);
create unique index directory_task_scope on public.tasks(workspace_id,id);
create unique index directory_note_scope on public.notes(workspace_id,id);
create table public.directory_links (
  workspace_id uuid not null,
  entry_id uuid not null,
  task_id uuid,
  note_id uuid,
  check (num_nonnulls(task_id,note_id)=1),
  foreign key(workspace_id,entry_id) references public.directory_entries(workspace_id,id) on delete cascade,
  foreign key(workspace_id,task_id) references public.tasks(workspace_id,id) on delete cascade,
  foreign key(workspace_id,note_id) references public.notes(workspace_id,id) on delete cascade,
  unique(workspace_id,entry_id,task_id),
  unique(workspace_id,entry_id,note_id)
);
create index directory_task_links on public.directory_links(workspace_id,task_id);
create index directory_note_links on public.directory_links(workspace_id,note_id);
alter table public.directory_entries enable row level security;
alter table public.directory_links enable row level security;
revoke all on public.directory_entries,public.directory_links from anon,authenticated,public;
grant select,insert,delete on public.directory_entries,public.directory_links to authenticated;
grant update(name,kind,role_label,email,aliases,company_id,revision) on public.directory_entries to authenticated;
create policy directory_read on public.directory_entries for select to authenticated
  using(workspace_id=any(public.user_workspace_ids()));
create policy directory_edit on public.directory_entries for all to authenticated
  using(workspace_id=any(public.user_editor_workspace_ids()))
  with check(workspace_id=any(public.user_editor_workspace_ids()));
create policy directory_links_read on public.directory_links for select to authenticated
  using(workspace_id=any(public.user_workspace_ids()));
create policy directory_links_edit on public.directory_links for all to authenticated
  using(workspace_id=any(public.user_editor_workspace_ids()))
  with check(workspace_id=any(public.user_editor_workspace_ids()));

create function public.save_directory_entry(p_space uuid,p_id uuid,p_revision uuid,p_entry jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_revision uuid := gen_random_uuid();
  v public.directory_entries;
begin
  if p_entry is null then
    delete from public.directory_entries where workspace_id=p_space and id=p_id and revision=p_revision;
    if not found then raise exception 'directory_conflict'; end if;
    return null;
  end if;
  v := jsonb_populate_record(null::public.directory_entries,p_entry);
  if v.company_id is not null then
    perform 1 from public.directory_entries where workspace_id=p_space and id=v.company_id and kind='company' for update;
    if not found then raise exception 'invalid_company'; end if;
  end if;
  if p_revision is null then
    insert into public.directory_entries(workspace_id,id,kind,name,email,role_label,aliases,company_id,revision)
      values(p_space,p_id,v.kind,btrim(v.name),v.email,v.role_label,v.aliases,v.company_id,v_revision);
  else
    update public.directory_entries set kind=v.kind,name=btrim(v.name),email=v.email,role_label=v.role_label,
      aliases=v.aliases,company_id=v.company_id,revision=v_revision
      where workspace_id=p_space and id=p_id and revision=p_revision;
    if not found then raise exception 'directory_conflict'; end if;
    if v.kind <> 'company' and exists(select from public.directory_entries where workspace_id=p_space and company_id=p_id)
      then raise exception 'company_in_use'; end if;
    delete from public.directory_links where workspace_id=p_space and entry_id=p_id;
  end if;
  insert into public.directory_links(workspace_id,entry_id,task_id)
    select distinct p_space,p_id,x::uuid from jsonb_array_elements_text(p_entry->'tasks') x;
  insert into public.directory_links(workspace_id,entry_id,note_id)
    select distinct p_space,p_id,x::uuid from jsonb_array_elements_text(p_entry->'notes') x;
  return v_revision;
end $$;
revoke all on function public.save_directory_entry(uuid,uuid,uuid,jsonb) from public,anon;
grant execute on function public.save_directory_entry(uuid,uuid,uuid,jsonb) to authenticated;
