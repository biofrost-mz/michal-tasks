-- 3.33: zdroj potvrzených vazeb bez kopírování obsahu. Oba konce procházejí RLS.
create view public.workspace_relationships(workspace_id,source_kind,source_id,relation,target_kind,target_id)
with (security_invoker=true) as
select t.workspace_id,'task',t.id,'belongs_to','project',p.id
from public.tasks t join public.projects p on p.workspace_id=t.workspace_id and p.id=t.project_id
where t.status <> 'deleted'
union all
select n.workspace_id,'note',n.id,'belongs_to','project',p.id
from public.notes n join public.projects p on p.workspace_id=n.workspace_id and p.id=n.primary_project_id
union all
select t.workspace_id,'task',t.id,'tagged','tag',g.id
from public.tasks t join public.task_tags l on l.task_id=t.id
join public.tags g on g.id=l.tag_id and g.workspace_id=t.workspace_id where t.status <> 'deleted'
union all
select a.workspace_id,'task',a.id,'requires','task',b.id
from public.task_dependencies d join public.tasks a on a.workspace_id=d.workspace_id and a.id=d.task_id
join public.tasks b on b.workspace_id=d.workspace_id and b.id=d.prerequisite_id
where a.status <> 'deleted' and b.status <> 'deleted'
union all
select e.workspace_id,e.kind,e.id,'works_for',c.kind,c.id
from public.directory_entries e join public.directory_entries c on c.workspace_id=e.workspace_id and c.id=e.company_id
union all
select e.workspace_id,e.kind,e.id,'linked_to','task',t.id
from public.directory_links l join public.directory_entries e on e.workspace_id=l.workspace_id and e.id=l.entry_id
join public.tasks t on t.workspace_id=l.workspace_id and t.id=l.task_id where t.status <> 'deleted'
union all
select e.workspace_id,e.kind,e.id,'linked_to','note',n.id
from public.directory_links l join public.directory_entries e on e.workspace_id=l.workspace_id and e.id=l.entry_id
join public.notes n on n.workspace_id=l.workspace_id and n.id=l.note_id;
revoke all on public.workspace_relationships from public,anon,authenticated;
grant select on public.workspace_relationships to authenticated;
