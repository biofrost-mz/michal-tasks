// Izolovaná kontrola migrace 20261223120000 v PGlite, bez živých dat.
// Spuštění: zkopíruj soubor do dočasné složky, v ní `npm i @electric-sql/pglite@0.3`, pak
//   node user_preferences_integration.mjs <repo>/supabase/migrations/20261223120000_user_preferences.sql
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const db = new PGlite();
const ok = (m) => console.log("✓ " + m);
const A = "a0000000-0000-4000-8000-00000000000a", B = "b0000000-0000-4000-8000-00000000000b";
const u = { owner: "10000000-0000-4000-8000-000000000001", viewer: "10000000-0000-4000-8000-000000000003", other: "10000000-0000-4000-8000-000000000004" };
await db.exec(`
create schema auth; create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
create role anon; create role authenticated;
create table public.workspaces(id uuid primary key);
create table public.workspace_members(workspace_id uuid references public.workspaces, user_id uuid, role text);
create table public.notification_preferences(user_id uuid primary key, digest_hour smallint not null default 8);
create function public.user_workspace_ids() returns uuid[] language sql stable security definer set search_path to '' as $$
  select coalesce(pg_catalog.array_agg(wm.workspace_id), '{}'::uuid[]) from public.workspace_members wm where wm.user_id = auth.uid() $$;
grant usage on schema public, auth to authenticated, anon;
insert into auth.users values ('${u.owner}'),('${u.viewer}'),('${u.other}');
insert into public.workspaces values ('${A}'),('${B}');
insert into public.workspace_members values ('${A}','${u.owner}','owner'),('${A}','${u.viewer}','viewer'),('${B}','${u.other}','owner');
`);
await db.exec(readFileSync(process.argv[2], "utf8"));
const as = async (who, sql, role = "authenticated") => {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${u[who] ?? ""}', false);`);
  try { return (await db.query(sql)).rows; } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); }
};
const add = (user, key, ws, value = '{"a":1}') => `insert into public.user_preferences(user_id,key,workspace_id,value) values ('${u[user]}','${key}',${ws ? `'${ws}'` : "null"},'${value}') returning revision`;
const [{ revision }] = await as("owner", add("owner", "ui", null));
await as("owner", add("owner", `quick:${A}`, A));
await as("viewer", add("viewer", `quick:${A}`, A));
ok("vlastník i pozorovatel uloží vlastní nastavení");
assert.equal((await as("owner", "select * from public.user_preferences")).length, 2);
assert.equal((await as("other", "select * from public.user_preferences")).length, 0);
await assert.rejects(as("anon", "select * from public.user_preferences", "anon"), /permission denied/);
ok("každý vidí jen svoje, nepřihlášený nic");
await assert.rejects(as("other", add("owner", `tags:${A}`, A)), /row-level security/);
await assert.rejects(as("other", add("other", `quick:${A}`, A)), /row-level security/);
assert.equal((await as("other", `update public.user_preferences set value='{}' returning key`)).length, 0);
await assert.rejects(as("owner", `update public.user_preferences set user_id='${u.other}'`), /permission denied/);
await assert.rejects(as("owner", "delete from public.user_preferences"), /permission denied/);
ok("cizí účet ani prostor nejde zapsat, změnit ani převést");
const update = `update public.user_preferences set value='{"a":2}', revision=gen_random_uuid() where key='ui' and revision='${revision}' returning revision`;
assert.equal((await as("owner", update)).length, 1);
assert.equal((await as("owner", update)).length, 0);
ok("zápis se starou revizí nic nepřepíše");
await assert.rejects(as("owner", add("owner", `quick:${B}`, A)), /check constraint/);
await assert.rejects(as("owner", add("owner", "tags", null, "[1]")), /check constraint/);
await assert.rejects(as("owner", add("owner", "tags", null, JSON.stringify({ x: "x".repeat(600000) }))), /check constraint/);
ok("klíč musí patřit k prostoru, hodnota musí být objekt do 512 kB");
await db.exec(`delete from public.workspace_members where user_id='${u.viewer}'`);
assert.equal((await as("viewer", "select * from public.user_preferences")).length, 0);
await db.exec(`delete from public.workspace_members where workspace_id='${A}'; delete from public.workspaces where id='${A}'`);
assert.deepEqual((await db.query("select key from public.user_preferences")).rows, [{ key: "ui" }]);
ok("po odchodu z prostoru nastavení není vidět, se zrušeným prostorem zmizí");
