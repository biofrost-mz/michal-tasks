-- Keep appearance and reviewed links on the same revision, including undo.
alter table public.directory_entries
  add column icon text check (octet_length(icon) <= 8192 and
    (icon in ('company','person','team','code','work','design','web','phone','shop','star')
     or icon ~ '^data:image/(webp|png);base64,[A-Za-z0-9+/]+={0,2}$')),
  add column color text check (color ~ '^#[0-9a-fA-F]{6}$');
grant update(icon,color) on public.directory_entries to authenticated;

-- Retain the original metadata budget, allow one compressed raster thumbnail.
alter table public.workspaces drop constraint workspaces_identity_valid,
  add constraint workspaces_identity_valid check (identity is null or (
    jsonb_typeof(identity) = 'object' and octet_length((identity - 'image')::text) <= 512
    and (not (identity ? 'image') or (
      jsonb_typeof(identity->'image') = 'string' and octet_length(identity->>'image') <= 8192
      and identity->>'image' ~ '^data:image/(webp|png);base64,[A-Za-z0-9+/]+={0,2}$'
    ))
  ));

create or replace function public.save_directory_entry(p_space uuid,p_id uuid,p_revision uuid,p_entry jsonb)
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
    insert into public.directory_entries(workspace_id,id,kind,name,email,role_label,aliases,company_id,revision,icon,color)
      values(p_space,p_id,v.kind,btrim(v.name),v.email,v.role_label,v.aliases,v.company_id,v_revision,v.icon,v.color);
  else
    update public.directory_entries set kind=v.kind,name=btrim(v.name),email=v.email,role_label=v.role_label,
      aliases=v.aliases,company_id=v.company_id,revision=v_revision,
      icon=case when p_entry ? 'icon' then v.icon else icon end,
      color=case when p_entry ? 'color' then v.color else color end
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
