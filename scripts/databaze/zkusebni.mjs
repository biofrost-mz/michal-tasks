// Databáze v paměti se skutečnou strukturou Zentera a vymyšlenými daty. Produkce se netýká.
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const url = (p) => new URL(`../../supabase/${p}`, import.meta.url);
export const BASELINE = "20261221130000";

// Nejmenší náhrada toho, co v novém projektu připraví Supabase samo.
const SUPABASE = `
create role anon; create role authenticated; create role service_role bypassrls;
create schema extensions; create extension pgcrypto schema extensions;
create schema cron; create table cron.job(jobname text primary key, schedule text, command text);
create function cron.schedule(n text, s text, c text) returns bigint language sql as $$ insert into cron.job values (n,s,c) on conflict (jobname) do update set schedule=excluded.schedule, command=excluded.command returning 1::bigint $$;
create schema auth;
create table auth.users(id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}', created_at timestamptz default now(), last_sign_in_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select current_user::text $$;
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('sub', auth.uid(), 'role', current_user) $$;
create schema storage;
create table storage.buckets(id text primary key, name text, public boolean default false, file_size_limit bigint);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets, name text, owner_id text, unique(bucket_id, name));
create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
alter table storage.objects enable row level security;
grant usage on schema public, auth, storage, extensions to anon, authenticated, service_role;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
create publication supabase_realtime;
`;

export async function createDatabase() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(SUPABASE);
  await db.exec(readFileSync(url("schema/zaklad.sql"), "utf8"));
  await db.exec("set search_path to public, extensions; set row_security = on; set check_function_bodies = on;");
  const newer = readdirSync(url("migrations")).filter((f) => f.endsWith(".sql") && f.split("_")[0] > BASELINE).sort();
  for (const f of newer) await db.exec(readFileSync(url(`migrations/${f}`), "utf8"));
  return { db, newer };
}

/** Spustí dotaz jako daný uživatel; role a identita se vždy vrátí zpět. */
export async function as(db, uid, sql, role = "authenticated") {
  await db.exec(`select set_config('request.jwt.claim.sub', '${uid ?? ""}', false); set role ${role};`);
  try { return await db.query(sql); }
  finally { await db.exec("reset role; select set_config('request.jwt.claim.sub', '', false);"); }
}
