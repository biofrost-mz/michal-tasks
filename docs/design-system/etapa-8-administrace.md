# Etapa 8 – Administrace · průběžný záznam (Claude, 18. 12. 2026)

Větev `claude/zentero-izolace`. Cíl podle `etapy.json`: připojit skutečná data, odlišit globální účty od členů prostoru a zkontrolovat rozsah exportů. Výstup: oprávnění platí i při přímém otevření, grafy odpovídají detailu a export neobsahuje obsah AI zadání. Předloha: `scratch/zentero-admin/`.

## P0-16 · Veřejně spustitelné funkce SECURITY DEFINER (nasazeno 18. 12. 2026, 20:53)

**Nález.** Supabase uděluje `EXECUTE` u nových funkcí přímo rolím `anon` a `authenticated`. Migrace `20261213150000` a `20261213160000` odebíraly přístup jen přes `REVOKE … FROM PUBLIC`, což tato přímá oprávnění nezruší. Ověřeno živě před opravou:

| Funkce | Co šlo bez přihlášení |
|---|---|
| `get_admin_task_counts()` | ID všech uživatelů s počty úkolů (anonymní volání vrátilo 2 řádky) |
| `check_and_increment_rate_limit(uuid, text, int)` | vyčerpat limit AI libovolného účtu, zaplnit `ai_rate_limits` |
| `check_ai_rate_limit(…)` | totéž (starší, nepoužívaná) |
| `cleanup_stale_backend_records()` | spustit noční úklid |
| `can_write`, `is_workspace_member`, `workspace_role`, `is_system_admin(uuid)` | zjišťovat členství a role cizích účtů |

**Oprava.** Migrace `20261219160000_revoke_public_rpc_execute.sql` s rollbackem `supabase/rollbacks/20261219160000_revoke_public_rpc_execute.rollback.sql` mění jen oprávnění, data ne:
- První čtyři funkce smí spouštět jen `service_role`. Volají je Edge funkce `admin-users`, `_shared/ai.ts` a `daily-reminders`, všechny přes service klíč.
- Pomocné funkce RLS a `create_inbox_webhook_token` smí spouštět jen přihlášený uživatel. Nepřihlášený teď na tabulkách dostane `42501` místo prázdného výsledku; aplikace před přihlášením data nečte.

**Ověření.**
- Suchý běh s rolemi (vrácen zpět): anon 4× zamítnuto a členství zamítnuto, tabulky `42501`. Přihlášený účet C má RLS funkční a admin funkce zamítnuté. `service_role` počty i limit AI funkční.
- Po nasazení: anon volání vrací `401`, `service_role` `200`.
- Živé kontroly po nasazení: `check.mjs` 36/36, `check-team.mjs` 36/36 (včetně tokenů `znt_*`), `check-search.mjs` 10/10, `check-shell-live.mjs` 28/28.

**Zbývá (vědomě).**
- Přihlášený uživatel může dál volat `can_write` / `is_workspace_member` / `workspace_role` s cizím `uid`. Používají je pravidla RLS, takže oprávnění zůstat musí. Zjistit tak jde jen členství pro známá UUID, která už neunikají. Úplné řešení by byl přepis funkcí na `auth.uid()`.
- Výchozí oprávnění pro nové funkce zůstávají. Každá nová funkce SECURITY DEFINER musí mít explicitní `REVOKE … FROM PUBLIC, anon, authenticated`.

## Plán zbytku etapy

1. Statistiky podle předlohy: filtr projektu, vývoj 7/14/30 dní s porovnáním, stav úkolů, k řešení, aktivní projekty. Skutečná data, kontrola, že součty v grafech odpovídají detailu.
2. Správa uživatelů: globální účty (`app_admins`, `admin-users`) oddělené od členů prostoru; oprávnění i při přímém otevření `#admin` / `#admin-users`.
3. Technická administrace: export diagnostiky a záznamy chyb bez obsahu AI zadání.
