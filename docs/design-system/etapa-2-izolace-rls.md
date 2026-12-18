# Etapa 2 – izolace prostorů a RLS (Claude, 18. 12. 2026)

Větev `claude/zentero-izolace` (z `492656b`).

## 1. Přepnutí prostoru (P0-13) – hotovo

**Závada:** `switchWorkspace` nastavil `activeWorkspaceId` a `lastWorkspaceId` hned, data načítal až potom. Při selhání zůstal aktivní nový prostor se zobrazenými daty starého (a po reloadu se otevřel rozbitý prostor).

**Oprava (`src/context/AppContext.jsx`):** nový prostor, členy i všechna data (projekty, úkoly, štítky, poznámky, rychlé úkoly, přílohy) potvrdíme najednou až po úspěšném načtení. Selhání → původní prostor zůstává a zobrazí se chyba. Zastaralé odpovědi se zahazují podle tokenu, návrat do zobrazeného prostoru zruší rozběhnuté přepnutí. Kontext zápisů se zneplatní až při potvrzení, zápisy během načítání míří do původního prostoru. Stejně potvrzuje i úvodní načtení / refetch.

**Ověření:**

| Scénář | Výsledek |
|---|---|
| `AppContext.switchWorkspace.test.jsx` (10 scénářů: úspěch, selhání tags/projects/tasks/members, reload po selhání, 1→2→3, 1→2→1, pozdní chyba, zápisy během načítání) | ✓ (na starém kódu 6 selhalo) |
| Stávající R03 test „přepnutí zruší čekající mutace“ | ✓ |
| Prohlížeč (`scratch/p0-switch/check-switch.mjs`, 1440 a 390 px): úspěch, selhání, reload po selhání | ✓ `lastWorkspaceId` zůstává `demo`, data izolovaná |
| `npm run lint` / `npm test` / `npm run build` | ✓ (0 chyb, 284 testů, build OK) |

## 2. RLS (P0-14) – nasazeno 18. 12. 2026

Migrace `supabase/migrations/20261218180000_harden_invites_profiles_rls.sql`, rollback v `supabase/rollbacks/`.

| Změna | Před | Po |
|---|---|---|
| RPC pozvánek | `search_path=public`, pgcrypto je v `extensions` → **vytvoření i přijetí pozvánky v produkci padá (42883)** | `extensions.gen_random_bytes` / `extensions.digest`, EXECUTE jen `authenticated` |
| `invites_select` | každý člen prostoru | jen owner/admin |
| `invites_delete` | admin smaže i pozvánku na správce | jako `invites_update`: admin jen viewer/member pozvánky |
| `"Profiles readable"` (`user_profiles`, `USING (true)`) | kdokoli přihlášený čte jméno a e-mail všech | odstraněno; platí `profiles_select_self_or_workspace_member` |
| `"Update workspace"` | prostor smí upravit i admin | odstraněno; platí `workspaces_update` (owner / systémový správce) = `canEditWorkspace` v UI |

**Dopad na čtení profilů:** klient čte jen vlastní profil (`AppContext`, `OnboardingWizard`) a profily členů aktivního prostoru (`workspaceService.fetchMembers` → tým, řešitel, spolupracovníci, nastavení). Obojí pokrývá užší pravidlo. `admin-users`, `daily-reminders`, `task-reminders` používají service role – beze změny.

### Testovací účty (živá DB)

`zentero-test-a@example.invalid` (owner) a `zentero-test-b@example.invalid` (role se mění během testu), prostor „Zentero – test RLS“. Účty nemají heslo; relace přes admin `generate_link` (nic se neodesílá). Založení: `node scripts/rls-live/setup.mjs`.

### Výsledky `npm run test:rls-live` před nasazením (18. 12. 2026)

24/36 – selhání přesně v očekávaných místech:

- pozvánky nejde vytvořit ani přijmout (RPC 42883) – 9 kontrol pozvánek na tom závisí (bez pozvánky nejde ověřit ani mazání/rušení),
- člen vidí 4 cizí profily a po odebrání z prostoru dál vidí profil bývalého spolučlena,
- admin smí přejmenovat prostor.

Prošlo mj.: admin nesmí měnit/odebrat vlastníka, member nesmí měnit role ani zvát, odebraný člen nevidí ani neupraví úkoly prostoru, uživatel vidí jen úkoly svých prostorů, viewer nesmí upravit úkol, zrušenou pozvánku nejde přijmout, založení vlastního prostoru funguje, nelze se vloudit jako owner do cizího prostoru.

### Zkouška migrace nanečisto (transakce s ROLLBACK na živé DB)

owner vytvoří pozvánku ✓ · owner přejmenuje prostor ✓ · admin vidí pozvánky (2) ✓ · admin nesmaže admin pozvánku ✓ · admin nepřejmenuje prostor ✓ · admin vidí 0 cizích profilů a vidí profil spolučlena ✓ · member vidí 0 pozvánek ✓ · uživatel mimo prostor nevidí profil vlastníka ✓ · přijetí pozvánky ✓ · po přijetí profil vlastníka vidí ✓. Po ROLLBACK zůstala produkce beze změny.

### Po nasazení (`supabase db push`, 18. 12. 2026)

`npm run test:rls-live`: **36/36 prošlo.** V živé DB už neexistují `"Profiles readable"` ani `"Update workspace"`; RPC pozvánek mají EXECUTE jen `authenticated` a `service_role`.

## Zbývá (bod 3 zadání)

- „Admin nemůže měnit jiného správce“ potřebuje třetí testovací účet.
- Odebrání člena s předáním úkolů, odvolání tokenu `znt_*`, incident P0-8.
