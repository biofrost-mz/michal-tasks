#!/usr/bin/env bash
# Záloha produkční databáze do soukromé složky v Macu a hned zkouška obnovy.
# Z produkce jen čte. Heslo nevypisuje a neukládá (dočasný přístup vydá Supabase CLI).
# Spuštění: npm run zaloha            → ~/Zentero-zalohy/<datum a čas>
#           npm run zaloha -- <složka>
set -euo pipefail
umask 077
REF=kdzztkclpfgnjjqovkns
CIL="${1:-$HOME/Zentero-zalohy/$(date +%Y-%m-%d-%H%M)}"
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
case "$CIL/" in "$REPO"/*) echo "Záloha obsahuje soukromá data, do repozitáře nepatří."; exit 1;; esac
[ -e "$CIL/databaze.dump" ] && { echo "Ve složce už záloha je, nepřepíšu ji."; exit 1; }
for d in /opt/homebrew/opt/libpq/bin /usr/local/opt/libpq/bin; do [ -d "$d" ] && PATH="$d:$PATH"; done
command -v pg_dump >/dev/null || { echo "Chybí pg_dump: brew install libpq"; exit 1; }
command -v supabase >/dev/null || { echo "Chybí Supabase CLI: brew install supabase/tap/supabase"; exit 1; }

PRAC="$(mktemp -d)"; trap 'rm -rf "$PRAC"' EXIT
mkdir -p "$PRAC/supabase" "$CIL"
printf 'project_id = "%s"\n' "$REF" > "$PRAC/supabase/config.toml"
supabase link --project-ref "$REF" --workdir "$PRAC" </dev/null >/dev/null 2>&1 || { echo "Připojení k Supabase selhalo. Přihlas se: supabase login"; exit 1; }
supabase db dump --linked --dry-run --workdir "$PRAC" </dev/null 2>/dev/null | grep '^export PG' > "$PRAC/pg"
. "$PRAC/pg"; rm -f "$PRAC/pg"
export PGSSLMODE=require PGCONNECT_TIMEOUT=15 PGOPTIONS='-c role=postgres'

pg_dump --role postgres -Fc -n public -n plan_internal -n auth -n storage -n supabase_migrations -f "$CIL/databaze.dump"
psql -X -Atc "select coalesce(json_agg(j), '[]') from cron.job j" > "$CIL/planovac.json"
echo "Uloženo: $CIL"
node "$REPO/scripts/databaze/obnova-zkouska.mjs" "$CIL"
