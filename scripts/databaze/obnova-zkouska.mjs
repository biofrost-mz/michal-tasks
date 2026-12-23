// Zkouška obnovy: načte zálohu do prázdné databáze v paměti a ověří, že se vrátí všechno.
// Vypisuje jen názvy tabulek a počty, nikdy obsah. Nic neposílá a nikam nezapisuje.
// Spuštění: npm run zaloha:over -- <složka se zálohou>
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { uuid_ossp } from "@electric-sql/pglite/contrib/uuid_ossp";
import { splitDump } from "./dump.mjs";

const dir = process.argv[2];
const file = dir && join(dir, "databaze.dump");
if (!file || !existsSync(file)) { console.error("Zadej složku, ve které je databaze.dump."); process.exit(2); }

const pgRestore = ["/opt/homebrew/opt/libpq/bin/pg_restore", "/usr/local/opt/libpq/bin/pg_restore"].find(existsSync) ?? "pg_restore";
const sql = execFileSync(pgRestore, ["--no-owner", "-f", "-", file], { maxBuffer: 1024 ** 3 }).toString("utf8");
const parts = splitDump(sql);

const db = new PGlite({ extensions: { pgcrypto, uuid_ossp } });
await db.exec("drop schema public; create schema extensions; create extension pgcrypto schema extensions; create extension \"uuid-ossp\" schema extensions;");
const roles = new Set([...sql.matchAll(/^(?:GRANT|REVOKE|ALTER DEFAULT|CREATE POLICY)[^;]*?(?:TO|FROM|FOR ROLE) "?(\w+)"?/gm)].map((m) => m[1]));
for (const r of ["anon", "authenticated", "service_role", "supabase_admin", ...roles]) {
  if (!["PUBLIC", "public", "postgres"].includes(r)) await db.exec(`do $$ begin create role "${r}"; exception when duplicate_object then null; end $$`);
}

const errors = [];
const expected = new Map();
for (const part of parts) {
  try {
    if (part.copy) {
      expected.set(part.table, part.rows);
      if (part.rows) await db.query(`${part.copy} FROM '/dev/blob'`, [], { blob: new Blob([part.data]) });
    } else await db.exec(part.sql);
  } catch (e) { errors.push(`${part.table ?? part.sql.trim().split("\n").find((l) => l && !l.startsWith("--"))?.slice(0, 90)}: ${String(e.message).slice(0, 140)}`); }
}

let total = 0;
for (const [table, rows] of expected) {
  const n = Number((await db.query(`select count(*) n from ${table}`)).rows[0].n);
  total += n;
  if (n !== rows) errors.push(`${table}: v záloze ${rows}, obnoveno ${n}`);
}
const one = async (q) => Number((await db.query(q)).rows[0].n);
const unprotected = await one("select count(*) n from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity");
if (unprotected) errors.push(`${unprotected} tabulek bez ochrany řádků`);
if (!expected.size) errors.push("záloha neobsahuje žádné tabulky");
console.log(`Tabulek: ${expected.size}, řádků: ${total}, pravidel přístupu: ${await one("select count(*) n from pg_policies")}`);
if (errors.length) { console.error(`OBNOVA NEPROŠLA (${errors.length}):\n- ${errors.slice(0, 20).join("\n- ")}`); process.exit(1); }
console.log("Obnova prošla: všechny tabulky mají stejný počet řádků jako záloha.");
