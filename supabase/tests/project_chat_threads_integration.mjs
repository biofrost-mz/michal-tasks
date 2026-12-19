// Izolovaná kontrola migrace 20261219170000 (vlákna projektového chatu) v PGlite.
// Spuštění: zkopíruj soubor do dočasné složky, v ní `npm i @electric-sql/pglite@0.3`, pak
//   node project_chat_threads_integration.mjs <repo>/supabase/migrations/20261219170000_project_chat_threads.sql
// Schéma a RLS project_chats odpovídají živé DB (čteno 19. 12. 2026). Žádná živá data.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const migration = readFileSync(process.argv[2], "utf8");
const db = new PGlite();
const ok = (m) => console.log("✓ " + m);
const A = "a0000000-0000-4000-8000-00000000000a", B = "b0000000-0000-4000-8000-00000000000b";
const P = "c0000000-0000-4000-8000-00000000000c", PB = "c0000000-0000-4000-8000-0000000000bb";
const u = { owner: "10000000-0000-4000-8000-000000000001", member: "10000000-0000-4000-8000-000000000002", viewer: "10000000-0000-4000-8000-000000000003", other: "10000000-0000-4000-8000-000000000004" };
await db.exec(`
create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
create role authenticated;
create table public.workspaces(id uuid primary key);
create table public.workspace_members(workspace_id uuid references public.workspaces, user_id uuid, role text);
create table public.projects(id uuid primary key, workspace_id uuid references public.workspaces);
create function public.user_workspace_ids() returns uuid[] language sql stable security definer set search_path to '' as $$
  select coalesce(pg_catalog.array_agg(wm.workspace_id), '{}'::uuid[]) from public.workspace_members wm where wm.user_id = auth.uid() $$;
create function public.user_editor_workspace_ids() returns uuid[] language sql stable security definer set search_path to '' as $$
  select coalesce(pg_catalog.array_agg(wm.workspace_id), '{}'::uuid[]) from public.workspace_members wm where wm.user_id = auth.uid() and wm.role in ('owner','admin','member') $$;
create table public.project_chats(
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  owner uuid not null references auth.users(id),
  role text not null check (role = any (array['user','assistant'])),
  content text not null default '',
  created_at timestamptz not null default now());
create index project_chats_project_idx on public.project_chats(project_id, created_at);
alter table public.project_chats enable row level security;
create policy project_chats_select on public.project_chats for select using (workspace_id = any (public.user_workspace_ids()));
create policy project_chats_insert on public.project_chats for insert with check (owner = auth.uid() and workspace_id = any (public.user_editor_workspace_ids()));
create policy project_chats_delete on public.project_chats for delete using (workspace_id = any (public.user_editor_workspace_ids()));
grant usage on schema public, auth to authenticated;
grant select, insert, delete on public.project_chats to authenticated;
insert into auth.users values ('${u.owner}'),('${u.member}'),('${u.viewer}'),('${u.other}');
insert into public.workspaces values ('${A}'),('${B}');
insert into public.workspace_members values ('${A}','${u.owner}','owner'),('${A}','${u.member}','member'),('${A}','${u.viewer}','viewer'),('${B}','${u.other}','owner');
insert into public.projects values ('${P}','${A}'),('${PB}','${B}');
insert into public.project_chats(workspace_id,project_id,owner,role,content,created_at) values
  ('${A}','${P}','${u.owner}','user','Stará otázka', now() - interval '2 days'),
  ('${A}','${P}','${u.owner}','assistant','Stará odpověď', now() - interval '2 days');
insert into public.project_chats(workspace_id,project_id,owner,role,content) values ('${B}','${PB}','${u.other}','user','Cizí prostor');
`);
// migrace dvakrát (idempotence, IF NOT EXISTS)
await db.exec(migration); await db.exec(migration);
const cols = (await db.query(`select column_name, is_nullable from information_schema.columns where table_name='project_chats' and column_name in ('thread_id','chat_context') order by 1`)).rows;
assert.deepEqual(cols.map((c) => c.column_name + ":" + c.is_nullable), ["chat_context:YES", "thread_id:YES"]);
assert.equal((await db.query(`select count(*)::int n from public.project_chats where thread_id is null`)).rows[0].n, 3);
const pol = (await db.query(`select count(*)::int n from pg_policies where tablename='project_chats'`)).rows[0].n;
assert.equal(pol, 3);
ok("migrace je opakovatelná, nové sloupce jsou volitelné, staré záznamy mají NULL, pravidla RLS beze změny");

const as = async (who, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${u[who]}', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); }
};
const T1 = "d0000000-0000-4000-8000-0000000000t1".replace("t1", "01"), T2 = "d0000000-0000-4000-8000-000000000002";
const pair = (t, q, a, ids) => `insert into public.project_chats(id,workspace_id,project_id,owner,role,content,thread_id,chat_context) values
  ('${ids[0]}','${A}','${P}','__OWNER__','user','${q}','${t}',null),
  ('${ids[1]}','${A}','${P}','__OWNER__','assistant','${a}','${t}','{"refs":[]}'::jsonb)`;
