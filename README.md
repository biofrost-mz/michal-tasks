# Zentero (Task & Project Manager)

Osobní webová a mobilní PWA aplikace pro správu úkolů, rychlých poznámek, projektů a e-mailové komunikace s integrovanou AI asistencí. Produkčně běží na `https://tasks.zichmichal.cz` (Vercel) nad backendem v Supabase (`kdzztkclpfgnjjqovkns`).

---

## Technologický stack

- **Frontend:** JavaScript (JSX), React 19 (`19.2.0`), Vite 7 (`7.3.1`), Custom CSS design tokeny (`src/styles/tokens.css`, `src/styles/atlas-shell.css`), `@dnd-kit` (`@dnd-kit/core`, `@dnd-kit/sortable`), `DOMPurify` (`3.5.1`).
- **PWA:** Vlastní Service Worker (`src/sw.js`) + `workbox-build`, iOS standalone režim (`viewport-fit=cover`, `100dvh`). Start z posledního stavu a čtení bez internetu (`src/boot/offlineStart.js`, kontrola `npm run test:offline`). Úkoly a Rychlý seznam jdou bez signálu i měnit, změny čekají v zařízení (`src/offline/outbox.js`, kontrola `npm run test:ukladani`).
- **Backend & DB:** Supabase (PostgreSQL + RLS podle `workspace_id`, Supabase Auth, Storage bucket `attachments`, 11 Edge Functions v TypeScript/Deno).
- **AI integrace:** Sdílený klient `supabase/functions/_shared/ai.ts` (primárně Google Gemini `gemini-2.5-flash` / `gemini-2.5-pro` přes hlavičku `x-goog-api-key`, s automatickým fallbackem na Anthropic Claude při výpadku/přetížení).
- **Testy & kvalita:** Vitest 4 + `jsdom` (75 testovacích souborů / 546 testů na `main`) + izolovaný Postgres 16 RLS integrační test v CI (`supabase/tests/z20_notes_rls_integration.sql`), ESLint 9.

---

## Klíčové funkce (aktuální stav)

### 1. Správa úkolů, lidí a čekání
- **Úkoly (`TasksPage`, `AtlasTaskCard`, `TaskDrawer`):**
  - [Plán](docs/design-system/etapa-6-plan.md) odděluje osobní den práce od termínu úkolu, nabízí týdenní desku, denní rozvrh na mobilu a doplnění dne ze zásobníku (2.11.0). Vyžaduje migraci `20261219180000`, nouzově se vypíná přes `VITE_PLAN_PILOT=false`. Kontrola přes `npm run test:plan`.
  - [Pilot Moje úkoly](docs/design-system/etapa-5-ukoly.md) přidává seznam, tabulku a karty nad společnými daty. Ve vývoji je výchozí, v produkčním buildu jej zapíná `VITE_TASKS_PILOT=true`. Prohlížečové scénáře spouští `npm run test:tasks`.
  - Stavy `todo`, `doing`, `waiting`, `done`, priority (`low`, `medium`, `high`), podúkoly (`subtasks`), průběh a fáze (`phases`), tagy, hvězdička (`starred`), termíny (`dueDate`), připomínky (`remindAt`) a deterministické D&D řazení přes atomickou DB RPC `reorder_tasks(items)`.
  - **Chytré opakování (`recurrenceService.js`):** `daily`, `weekdays` (Po–Pá s přeskočením víkendu), `weekly`, `monthly` (korekce konců měsíců, např. 31. → 28./30.), `yearly`.
  - **Lidé & stav „Čeká na“:** Pole `waiting_for` (např. *reakce mailem od Malone*) a `collaborators[]` viditelné přímo jako štítky (`⏳ …`, `👥 …`) na kartách úkolů.
  - **Hlídač čekání:** Úkoly ve stavu `waiting` nebo s vyplněným `waiting_for` starší než 3 dny bez aktivity zobrazují štítek `🔔 N d bez reakce` a mají v **Úkolech** rychlý filtr **🔔 Bez reakce 3+ d**.
  - **Hromadné akce & uložené pohledy:** Hromadný výběr, `bulkSnooze`, změna priority/projektu, uložení vlastních filtrů (`savedViews`).
