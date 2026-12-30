// Pravidla přístupu nad skutečnou strukturou databáze, v paměti a s vymyšlenými daty.
// Spuštění: npm run test:databaze
process.on("uncaughtException", (e) => { console.error("✗ " + e.message); process.exit(1); });
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { as, createDatabase } from "./databaze/zkusebni.mjs";

const { db, newer } = await createDatabase();
const ok = (m) => console.log("✓ " + m);
ok(`základ a ${newer.length} novějších migrací vytvoří databázi`);

const id = (n) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
const U = { owner: id(1), member: id(2), viewer: id(3), other: id(4) };
const A = id(10), B = id(11), P = id(20), T = id(30), N = id(40), G = id(50), Q = id(60), AT = id(70);
const file = `${U.owner}/smlouva.pdf`;
await db.exec(`
insert into auth.users(id, email) values ${Object.entries(U).map(([k, v]) => `('${v}','${k}@example.invalid')`).join(",")};
insert into public.user_profiles(id, email) select id, email from auth.users on conflict (id) do nothing;
insert into public.workspaces(id, name, created_by) values ('${A}','Prostor A','${U.owner}'),('${B}','Prostor B','${U.other}');
insert into public.workspace_members(workspace_id, user_id, role) values ('${A}','${U.owner}','owner'),('${A}','${U.member}','member'),('${A}','${U.viewer}','viewer'),('${B}','${U.other}','owner') on conflict do nothing;
insert into public.projects(id, name, owner, workspace_id) values ('${P}','Projekt','${U.owner}','${A}');
insert into public.tasks(id, title, owner, created_by, workspace_id, project_id) values ('${T}','Úkol','${U.owner}','${U.owner}','${A}','${P}');
insert into public.notes(id, title, owner, workspace_id) values ('${N}','Poznámka','${U.owner}','${A}');
insert into public.tags(id, name, owner, workspace_id) values ('${G}','štítek','${U.owner}','${A}');
insert into public.quick_todos(id, text, owner, workspace_id) values ('${Q}','Rychlý','${U.owner}','${A}');
insert into public.attachments(id, name, owner, workspace_id, task_id, storage_path, size, mime_type) values ('${AT}','smlouva.pdf','${U.owner}','${A}','${T}','${file}',10,'application/pdf');
insert into storage.objects(bucket_id, name) values ('attachments','${file}'),('attachments','${U.other}/cizi.pdf');
`);

