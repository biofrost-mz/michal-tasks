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

## 3. Ověření správy týmu, tokenů a poznámek (18. 12. 2026)

Třetí testovací účet `zentero-test-c@example.invalid` (member). Skripty `scripts/rls-live/check-team.mjs` a `check-notes.mjs`.

| Oblast | Výsledek |
|---|---|
| Admin vs. admin: admin nezmění ani neodebere jiného správce, nepovýší člena na správce; owner smí změnit roli správce; admin smí měnit/odebrat člena; člen neodebere vlastníka | ✓ 7/7 |
| Odebrání člena s předáním (tok `applyTeamChange`): kontrola najde otevřené úkoly, po předání 0, nový řešitel je vidí, odebraný nevidí úkoly prostoru, hotové úkoly zůstávají v historii | ✓ 6/6 |
| Token `znt_*`: vytvoření, zápis (201), cizí ho nevidí ani neodvolá, odvolaný → 401, viewer → 403, odebraný → 403, viewer token nevytvoří, neplatný → 401 | ✓ 9/9 |
| Incident P0-8 – reálná aplikace (lokální Vite proti živé DB, účet C), 1440 i 390 px: okamžitý odchod uloží název i obsah, obsah po reloadu, reload během pomalého zápisu obsah neztratí, výpadek zápisu je vidět a po obnovení spojení se uloží, poznámka zůstává v prostoru, bez chyb stránky | ✓ 14/14 |
| `npm run lint` / `npm test` (286) / `npm run build` / `test:design`, `test:tags`, `test:team`, `test:delivery`, `test:workspace`, `test:profile`, `test:appearance` | ✓ vše 0 |

Pozn. k P0-8: při „reloadu během pomalého zápisu“ zápis v obou šířkách doběhl ještě před zánikem stránky; cesta „Obnovit koncept“ se tak živě neuplatnila (pokrývají ji jednotkové testy `NotesPage.reliability.test.jsx`).

### Nalezeno a opraveno: první načtení prázdného prostoru padalo

`seedIfEmpty` vkládal ukázkový projekt s ID `${workspaceId.slice(0,8)}-seed-proj-test`, což není UUID → 22P02 a **celé úvodní načtení každého nového prázdného prostoru selhalo**. Oprava: `sid()` generuje deterministické UUID (`derivePromotedTaskId`), selhání ukázkových dat už nezablokuje načtení (`AppContext.jsx`). Testy v `workspaceService.test.js` a `AppContext.switchWorkspace.test.jsx`.

### Nalezeno a opraveno: pravidla `*_own` obcházela členství (P0-15) – nasazeno 18. 12. 2026

Na `tasks`, `projects`, `tags`, `task_tags` existují permisivní pravidla `owner = auth.uid()` (SELECT/INSERT/UPDATE/DELETE). Živě doloženo (`check-team.mjs`, 23/36 před opravou):

- kdokoli přihlášený **vloží úkol, projekt i štítek do cizího prostoru** a oštítkuje cizí úkol,
- viewer upravuje vlastní obsah a vkládá úkoly,
- odebraný člen dál vidí, upravuje a maže obsah, který v prostoru založil.

Migrace `20261219130000_drop_owner_bypass_policies.sql` odstraní 21 pravidel `*_own` a z `attachments` větev `workspace_id IS NULL` (0 řádků). Pravidla podle `workspace_id` zůstávají. Zkouška nanečisto v transakci: member upraví svůj úkol ✓, viewer neupraví ani nevloží ✓ a vidí obsah ✓, odebraný nevidí/neupraví/nesmaže ✓, nečlen nevloží úkol/štítek ani vazbu ✓, owner vidí, štítkuje, upravuje a maže ✓. Řádky bez prostoru (projects 2, tags 10) aplikace stejně nenačítá.

## Zbývá

Po nasazení (`supabase db push`; migrace přečíslována za Codexovu již nasazenou `20261219120000_tag_studio_transactions`, která je kompatibilní – `SECURITY INVOKER` a zápisy jen v prostoru editora): v DB nezůstalo žádné pravidlo `*_own` na obsahu. `check.mjs` 36/36, `check-team.mjs` 36/36, `check-notes.mjs` 14/14.

- Nekonzistence k rozhodnutí: `projects_delete` povoluje mazání projektů jen owner/admin, ale starší `"Delete projects"` (can_write) ho povoluje i členům; UI omezení nemá.