- **Rychlý seznam (`QuickTodosPage`):** Okamžité poznamenání drobných úkolů s převodem na plný úkol (`→ Úkol`), chráněné idempotentním dvoufázovým převodem (`quickTodoPromoteService.js`) s deterministickým UUIDv5 ID cílového úkolu, ověřením DB existence a stavu `status !== "deleted"` přes `fetchTaskById`, oddělením hlavního insertu od synchronizace tagů a kontrolou aktivního kontextu (`Z05`, `Q01`).
- **Projekty, Časová osa a Poznámky (`ProjectsPage`, `TimelinePage`, `NotesPage`):** Projektové karty s progress barem, chatem nad projektem, editor poznámek (Tiptap, ukládá HTML; `src/components/notes/`) a přílohy (`attachmentService.js` s limitem 10 MB a blokací spustitelných/HTML/SVG typů). Poznámky mají sériovou frontu zápisů s odděleným verzováním názvu i obsahu proti dílčím mutacím/opožděným odpovědím i smazání za letu (`N02`), potvrzené DB výsledky přes `.select("id")`, flush při přepnutí poznámky, poctivý chybový stav načtení s tlačítkem **Zkusit načíst znovu** (`N03`), obnovu osiřelých konceptů po selhaném insertu (`N01`, `noteDraftStorage.js`, `Z03`), sjednocené primární i sekundární vazby poznámek (`noteRelationsService.js` napříč detailem úkolu, projektem, projektovým AI chatem i přehledem poznámek — `Z07`), pravdivé statistiky dokončených úkolů podle `completedAt` v zóně `Europe/Prague` (`taskStatsService.js` — `Z08`) a vzájemně se vylučující stavové sekce na Dashboardu s podloženými důvody doporučení (`dashboardService.js` — `Z09`).
- **Galerie a editor Poznámek:** Rozložení podle schváleného náhledu, barevné obálky, souvislosti, přehled revizí a kontrolních seznamů, režim soustředění a modály s responzivním výběrem štítků. Osobní vzhled, termíny revizí, priorita, historie a ruční propojení poznámek jsou uloženy lokálně podle uživatele a pracovního prostoru.
- **Propojený rám a vlastní piktogramy (`2.8.0`):** Nové rozvržení Connected App Shell (ambientní světlo + jemné zrno na rámu, zapuštěná zaoblená pracovní plocha, sjednocená plná šířka stránek s `32px` okrajem, horizontální záložky v *Nastavení* i *Administraci*), přepracované okno „Co je nového“ a **18 vlastních piktogramů** pro pracovní prostory (`workspaces.identity`) i projekty (`projects.icon`) synchronizovaných přes Supabase napříč zařízeními.

### 2. AI nástroje
- **Smart Capture (`naturalDate.js` + `QuickAdd.jsx`):** Zápis přirozeným jazykem přímo z řádku (rozpozná datum, čas připomínky, prioritu `!vysoka`, `#projekt`/`#tag`) + jednoklikový **AI rozpad na podúkoly** přímo v modalu.
- **E-mail → Úkol (`QuickAdd.jsx` & `TaskDrawer.jsx`):**
  - V `QuickAdd` lze vložit celý e-mail/vlákno (až 6 000 znaků) — AI (`draft_task`) navrhne rozdělení úkolů, projekt, tagy, termín, detekci duplicit, `status` (`waiting` vs `todo`), `waitingFor`, `collaborators` i `subtasks`.
  - V `TaskDrawer` sekce **Zpracovat e-mail / komunikaci (AI)** (`parse_email`) z vloženého mailu vytáhne aktuální stav, doporučení, lidi, čekání, podúkoly a jedním klikem vše zapíše do úkolu.
