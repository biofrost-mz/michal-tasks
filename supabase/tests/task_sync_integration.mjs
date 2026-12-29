// Izolovaná databáze v paměti. PGLITE_MODULE lze nasměrovat na lokální instalaci.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { PGlite } = await import(process.env.PGLITE_MODULE || "@electric-sql/pglite");
const db = new PGlite();
const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const space = id(1), task = id(2), project = id(3), other = id(4);
await db.exec(`
create role anon; create role authenticated; create role service_role bypassrls;
create table tasks (workspace_id uuid,id uuid primary key, title text, description text, status text, due_date date, project_id uuid, updated_at timestamptz, completed_at timestamptz, subtasks jsonb);
create table projects (workspace_id uuid,id uuid);
create table notes (workspace_id uuid,id uuid,primary_project_id uuid);
create table tags (workspace_id uuid,id uuid);
create table task_tags(task_id uuid,tag_id uuid);
create table directory_entries(workspace_id uuid,id uuid,kind text,company_id uuid);
create table directory_links(workspace_id uuid,entry_id uuid,task_id uuid,note_id uuid);
create table task_dependencies(workspace_id uuid, task_id uuid, prerequisite_id uuid);
insert into projects values ('${space}','${project}'),('${other}','${id(5)}');
insert into tasks(workspace_id,id,title,status,project_id) values
('${space}','${task}','A','todo','${project}'),('${other}','${id(6)}','B','todo','${id(5)}');
alter table tasks enable row level security;
create policy read_task on tasks for select using (workspace_id='${space}');
create policy edit_task on tasks for update using (workspace_id='${space}' and current_setting('test.mode')='editor');
grant select on all tables in schema public to authenticated;
grant update on tasks to authenticated;
`);
for (const file of ["20261229234000_task_sync","20261229234500_relationships"]) {
  await db.exec(readFileSync(new URL("../migrations/"+file+".sql",import.meta.url),"utf8"));
}
await db.exec("set role authenticated; set test.mode='editor'");
const patch = async (before, next, ws=space, t=task) => (await db.query(
  "select patch_task_checked($1,$2,$3,$4) as changed", [ws,t,JSON.stringify(before),JSON.stringify(next)])).rows[0].changed;
assert.equal(await patch({title:"A"},{title:"B"}),true);
assert.equal(await patch({title:"A"},{title:"B"}),false);
assert.equal(await patch({due_date:null},{due_date:"2027-01-03"}),true);
await assert.rejects(patch({title:"A",description:""},{title:"C",description:"lost"}),{code:"PT409"});
assert.equal((await db.query("select description from tasks")).rows[0].description,null);
await assert.rejects(patch({workspace_id:space},{workspace_id:other}),{code:"22023"});
await assert.rejects(patch({title:"B"},{title:"C"},other,id(6)),{code:"P0002"});
assert.equal(await patch({subtasks:[]},{subtasks:[{done:true}]}),true);
await db.exec("set test.mode='viewer'");
await assert.rejects(patch({title:"B"},{title:"C"}),e=>["P0002","42501"].includes(e.code));
assert.deepEqual((await db.query("select workspace_id from workspace_relationships")).rows,[{workspace_id:space}]);
await assert.rejects(db.exec("select * from reminder_deliveries"),{code:"42501"});
await db.exec("set role service_role; insert into reminder_deliveries(delivery_key) values ('one')");
await assert.rejects(db.exec("insert into reminder_deliveries(delivery_key) values ('one')"),{code:"23505"});
await db.exec("set role anon");
await assert.rejects(db.exec("select * from workspace_relationships"),{code:"42501"});
await db.close();
console.log("OK · souběh, opakování, RLS, dvě prostředí, viewer, rezervace a vazby");