// Aplikace smí sahat jen na tabulky, které v databázi opravdu jsou.
const used = new Set();
for (const dir of ["src", "supabase/functions"]) for (const f of readdirSync(dir, { recursive: true }))
  if (/\.(jsx?|ts)$/.test(f) && !/\.test\./.test(f)) for (const m of readFileSync(`${dir}/${f}`, "utf8").matchAll(/(?<!storage)\s*\.from\(["'`](\w+)["'`]\)/g)) used.add(m[1]);
const tables = new Set((await db.query("select tablename t from pg_tables where schemaname='public'")).rows.map((r) => r.t));
const views = new Set((await db.query("select relname from pg_class where relnamespace='public'::regnamespace and relkind='v' and 'security_invoker=true'=any(reloptions)")).rows.map(r => r.relname));
assert.deepEqual([...used].filter((t) => !tables.has(t) && !views.has(t)), []);
const relation = `select 1 from public.workspace_relationships where source_id='${T}' and target_id='${P}' and relation='belongs_to'`;
assert.equal((await as(db,U.member,relation)).rows.length,1);
assert.equal((await as(db,U.other,relation)).rows.length,0);
ok(`všech ${used.size} tabulek a pohledů z kódu v databázi existuje`);

const open = await db.query("select relname from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity");
assert.deepEqual(open.rows, []);
ok("každá tabulka má zapnutou ochranu řádků");
const loose = await db.query("select proname from pg_proc where pronamespace='public'::regnamespace and prosecdef and not coalesce(array_to_string(proconfig, ',') like '%search_path=%', false)");
assert.deepEqual(loose.rows, []);
ok("funkce s vyššími právy mají pevné search_path");

{
  const entry = id(200);
  const save = (revision, task = T) => `select public.save_directory_entry('${A}','${entry}',${revision ? "'"+revision+"'" : "null"},
    '{"kind":"company","name":"Studio","aliases":[],"email":"","role_label":"","tasks":["${task}"],"notes":["${N}"]}') as rev`;
  for (const user of [U.viewer,U.other]) await assert.rejects(as(db,user,save()), /row-level security/);
  const rev = (await as(db,U.member,save())).rows[0].rev;
  assert.equal((await as(db,U.viewer,"select * from public.directory_links")).rows.length,2);
  assert.equal((await as(db,U.other,"select * from public.directory_entries")).rows.length,0);
  await db.exec(`insert into public.tasks(id, title, owner, workspace_id) values ('${id(201)}','Jiný','${U.other}','${B}')`);
  await assert.rejects(as(db,U.owner,save(rev,id(201))),/foreign key/);
  assert.equal((await as(db,U.member,"select * from public.directory_links")).rows.length,2);
  const next = (await as(db,U.owner,save(rev))).rows[0].rev;
  await assert.rejects(as(db,U.member,save(rev)),/directory_conflict/);
  await as(db,U.member,`select public.save_directory_entry('${A}','${entry}','${next}',null)`);
  assert.equal((await as(db,U.member,"select * from public.directory_links")).rows.length,0);
  await db.exec(`delete from public.tasks where id='${id(201)}'`);
  ok("adresář · role, izolace vazeb, souběh a vrácení");
}
const content = { projects: ["name", P], tasks: ["title", T], notes: ["title", N], tags: ["name", G], quick_todos: ["text", Q] };
const count = async (who, sql, role) => { const r = await as(db, U[who], sql, role); return r.affectedRows || r.rows.length; };
for (const [t, [col, row]] of Object.entries(content)) {
  for (const who of ["owner", "member", "viewer"]) assert.equal(await count(who, `select 1 from public.${t} where id='${row}'`), 1, `${who} čte ${t}`);
  assert.equal(await count("other", `select 1 from public.${t}`), 0, `cizí nečte ${t}`);
  for (const who of ["owner", "member"]) assert.equal(await count(who, `update public.${t} set ${col}='${who}' where id='${row}' returning id`), 1, `${who} mění ${t}`);
  for (const who of ["viewer", "other"]) {
    assert.equal(await count(who, `update public.${t} set ${col}='x' where id='${row}' returning id`), 0, `${who} nesmí měnit ${t}`);
    assert.equal(await count(who, `delete from public.${t} where id='${row}' returning id`), 0, `${who} nesmí mazat ${t}`);
    await assert.rejects(as(db, U[who], `insert into public.${t}(${col}, owner, workspace_id) values ('x','${U[who]}','${A}')`), /row-level security/, `${who} nesmí vkládat do ${t}`);
  }
}
ok("obsah: členové čtou a mění, pozorovatel jen čte, cizí účet nevidí nic");

for (const t of tables) {
  try { assert.equal(await count(null, `select 1 from public.${t}`, "anon"), 0, `nepřihlášený vidí ${t}`); }
  catch (e) { assert.match(e.message, /permission denied/, t); }
}
ok("nepřihlášený nevidí nic v žádné tabulce");

await assert.rejects(as(db, U.member, `insert into public.workspace_members(workspace_id,user_id,role) values ('${A}','${U.other}','member')`), /row-level security/);
assert.equal(await count("member", `update public.workspace_members set role='owner' where user_id='${U.member}' returning 1`), 0);
assert.equal(await count("viewer", `update public.workspace_members set role='admin' where user_id='${U.viewer}' returning 1`), 0);
ok("nikdo si sám nezvýší oprávnění ani nepřidá člena");

const sees = (who, name = file, role) => count(who, `select 1 from storage.objects where name='${name}'`, role);
for (const who of ["owner", "member", "viewer"]) assert.equal(await sees(who), 1, `${who} otevře přílohu prostoru`);
assert.equal(await sees("other"), 0, "cizí účet přílohu neotevře");
assert.equal(await sees(null, file, "anon"), 0, "nepřihlášený přílohu neotevře");
assert.equal(await sees("owner", `${U.other}/cizi.pdf`), 0, "vlastník neotevře soubor cizího prostoru");
// Vymyšlený záznam přílohy s cizí cestou nesmí soubor zpřístupnit.
await as(db, U.other, `insert into public.attachments(id,name,owner,workspace_id,storage_path) values ('${id(71)}','x','${U.owner}','${B}','${file}')`);
assert.equal(await sees("other"), 0, "podvržený záznam přílohy cizí soubor nezpřístupní");
await assert.rejects(as(db, U.other, `insert into storage.objects(bucket_id,name) values ('attachments','${U.owner}/podvrh.pdf')`), /row-level security/);
assert.equal(await count("viewer", `delete from storage.objects where name='${file}' returning 1`), 0);
assert.equal(await count("owner", `delete from storage.objects where name='${file}' returning 1`), 1, "vlastník soubor smaže");
ok("přílohy: čte jen prostor, maže jen ten, kdo je nahrál");

// Dvě zařízení načetla tentýž prázdný plán. Zápisy nesouvisejících položek se spojí.
const patchPlan = (changes, who = "member", workspace = A, uid = U[who]) =>
  as(db, U[who], `select public.patch_work_plan('${workspace}','${uid}','${JSON.stringify(changes)}') result`);
const move = { field: "dates", item: T, before: null, after: { date: "2026-12-29" } };
const reserve = { field: "exceptions", item: "2026-12-29", before: null, after: { block: 45, reason: "Soukromé" } };
const journal = "select * from public.work_plan_events";
await patchPlan([move]);
const combined = (await patchPlan([reserve])).rows[0].result;
assert.deepEqual(combined.plan.dates[T], move.after);
assert.equal((await patchPlan([move])).rows[0].result.revision, combined.revision);
await assert.rejects(patchPlan([{ field: "capacity", before: null, after: 120 }, { ...move, after: { date: "2026-12-30" } }]), /plan_conflict/);
assert.equal((await as(db,U.member,"select plan from personal_work_plans")).rows[0].plan.capacity, undefined);
assert.equal(await count("member",journal), 2);
assert.equal(await count("member",journal+" where new_value ? 'reason'"), 0);
for (const who of ["other","owner","viewer"]) assert.equal(await count(who,journal), 0);
for (const args of [["viewer"],["member",B],["member",A,U.owner]]) await assert.rejects(patchPlan([move],...args), { code:"42501" });
for (const sql of ["delete from work_plan_events", "insert into work_plan_events default values","update work_plan_events set item=null"])
  await assert.rejects(as(db,U.member,sql), { code:"42501" });
await patchPlan([{ ...move, before: move.after, after: null }]);
assert.equal(await count("member",journal+" where new_value is null"), 1);
await as(db,U.member,"update personal_work_plans set plan=plan || '{\"start\":510}', revision=gen_random_uuid()");
assert.equal(await count("member",journal+" where field='start'"),1);
ok("Plán slučuje změny, odmítá konflikty celé dávky a chrání soukromou historii i při zápisu ze starší aplikace");

// Rozvrh rezervuje kapacitu jako celek, proto nestačí kontrola jednotlivých přesunů.
const accept = (revision, who="owner", workspace=A) =>
  as(db,U[who],`select public.accept_schedule_proposal('${workspace}','${U[who]}',${revision ? "'"+revision+"'" : "null"},'${JSON.stringify([move])}') result`);
const firstProposal = (await accept(null)).rows[0].result;
assert.deepEqual(firstProposal.plan.dates[T],move.after);
await assert.rejects(accept(null), { code:"PT409" });
await patchPlan([reserve],"owner");
await assert.rejects(accept(firstProposal.revision), { code:"PT409" });
await assert.rejects(accept(null,"viewer"), { code:"42501" });
await assert.rejects(accept(null,"member",B), { code:"42501" });
const currentRevision=(await as(db,U.member,"select revision from personal_work_plans")).rows[0].revision;
assert.deepEqual((await accept(currentRevision,"member")).rows[0].result.plan.dates[T],move.after);
ok("návrh vyžaduje platnou revizi celého plánu i při souběžném prvním uložení");

const shared = "select * from task_field_events";
await as(db,U.member,`update tasks set status='waiting',priority='high',due_date='2027-01-02',estimate_minutes=30 where id='${T}'`);
await as(db,U.member,`update tasks set title='Jiný název',status='waiting' where id='${T}'`);
assert.equal(await count("owner",shared),4);
assert.equal(await count("viewer",shared),4);
assert.equal(await count("other",shared),0);
await assert.rejects(as(db,U.member,"delete from task_field_events"), { code:"42501" });
ok("historie sdíleného úkolu respektuje přístup k úkolu a ignoruje přejmenování");

const token = (await as(db, U.owner, `select public.create_workspace_invite('${A}','member') t`)).rows[0].t;
assert.ok(token);
// Signály se počítají jen přihlášeným zájemcům. Test běží před přijetím pozvánky.
{
  const refresh = "select plan_internal.refresh_assistant_signals()";
  const signals = "select kind from public.assistant_signals order by kind";
  await db.exec(`
    insert into public.tasks(id,workspace_id,owner,title,status,updated_at)
      values ('${id(301)}','${A}','${U.owner}','Čekáme','waiting',now()-interval '8 days'),
             ('${id(302)}','${A}','${U.owner}','Další','todo',now());
    insert into public.tasks(id,workspace_id,owner,title,status,completed_at,project_id)
      values ('${id(303)}','${A}','${U.owner}','Hotovo','done',now(),'${P}');
    ${refresh};
  `);
  assert.equal(await count("owner",signals),0);
  await db.exec(`
    insert into public.user_preferences(user_id,key,workspace_id,value)
    values ('${U.owner}','space:${A}','${A}','{"features":{"ai":true},"ai":{"follow":true,"excluded":[],"proactive":true}}');
    ${refresh};
  `);
  assert.deepEqual((await as(db,U.owner,signals)).rows,[{kind:"waiting"}]);
  for(const who of ["other","member","viewer"]) assert.equal(await count(who,signals),0);
  await assert.rejects(as(db,U.owner,refresh));
  await assert.rejects(as(db,U.owner,"update public.assistant_signals set kind='next'"));
  await as(db,U.owner,"update public.assistant_signals set muted_until='infinity'");
  await db.exec(`${refresh};`);
  assert.equal(await count("owner","select 1 from public.assistant_signals where muted_until='infinity'"),1);
  await db.exec(`
    update public.tasks set status='done',completed_at=now()+interval '1 second' where id='${T}';
  `);
  await as(db,U.owner,`insert into public.task_dependencies(workspace_id,task_id,prerequisite_id) values ('${A}','${id(302)}','${id(303)}')`);
  await db.exec(refresh);
  assert.deepEqual((await as(db,U.owner,signals)).rows.map(r=>r.kind),["next","ready","waiting"]);
  await db.exec(`update public.user_preferences set value=jsonb_set(value,'{ai,excluded}','["${P}"]') where key='space:${A}'; ${refresh};`);
  assert.deepEqual((await as(db,U.owner,signals)).rows,[{kind:"waiting"}]);
  // Incoming replies share one transaction and preserve the original deadline.
  const snapshot = async (id) => {
    const {rows:[t]} = await db.query("select id,title,status,phases,waiting_for as waiting,waiting_context as context,project_id as project from public.tasks where id=$1",[id]);
    return {...t,action:"received",text:"Podklady dorazily"};
  };
  const apply = (who,list,batch) => as(db,U[who],`select public.record_task_replies('${A}','${id(batch)}',null,'${JSON.stringify(list)}') as n`);
  const first = await snapshot(id(301));
  const later = await snapshot(id(302));
  const promise = {...later,action:"promise",who:"Eva",text:"Odevzdá rozpočet",promised:"2099-01-02",checkOn:"2099-01-05"};
  for (const who of ["other","viewer"]) await assert.rejects(apply(who,[first],400));
  await assert.rejects(apply("member",[first,{...promise,title:"Stará verze"}],401),{code:"PT409"});
  assert.deepEqual(await snapshot(id(301)),first);
  await assert.rejects(apply("member",[first,{...promise,checkOn:promise.promised}],402));
  assert.deepEqual(await snapshot(id(301)),first);
  assert.equal((await apply("member",[first,promise],403)).rows[0].n,2);
  assert.equal((await snapshot(id(301))).status,"todo");
  assert.equal((await snapshot(id(302))).context.checkOn,"2099-01-05");
  await assert.rejects(apply("member",[first,promise],403),{code:"PT409"});
  await db.exec(refresh);
  assert.equal(await count("owner",signals),0);
  const due={...await snapshot(id(302)),action:"promise",who:"Eva",checkOn:"2020-01-02"};
  await apply("owner",[due],404);
  await db.exec(refresh);
  assert.deepEqual((await as(db,U.owner,signals)).rows,[{kind:"waiting"}]);
  ok("komunikace · atomická dávka, konflikt, role, ochrana příslibu i splatná kontrola");
  await db.exec(`delete from public.user_preferences where key='space:${A}'; ${refresh};`);
  assert.equal(await count("owner",signals),0);
  ok("osobní podněty respektují volbu, role, projekty, odložení a vypnutí");
}

await assert.rejects(as(db, U.member, `select public.create_workspace_invite('${A}','member')`));
await as(db, U.other, `select public.accept_workspace_invite('${token}')`);
assert.equal(await count("other", `select 1 from public.tasks where id='${T}'`), 1);
await assert.rejects(as(db, U.viewer, `select public.accept_workspace_invite('${token}')`));
ok("pozvánka: vytvoří ji správce, funguje jednou");

// Plánovač: klíč se převezme ze staré úlohy, opakované spuštění nic nezdvojí.
const plan = readFileSync("supabase/planovac.sql", "utf8");
const proactiveJob = (await db.query("select * from cron.job where jobname='zentero-proactive'")).rows;
assert.equal(proactiveJob.length,1);
assert.equal(proactiveJob[0].schedule,"17 * * * *");
await db.exec(proactiveJob[0].command);
await assert.rejects(db.exec(plan), /Chybí klíč/);
const key = "k".repeat(64);
await db.query("insert into cron.job values ('task-reminders-job','0 * * * *',$1)", [`headers := jsonb_build_object('x-cron-secret', '${key}')`]);
await db.exec(plan); await db.exec(plan);
const jobs = (await db.query("select * from cron.job where jobname<>'zentero-proactive' order by jobname")).rows;
assert.deepEqual(jobs.map((j) => [j.jobname, j.schedule]), [["daily-reminders-job", "2 * * * *"], ["push-digest-job", "2 * * * *"], ["push-notify-hourly", "*/5 * * * *"], ["task-reminders-job", "*/5 * * * *"]]);
assert(jobs.every((j) => j.command.includes(`'x-cron-secret', '${key}'`)));
ok("plánovač: připomínky po 5 minutách, souhrn jednou za hodinu");
await db.close();