- **AI Follow-up generátor (`TaskDrawer.jsx`, `followupService.js` → `followup_message`):** U čekajících úkolů vygeneruje návrh připomínky (přepínač *Tykání / Vykání*) s čistým kopírováním (**Kopírovat zprávu**) a samostatnou potvrzenou evidencí odeslání (**Zaznamenat odeslání**, vyžaduje potvrzení uživatele), správným `this` kontextem pro `supabase.functions.invoke` (`R01`) a session tokenem proti opožděnému potvrzení při přepnutí A→B→A (`R04`).
- **AI roztřídění Inboxu (`AIInboxTriage.jsx` → `triage_inbox`):** Jedním klikem roztřídí až 15 nezařazených úkolů (doplní projekt, prioritu, termín, tagy).
- **AI Denní plán (`AIDailyPlan.jsx`, `dailyPlanService.js` → `ai-daily-plan`):** Bere v potaz aktuální čas v `Europe/Prague`, `waiting_for` i `collaborators`, zobrazí klikací tlačítka zmíněných úkolů, 1-klik akci **Přidat N mezi Top úkoly** (`{ starred: true }`, beze změny termínů — `Z02`) a striktní izolaci stavu, cache i asynchronních požadavků podle `userId:workspaceId` (`R04`).
- [Pilot Týdenní revize](docs/design-system/etapa-6-tydenni-revize.md) přidává průchod výběrem, historii, výhled a další kroky. V produkčním buildu jej zapíná `VITE_REVIEW_PILOT=true`. Kontrola přes `npm run test:review`.
- [Projekty](docs/design-system/etapa-5-projekty.md) ve verzi 2.5.0 přebírají rozložení schváleného HTML náhledu včetně mobilního průběhu, Kanbanu, sloupců úkolů a projektového zápisníku. Kliknutí na štítky, termín a odhad od verze 2.5.1 otevírá odpovídající editor úkolu. Kontrola přes `npm run test:projects`.
- [Přehled](docs/design-system/etapa-6-prehled.md) propojuje Můj den s Plánem a nabízí výběr úkolů podle volné kapacity (2.4.0). Produkční sestavení vyžaduje `VITE_DASHBOARD_PILOT=true`, kontrola běží přes `npm run test:dashboard`. Ve verzi 2.6.0 má sekce Moje úkoly jednotný responzivní panel filtrů podle návrhu Fluid 04.4 a opravené rozložení metadat karet.
- **AI Týdenní čistka (`WeeklyCleanup.jsx` → `cleanup_review`):** Review úkolů bez aktivity ≥ 14 dní.
- **AI Projektový plánovač & Chat (`ai-project-planner`, `gemini-project-chat`):** Vygenerování struktury nového projektu a kontextový chat nad existujícím projektem (včetně `waitingFor`, `collaborators` a popisů úkolů).

### 3. Rychlé ovládání a automatizace
- **Nový obal a hledání (výchozí, nouzově `VITE_NAV_PILOT=false`; `src/shell/`, `src/navigation/`):** postranní panel s barevnou aktivní ikonou, přepínač prostoru, plovoucí ikonová mobilní lišta (46 px), hledání `⌘K` / `/` s rozsahy, prefixy `>` `@` `#`, nedávnými a uloženými dotazy a serverovým rozsahem *Všechny prostory* (RLS), centrum upozornění (`#notifications`) a zkratky `g` + klávesa. Viz [etapa 3](docs/design-system/etapa-3-navigace.md).
- **Paleta příkazů (starý obal, jen při `VITE_NAV_PILOT=false`, `CommandPalette.jsx`):** Vyhledávání úkolů, projektů, poznámek, tagů, **lidí** (skupina *Lidé* vyfiltruje vše pro konkrétní osobu), spuštění **AI Brain Dump** (delší text rovnou do AI generátoru úkolů) a **AI roztřídění Inboxu**.
- **Apple Shortcuts / Externí Webhook (`inbox-webhook`):**
  - V **Nastavení → Workspace → Integrace (Inbox Webhook & Apple Shortcuts)** lze generovat a rušit osobní API tokeny (`znt_...`, v DB uložen pouze SHA-256 hash v `user_api_tokens`).
  - Endpoint `POST https://kdzztkclpfgnjjqovkns.supabase.co/functions/v1/inbox-webhook` (hlavička `x-api-key: <token>`) ukládá výchozím směrem do **Rychlého seznamu (`quick_todos`)**, nebo při `"target": "task"` do `tasks`.
- **Notifikace & Export:** Denní přehled e-mailem (`daily-reminders`), časové připomínky e-mailem (`task-reminders`) a Web Push (`push-notify`) s oddělenými příznaky doručení (`remind_email_sent_at`, `remind_push_sent_at`) a záloha workspace do JSON/Markdownu (`WorkspaceSettingsPage.jsx`).

---

## Struktura repozitáře