const id = (n) => `e0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
await as("member", () => db.exec(pair(T1, "Otázka 1", "Odpověď 1", [id(1), id(2)]).replaceAll("__OWNER__", u.member)));
await new Promise((r) => setTimeout(r, 15));
await as("member", () => db.exec(pair(T2, "Otázka 2", "Odpověď 2", [id(3), id(4)]).replaceAll("__OWNER__", u.member)));
await assert.rejects(as("viewer", () => db.exec(pair(T1, "x", "y", [id(9), id(10)]).replaceAll("__OWNER__", u.viewer))), /row-level security/);
await assert.rejects(as("other", () => db.exec(pair(T1, "x", "y", [id(11), id(12)]).replaceAll("__OWNER__", u.other))), /row-level security/);
await assert.rejects(as("member", () => db.exec(pair(T1, "x", "y", [id(13), id(14)]).replaceAll("__OWNER__", u.owner))), /row-level security/);
ok("dvojici vloží člen jedním insertem; pozorovatel, cizí prostor a cizí owner jsou odmítnuti");

// Duplicitní uložení stejné dvojice (opakování po výpadku): 23505, nic se nezdvojí
const before = (await db.query(`select count(*)::int n from public.project_chats`)).rows[0].n;
let code;
try { await as("member", () => db.exec(pair(T1, "Otázka 1", "Odpověď 1", [id(1), id(2)]).replaceAll("__OWNER__", u.member))); } catch (e) { code = e.code; }
assert.equal(code, "23505");
assert.equal((await db.query(`select count(*)::int n from public.project_chats`)).rows[0].n, before);
ok("opakované uložení stejné dvojice skončí 23505 a nevznikne duplicita (klient to musí brát jako uloženo)");

// Pořadí jako readConversations: desc created_at, role asc, id desc, pak reverse
const read = (who) => as(who, async () => (await db.query(`select id, role, content, thread_id from public.project_chats where workspace_id='${A}' and project_id='${P}' order by created_at desc, role asc, id desc limit 51`)).rows.reverse());
const rows = await read("viewer");
assert.deepEqual(rows.map((r) => r.content), ["Stará otázka", "Stará odpověď", "Otázka 1", "Odpověď 1", "Otázka 2", "Odpověď 2"]);
assert.equal((await read("other")).length, 0);
ok("po obnovení je pořadí otázka → odpověď v každé dvojici; pozorovatel čte, cizí prostor nevidí nic");
const plan = (await db.query(`explain select id from public.project_chats where workspace_id='${A}' and project_id='${P}' order by created_at desc, role asc, id desc limit 51`)).rows.map((r) => r["QUERY PLAN"]).join("\n");
console.log("  plán: " + plan.split("\n")[0]);

// Mazání vlákna
const del = (who, where) => as(who, async () => (await db.query(`delete from public.project_chats where workspace_id='${A}' and project_id='${P}' and ${where} returning id`)).rows.length);
assert.equal(await del("viewer", `thread_id='${T1}'`), 0);
assert.equal(await del("other", `thread_id='${T1}'`), 0);
assert.equal(await del("member", `thread_id='${T1}'`), 2);
assert.deepEqual((await read("owner")).map((r) => r.content), ["Stará otázka", "Stará odpověď", "Otázka 2", "Odpověď 2"]);
assert.equal(await del("owner", `thread_id is null`), 2);
assert.deepEqual((await read("owner")).map((r) => r.content), ["Otázka 2", "Odpověď 2"]);
assert.equal((await db.query(`select count(*)::int n from public.project_chats where workspace_id='${B}'`)).rows[0].n, 1);
ok("smazání vlákna smaže jen ho; staré vlákno (NULL) zvlášť; pozorovatel a cizí prostor nesmažou nic; druhý prostor nedotčen");

// Návrat na starý panel: clearProjectChat maže podle project_id → všechna vlákna
await as("member", () => db.exec(pair(T1, "Otázka 3", "Odpověď 3", [id(5), id(6)]).replaceAll("__OWNER__", u.member)));
const legacyClear = await as("member", async () => (await db.query(`delete from public.project_chats where project_id='${P}' returning id`)).rows.length);
assert.equal(legacyClear, 4);
ok("RIZIKO potvrzeno: starý panel (delete podle project_id) smaže všechna vlákna projektu, ne jen staré");

// Opravený starý panel: maže jen řádky bez vlákna
await as("member", () => db.exec(pair(T1, "Otázka 4", "Odpověď 4", [id(7), id(8)]).replaceAll("__OWNER__", u.member)));
await db.exec(`insert into public.project_chats(workspace_id,project_id,owner,role,content) values ('${A}','${P}','${u.owner}','user','Stará 2')`);
const fixedClear = await as("member", async () => (await db.query(`delete from public.project_chats where project_id='${P}' and thread_id is null returning id`)).rows.length);
assert.equal(fixedClear, 1);
assert.equal((await db.query(`select count(*)::int n from public.project_chats where project_id='${P}'`)).rows[0].n, 2);
ok("oprava: starý panel po migraci maže jen původní historii (thread_id is null), nová vlákna zůstanou");
console.log("\nMigrace chatu: všechny kontroly prošly.");