```text
src/
├── App.jsx                        # Shell, routing podle stavu, mobilní PWA proměnné
├── appMeta.js                     # APP_NAME ("Zentero"), verze, titulky stránek
├── releaseNotes.js                # záznamy okna „Co je nového“ (každá větší verze)
├── supabase.js                    # Supabase klient + AI history tracking
├── context/
│   ├── AppContext.jsx             # Hlavní kontext aplikace
│   └── mutations/                 # Vyčleněné mutace (useNoteMutations, useProjectMutations, useTagMutations)
├── services/                      # Datová a doménová vrstva (*Service.js + *.test.js)
├── components/                    # UI komponenty (QuickAdd, TaskDrawer, AIDailyPlan, AIInboxTriage, ...)
├── layout/                        # AtlasSidebar, AtlasTopBar, MobileNav, WorkspaceSwitcher
├── pages/                         # Stránky (DashboardPage, TasksPage, QuickTodosPage, ProjectsPage, ...)
└── styles/                        # Design tokeny a styly (tokens.css, atlas-shell.css)

supabase/
├── config.toml                    # Konfigurace Edge funkcí (verify_jwt = false pro cron/webhook funkce)
├── migrations/                    # Inkrementální SQL migrace (vč. RLS, RPC a indexů)
└── functions/
    ├── _shared/                   # ai.ts (CORS, DB rate limit, Gemini/Claude fallback, timing-safe cron), validate.ts, email.ts
    ├── ai-task-assist/            # subtasky, tagy, popis, priorita, poznámky, draft_task, cleanup_review, triage_inbox, parse_email, followup_message
    ├── ai-daily-plan/             # Denní AI přehled a doporučení
    ├── ai-project-planner/        # Generátor struktury projektu (Zod validace)
    ├── gemini-project-chat/       # Kontextový chat nad projektem
    ├── gemini-task-optimize/      # Optimalizace názvu a podúkolů úkolu
    ├── inbox-webhook/             # Apple Shortcuts / webhook endpoint (x-api-key)
    ├── daily-reminders/           # Cron denního e-mailu + volání cleanup_stale_backend_records()
    ├── task-reminders/            # Cron e-mailových připomínek
    ├── push-notify/               # Cron Web Push notifikací
    ├── admin-users/               # Admin správa uživatelů
    └── client-error-log/          # Sběr klientských chyb do app_error_logs
```

---

## Lokální spuštění a ověření

1. Zkopíruj `.env.example` do `.env.local` a doplň `VITE_SUPABASE_URL` a `VITE_SUPABASE_ANON_KEY`.
2. Spuštění a kontrola:

```bash
npm install
npm run dev      # Lokální vývojový server
npm run lint     # ESLint kontrola (src/)
npm test         # Vitest unit testy (43 souborů / 325 testů)
npm run build    # Produkční build + PWA service worker (dist/sw.js)
```

---

## Nasazení a backendové příkazy

- **Frontend (Vercel):** Push do větve `main` na GitHubu (`biofrost-mz/michal-tasks`) automaticky sestaví a nasadí produkci na `tasks.zichmichal.cz` (hlavičky a HSTS/CSP jsou ve `vercel.json`). Složka `dist/` není verzovaná v Gitu.
- **Supabase DB migrace:**
  ```bash
  supabase db push < /dev/null
  ```
- **Supabase Edge funkce:**
  - Funkce s vlastní autentizací (token / `x-cron-secret` / `x-api-key`):
    ```bash
    supabase functions deploy daily-reminders task-reminders push-notify inbox-webhook --no-verify-jwt --project-ref kdzztkclpfgnjjqovkns
    ```
  - Funkce chráněné Supabase JWT uživatele:
    ```bash
    supabase functions deploy admin-users client-error-log ai-task-assist ai-daily-plan ai-project-planner gemini-project-chat gemini-task-optimize --project-ref kdzztkclpfgnjjqovkns
    ```
- **Secrets v Supabase (`supabase secrets list`):** `GOOGLE_GENERATIVE_AI_API_KEY`, `ANTHROPIC_API_KEY`, `RESEND_API_KEY`, `CRON_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (+ volitelně `APP_URL`).

---

## Další dokumentace

- [Design systém Zentera](docs/design-system/README.md) — návrh pravidel, pořadí migrace a kritéria pro vydání. Základy [etapy 0](docs/design-system/etapa-0.md) lze vyzkoušet po spuštění `npm run dev` na cestě `/?design-system=1`. V lokálním vývoji je k dispozici [pilot Nastavení → Vzhled](docs/design-system/etapa-1.md) s galerií, pojmenovanými motivy, vlastní barvou a volbami povrchu. Bez přihlášení lze tentýž editor vyzkoušet na `/?appearance-demo=1` s odděleným úložištěm. Produkční sestavení ho ve výchozím stavu nezahrnuje.
- [Etapa 2 · Můj profil](docs/design-system/etapa-2-profil.md) — v místním vývoji na `/#user-profile`, bez účtu na `/?profile-demo=1`. Zobrazované jméno se ukládá do účtu, doplňující nastavení vizitky do prohlížeče podle uživatele a prostoru. Editor se do sestavení zapíná přes `VITE_PROFILE_PILOT=true`.
- [Etapa 2 · Pracovní prostor](docs/design-system/etapa-2-prostor.md) — předvolby úkolů, pracovní kalendář, šablony, AI, integrace a export. Vývojová ukázka na `/?workspace-demo=1`, s účtem na `/#workspace-settings`. Kontrola přes `npm run test:workspace`.
- [Etapa 2 · Doručování upozornění](docs/design-system/etapa-2-dorucovani.md) — předvolby účtu, stav odběru zařízení, soukromí push a simulace rozvrhu. Vývojová ukázka na `/?delivery-demo=1`. Kontrola přes `npm run test:delivery`.
- [Etapa 2 · Členové týmu](docs/design-system/etapa-2-tym.md) — seznam a profil člena, pozvánky, role a předání práce. Vývojová ukázka na `/?team-demo=1`. Kontrola přes `npm run test:team`.

- [Etapa 2 · Štítky](docs/design-system/etapa-2-stitky.md) — pilot správy štítků a výsledky kontroly. Ukázka na `/?tags-demo=1`. Kontrola přes `npm run test:tags`.
- [Etapa 3 · Navigace a hledání](docs/design-system/etapa-3-navigace.md) — nový obal, hledání, upozornění a návrat (výchozí i v produkci; vypnout `VITE_NAV_PILOT=false` nebo `?nav=0`). Kontrola přes `npm run test:shell`; živá kontrola izolace serverového hledání `node scripts/rls-live/check-search.mjs`.
- [Etapa 7 · Vstup do aplikace](docs/design-system/etapa-7-vstup.md) — startovací obrazovka a stavy startu (přihlášení, data, chyba, offline); kontrola `npm run test:boot`; přístup k účtu v novém stylu (`src/auth/`), kontrola `npm run test:auth`; první spuštění (průvodce a karta První kroky, `src/onboarding/`), kontrola `npm run test:onboarding`.
- Jednotný vzhled — společný okraj karet na telefonu a zvolená barva v celé aplikaci; kontrola `npm run test:vzhled`; mobilní spodní lišta a její piktogramy, kontrola `npm run test:lista`.
- Spolehlivost ukládání — neodeslané úkoly, tichá obnova po návratu a střet dvou verzí poznámky; kontrola `npm run test:ukladani`.
- Editor poznámek — psaní, nabídka „/“, vkládání, HTML a neměnnost starých poznámek; kontrola `npm run test:editor`.
- [Etapa 9 · Přechod na nový vzhled](docs/design-system/etapa-9-prechod.md) — co z nového vzhledu běží v produkci, pořadí zapínání pilotů, aktualizace PWA, postup návratu a úklid starých stylů.
- [Etapa 8 · Administrace](docs/design-system/etapa-8-administrace.md) — statistiky ze skutečných dat (filtr projektu, vývoj, stav, K řešení, porovnání, CSV); kontroly `npm run test:admin` a `npm run test:admin-users` (správa účtů s pravidly v `supabase/functions/admin-users/policy.ts`).

- [`AGENTS.md`](AGENTS.md) — pravidla, konvence a guardrails pro AI asistenty pracující v tomto repozitáři
- [`ROADMAP.md`](ROADMAP.md) — stav dokončených sprintů (P0–P3) a otevřené náměty do budoucna
- [`AUDIT_REPORT.md`](AUDIT_REPORT.md) — hloubkový technický audit projektu před zahájením modernizace
