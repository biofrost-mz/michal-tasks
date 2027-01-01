# Zentero (Task & Project Manager)

Osobní webová a mobilní PWA aplikace pro správu úkolů, rychlých poznámek, projektů a e-mailové komunikace s integrovanou AI asistencí. Produkčně běží na `https://tasks.zichmichal.cz` (Vercel) nad backendem v Supabase (`kdzztkclpfgnjjqovkns`).

---

## Technologický stack

- **Frontend:** JavaScript (JSX), React 19 (`19.2.0`), Vite 7 (`7.3.1`), Custom CSS design tokeny (`src/styles/tokens.css`, `src/styles/atlas-shell.css`), `@dnd-kit` (`@dnd-kit/core`, `@dnd-kit/sortable`), `DOMPurify` (`3.5.1`).
- **PWA:** Vlastní Service Worker (`src/sw.js`) + `workbox-build`, iOS standalone režim (`viewport-fit=cover`, `100dvh`). Start z posledního stavu a čtení bez internetu (`src/boot/offlineStart.js`, kontrola `npm run test:offline`). Úkoly a Rychlý seznam jdou bez signálu i měnit, změny čekají v zařízení (`src/offline/outbox.js`, kontrola `npm run test:ukladani`).
- **Backend & DB:** Supabase (PostgreSQL + RLS podle `workspace_id`, Supabase Auth, Storage bucket `attachments`, 11 Edge Functions v TypeScript/Deno).
- **AI integrace:** Sdílený klient `supabase/functions/_shared/ai.ts` (primárně Google Gemini přes hlavičku `x-goog-api-key`, při výpadku nebo přetížení automaticky Anthropic Claude; použité modely a jejich vyřazování hlídá `_shared/aiModels.ts` a jeho test).
- **Testy & kvalita:** Vitest 4 + `jsdom` (75 testovacích souborů / 546 testů na `main`) + izolovaný Postgres 16 RLS integrační test v CI (`supabase/tests/z20_notes_rls_integration.sql`), ESLint 9.

---

## Klíčové funkce (aktuální stav)

### 1. Správa úkolů, lidí a čekání
- **Úkoly (`TasksPage`, `AtlasTaskCard`, `TaskDrawer`):**
  - [Plán](docs/design-system/etapa-6-plan.md) odděluje osobní den práce od termínu úkolu, nabízí týdenní desku, denní rozvrh na mobilu a doplnění dne ze zásobníku (2.11.0). Vyžaduje migraci `20261219180000`. Kontrola přes `npm run test:plan`.
  - [Moje úkoly](docs/design-system/etapa-5-ukoly.md) mají od 3.5.0 hlavní plochu s úkolem na řadě, skupiny podle dne z Plánu a čtyři zobrazení: seznam, karty, nástěnku a tabulku. Prohlížečové scénáře spouští `npm run test:tasks` a `npm run test:moje-ukoly`.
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
- [Týdenní revize](docs/design-system/etapa-6-tydenni-revize.md) přidává průchod výběrem, historii, výhled a další kroky. Kontrola přes `npm run test:review`.
- [Projekty](docs/design-system/etapa-5-projekty.md) ve verzi 2.5.0 přebírají rozložení schváleného HTML náhledu včetně mobilního průběhu, Kanbanu, sloupců úkolů a projektového zápisníku. Kliknutí na štítky, termín a odhad od verze 2.5.1 otevírá odpovídající editor úkolu. Kontrola přes `npm run test:projects`.
- [Přehled](docs/design-system/etapa-6-prehled.md) propojuje Můj den s Plánem a nabízí výběr úkolů podle volné kapacity (2.4.0). Ve verzi 2.6.0 má sekce Moje úkoly jednotný responzivní panel filtrů podle návrhu Fluid 04.4 a opravené rozložení metadat karet.
- **AI Týdenní čistka (`WeeklyCleanup.jsx` → `cleanup_review`):** Review úkolů bez aktivity ≥ 14 dní.
- **AI Projektový plánovač & Chat (`ai-project-planner`, `gemini-project-chat`):** Vygenerování struktury nového projektu a kontextový chat nad existujícím projektem (včetně `waitingFor`, `collaborators` a popisů úkolů).

### 3. Rychlé ovládání a automatizace
- **Obal a hledání (`src/shell/`, `src/navigation/`):** postranní panel s barevnou aktivní ikonou, přepínač prostoru, plovoucí ikonová mobilní lišta (46 px), hledání `⌘K` / `/` s rozsahy, prefixy `>` `@` `#`, nedávnými a uloženými dotazy a serverovým rozsahem *Všechny prostory* (RLS), centrum upozornění (`#notifications`) a zkratky `g` + klávesa. Viz [etapa 3](docs/design-system/etapa-3-navigace.md).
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
    ├── daily-reminders/           # Cron denního e-mailu, šablona template.ts a volání cleanup_stale_backend_records()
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
    # Pro oba druhy připomínek a Supabase Auth ověř obrázky digest-*.png a mail-*.png na APP_URL. Viz supabase/auth_email_templates.md.
    supabase functions deploy daily-reminders task-reminders push-notify inbox-webhook --no-verify-jwt --project-ref kdzztkclpfgnjjqovkns
    ```
  - Funkce chráněné Supabase JWT uživatele:
    ```bash
    supabase functions deploy admin-users client-error-log ai-task-assist ai-daily-plan ai-project-planner gemini-project-chat gemini-task-optimize --project-ref kdzztkclpfgnjjqovkns
    ```
- **Plánovač:** `supabase/planovac.sql` nastaví připomínky každých 5 minut a souhrn každou hodinu. Bez parametru `hourly=1` se souhrn odešle všem hned.
- **Záloha a obnova:** `npm run zaloha`, postup v [docs/OBNOVA-DATABAZE.md](docs/OBNOVA-DATABAZE.md).
- **Secrets v Supabase (`supabase secrets list`):** `GOOGLE_GENERATIVE_AI_API_KEY`, `ANTHROPIC_API_KEY`, `RESEND_API_KEY`, `CRON_SECRET`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (+ volitelně `APP_URL`).

---

## Další dokumentace

- [Design systém Zentera](docs/design-system/README.md) — návrh pravidel, pořadí migrace a kritéria pro vydání. Základy [etapy 0](docs/design-system/etapa-0.md) lze vyzkoušet po spuštění `npm run dev` na cestě `/?design-system=1`. V lokálním vývoji je k dispozici [pilot Nastavení → Vzhled](docs/design-system/etapa-1.md) s galerií, pojmenovanými motivy, vlastní barvou a volbami povrchu. Bez přihlášení lze tentýž editor vyzkoušet na `/?appearance-demo=1` s odděleným úložištěm. Produkční sestavení ho ve výchozím stavu nezahrnuje.
- [Etapa 2 · Můj profil](docs/design-system/etapa-2-profil.md) — v místním vývoji na `/#user-profile`, bez účtu na `/?profile-demo=1`. Zobrazované jméno se ukládá do účtu, doplňující nastavení vizitky do prohlížeče podle uživatele a prostoru.
- [Etapa 2 · Pracovní prostor](docs/design-system/etapa-2-prostor.md) — předvolby úkolů, pracovní kalendář, šablony, AI, integrace a export. Vývojová ukázka na `/?workspace-demo=1`, s účtem na `/#workspace-settings`. Kontrola přes `npm run test:workspace`.
- [Etapa 2 · Doručování upozornění](docs/design-system/etapa-2-dorucovani.md) — předvolby účtu, stav odběru zařízení, soukromí push a simulace rozvrhu. Vývojová ukázka na `/?delivery-demo=1`. Kontrola přes `npm run test:delivery`.
- [Etapa 2 · Členové týmu](docs/design-system/etapa-2-tym.md) — seznam a profil člena, pozvánky, role a předání práce. Vývojová ukázka na `/?team-demo=1`. Kontrola přes `npm run test:team`.

- [Etapa 2 · Štítky](docs/design-system/etapa-2-stitky.md) — pilot správy štítků a výsledky kontroly. Ukázka na `/?tags-demo=1`. Kontrola přes `npm run test:tags`.
- [Etapa 3 · Navigace a hledání](docs/design-system/etapa-3-navigace.md) — nový obal, hledání, upozornění a návrat. Kontrola přes `npm run test:shell`; živá kontrola izolace serverového hledání `node scripts/rls-live/check-search.mjs`.
- [Etapa 7 · Vstup do aplikace](docs/design-system/etapa-7-vstup.md) — startovací obrazovka a stavy startu (přihlášení, data, chyba, offline); kontrola `npm run test:boot`; přístup k účtu v novém stylu (`src/auth/`), kontrola `npm run test:auth`; první spuštění (průvodce a karta První kroky, `src/onboarding/`), kontrola `npm run test:onboarding`.
- Jednotný vzhled — společný okraj karet na telefonu a zvolená barva v celé aplikaci; kontrola `npm run test:vzhled`; mobilní spodní lišta a její piktogramy, kontrola `npm run test:lista`.
- Jednotný kalendář `src/design/Calendar.jsx` pro každý výběr data, kontrola `npm run test:kalendar`; Upozornění a nabídka Více, kontrola `npm run test:upozorneni`.
- Plán s časovou osou dne (`src/pages/plan/`), kontroly `npm run test:plan` a `npm run test:plan-den`.
- Spolehlivost ukládání — neodeslané úkoly, tichá obnova po návratu a střet dvou verzí poznámky; kontrola `npm run test:ukladani`.
- Editor poznámek — psaní, nabídka „/“, vkládání, HTML a neměnnost starých poznámek; kontrola `npm run test:editor`.
- [Etapa 9 · Přechod na nový vzhled](docs/design-system/etapa-9-prechod.md) — co z nového vzhledu běží v produkci, pořadí zapínání pilotů, aktualizace PWA, postup návratu a úklid starých stylů.
- [Etapa 8 · Administrace](docs/design-system/etapa-8-administrace.md) — statistiky ze skutečných dat (filtr projektu, vývoj, stav, K řešení, porovnání, CSV); kontroly `npm run test:admin` a `npm run test:admin-users` (správa účtů s pravidly v `supabase/functions/admin-users/policy.ts`).

- [`AGENTS.md`](AGENTS.md) — pravidla, konvence a guardrails pro AI asistenty pracující v tomto repozitáři
- [`ROADMAP.md`](ROADMAP.md) — stav dokončených sprintů (P0–P3) a otevřené náměty do budoucna
- [`AUDIT_REPORT.md`](AUDIT_REPORT.md) — hloubkový technický audit projektu před zahájením modernizace

### 3.16 · Návaznosti a doporučení

Před vydáním použij migraci `20261228153000_task_dependencies.sql` po migraci adresáře. Integrační test `supabase/tests/task_dependencies_integration.sql` patří do prázdné izolované databáze. Pro návrat stačí obnovit frontend 3.15 a ponechat vazby v databázi.

- V detailu úkolu určete předchůdce. Přehled vyloučí blokované úkoly z denních priorit a návrhu příštího týdne. Ruční změna stavu je možná. Vazby se obnovují při návratu do aplikace a po minutě v aktivním zobrazení.
- Osobní návrhy používají na zařízení posledních 120 identifikátorů uložených úkolů podle účtu a prostoru. Názvy, projekty, kontakty a štítky čtou z aktuálních dat. Pro doporučení jsou potřeba aspoň dvě shody.
- V hledání aktivního prostoru zkuste „Na co čekám od Elischky?“ nebo „Které projekty se dlouho neposunuly?“. Dotazy vyhodnocují místní česká pravidla.
- V Asistentovi poznámky zpracujte zápis po bodech, třeba „Hotovo: Připravit nabídku“. AI lze přizvat k hledání dalších úkolů. Pozornost nabízí společný návrh zprávy pro více čekajících bodů. Používají se stávající akce ai-task-assist a nastavení AI prostoru. Odesílání zpráv zůstává ruční.

### 3.17 · Společné podklady pro AI

V detailu úkolu, projektu a kontaktu i v Asistentovi poznámky otevři Podklady pro AI. Zaškrtnuté řádky včetně zobrazených úryvků se po potvrzení odešlou jako text přes existující akci `note_summary` funkce `ai-task-assist`. Výběr je omezený na 4 000 znaků. Překročení limitu vyžaduje zmenšit výběr. Výsledek lze zkopírovat.

Výběr vychází z aktuálního prostoru a uložených dat. Vynechá archivované, smazané a vyloučené zdroje, včetně poznámek propojených s vyloučenými projekty přes úkoly. U úkolů zahrne také přímé návaznosti. Kontext se sestavuje v `src/insights/context.js`.

### 3.18 · Zentero Asistent

Jiskry v horní liště otevřou Asistenta pro přihlášeného uživatele s právem úprav a zapnutou AI. Před odesláním vyber řádky z aktivního prostoru nebo vyhledej další podklady. Automatický výběr je omezen na 12 řádků, celý výběr na 4 000 znaků. Asistent používá stávající funkci gemini-project-chat. Očíslované odkazy otevírají pouze položky z daného výběru.

V paměti záhlaví zůstává až osm výměn. Do další otázky se volitelně připojují poslední dvě výměny, nejvýše 1 000 znaků z každé zprávy. Obnovení stránky, změna prostoru nebo účtu konverzaci ukončí. Nový chat ji vymaže. Pokud se podklady změní, starou konverzaci aplikace k dotazu nepřipojí.

### 3.19 · Asistent a Plán

Přesuny se připravují v prohlížeči z vybraných úkolů. Potvrzení používá existující RPC Plánu s revizí, poslední změnu lze 10 sekund vrátit. Týdenní rozpis střídá pondělí až pátek bez výpočtu kapacity. Odeslání otázky do AI je samostatná akce s limitem 4 000 znaků podkladů.

Volitelné soukromé kopie posledních osmi výměn vyžadují migraci `20261228190000_assistant_history.sql`. Ukládají otázky a odpovědi včetně případných citlivých údajů, klíče a kontrolní otisk zdrojů. Pokud se podklady změní nebo přestanou být viditelné, aplikace kopii neotevře. Kopie zůstává uložená až do smazání. Izolovaný test oprávnění je v `supabase/tests/assistant_history_integration.sql`.

#### Rozhraní Asistenta

Úvod počítá doporučení v prohlížeči z povolených podkladů. Výběr karty pouze připraví dotaz a zdroje. Před odesláním lze otevřít Podklady a upravit výběr. Při rozvržení týdne se kliknutím na den filtruje náhled, před potvrzením se vrať k celému výběru. Na širších obrazovkách lze návrh zobrazit vedle konverzace.

### 3.20 · Asistent v souvislostech

- Paměť se ukládá do existujících osobních nastavení `user_preferences` pod klíčem `assistant:<workspace_id>`. Každý zápis kontroluje revizi. Paměť se načítá při otevření okna, konflikty vyžadují nové načtení. Až 100 záznamů po 300 znacích. Lze upravit a zapomenout. Už uložené kopie chatů se zpětně nepřepisují.
- Návrhy paměti vycházejí z opakovaných vazeb kontaktu na projekt, prioritu nebo štítek. Započtou se i hotové úkoly. Uložení i přidání do podkladů AI je ruční. Hodnocení palci řadí doporučení podle preference v daném prostoru.
- Vyhledávání pracuje lokálně s českými tvary, skupinami příbuzných pojmů, přesnou frází, názvem a časem poslední změny. Dlouhé poznámky mají samostatně dohledatelné výňatky. U úkolů lze vybrat až 5 změn stavu z posledních 500 událostí prostoru. AI dostane viditelné vybrané řádky v limitu 4 000 znaků a volitelně dvě předchozí výměny.
- Kontext lze zvolit ručně nebo otevřít z Podkladů pro AI v projektu, úkolu, kontaktu a poznámce. Vyloučené projekty ani jejich záznamy se do dostupných vztahů nezahrnou.
- Doporučení hledají opakované odklady v posledních 50 změnách Plánu, čekání beze změny alespoň 7 dní, projekty bez pohybu 14 dní, odblokovanou práci, možné duplicity a závazky v zápisech. Podobnost názvů sama nic neslučuje.
- Pro příkaz „Z poslední schůzky vytvoř úkoly a připrav zprávu“ se vybírá naposledy upravený odpovídající zápis. Z celého textu se lokálně vyčtou rozpoznané úkoly. Po kontrole a potvrzení se vybrané úkoly ukládají postupně přes stávající ukládání úkolů. Při chybě vidíš již potvrzené kroky. Zprávu lze upravit a zkopírovat, nic se automaticky neodesílá.

Oproti 3.19 není nutná další migrace ani nasazení Edge funkcí.

### 3.21 · Vektorové hledání v Asistentovi

Tlačítko **Hledat** otevře vyhledávání nad zvoleným kontextem. Můžeš měnit dotaz a typ záznamu, otevřít zdroj nebo si pluskem sestavit výběr. **Použít v chatu** nahradí dosavadní podklady vybranými záznamy. Odeslání AI je samostatný krok. Vektorové řazení pomáhá i při ručním dohledávání podkladů v chatu.

- Index vzniká na vyžádání ve Web Workeru pouze z dostupných zdrojů aktuálního kontextu, včetně výňatků a historie. Soukromá paměť se neindexuje. Při změně dat nebo kontextu se index přestaví, po zavření se zahodí. Bez úložiště vektorů, síťových dotazů, nové migrace či služby pro embeddingy.
- Řídké vektory obsahují české slovní základy, skupiny pojmů a znakové trojice. Řazení využívá IDF, kosinovou podobnost, přesné fráze a souvýskyt slov ve více záznamech. Jde o lokální model s omezeným slovníkem významových vztahů. U velmi krátkých dotazů a v malém prostoru nemusí souvislosti najít.
- Výsledky vysvětlují shodu. Pro každý dotaz se vrací až 40 výsledků podle zvoleného typu. Při selhání workeru zůstává textové hledání. Testovací sada v `src/insights/vectorIndex.test.js` používá umělé příklady, nikoli soukromá data.

## 3.22.0 – Hlubší hledání v Asistentovi

V okně Hledat zapíná uživatel MiniLM jen pro dané hledání. Přepínač Původní shody / S MiniLM zachová výběr podkladů. Při potížích s modelem funguje původní řazení dál.

- Samostatný Web Worker načítá kvantizovaný model Xenova/paraphrase-multilingual-MiniLM-L12-v2 a tokenizer z Hugging Face na pevné revizi s kontrolou SHA-256. ONNX Runtime Web a WASM poskytuje aplikace. První načtení má přibližně 147 MB, další závisí na cache prohlížeče.
- Lokálně se zpracuje nejvýše 420 znaků a 96 tokenů na položku z povoleného kontextu. Vektory o 384 rozměrech zůstávají v paměti workeru do vypnutí nebo zavření. Neodesílají se do databáze. Pro nový kontext se index sestaví znovu.
- Hodnocení kombinuje kosinovou podobnost s pořadím z 3.21. Přesná fráze má přednost. Vyhledávání automaticky nepřidává výsledky do dotazu AI.
- Výjimka CSP pro WASM a stažení modelu je omezena na soubor semantic.worker v produkčním buildu. Před nasazením ověřit na preview hlavičku workeru a spotřebu paměti v Safari.

Stahování dat MiniLM ukazuje procenta podle velikostí souborů připnuté revize. Při změně revize aktualizuj velikosti i kontrolní součty v `semantic.worker.js`. Zastavit ukončí worker. Zkusit znovu založí nový, zvolený dotaz i podklady zůstanou v okně. Při přerušeném spojení nebo chybném souboru zůstává dostupné běžné vyhledávání.

## 3.23.0 – Hledání a související práce

- Hlavní hledání v aktivním prostoru doplňuje původní přímé shody o skupinu „Další shody podle významu“. Používá stejný lokální index a volitelný MiniLM jako Asistent. Příkazy, hledání ve všech prostorech a dotazy omezené stavem nebo časem zůstávají oddělené. Asistent může navíc procházet úryvky a historii v rámci svého výběru.
- Pořadí chrání přesnou frázi a pravděpodobné překlepy v delších slovech. U dotazů s čísly a překlepy má významová podobnost menší váhu.
- Zadávání využívá společné skupiny českých výrazů. Projekt, štítky, kontakt a opakované kroky vyžadují oporu ve více vlastních příkladech. MiniLM se při zadávání nespouští. Ruční výběr a pravidla mají přednost před odhadem projektu.
- V detailu úkolu se po zapnutí našeptávání a funkce AI zobrazí rozbalovací skupiny podobných úkolů a poznámek. Při přechodu na výsledek se nejprve uloží rozepsaná změna. Podobnost sama nevytváří vazbu v databázi.
- Opravy projektu a štítků v detailu se počítají po úspěšném zápisu. Volby jsou místní pro účet a prostor, maximálně 120 úkolů. Dvě obdobné opravy mohou převážit starší historii. Odstraněné úkoly se při vyhodnocení ignorují.
- Po ručním zapnutí MiniLM ukládá IndexedDB v databázi zentero-minilm-v1 až 3 000 vektorů posledního rozsahu na účet a prostor. Identifikátorem je otisk textu. Texty ani dotazy se do této cache neukládají. Vektory jsou odvozená uživatelská data a zůstávají na zařízení i po zavření okna. Smazání dat webu odstraní i tuto cache. Při nedostupném úložišti se počítají v paměti. Při každém hledání se znovu uplatní dostupnost záznamů a vyloučené projekty.

## 3.41.0 – Návaznosti a závazky (vývoj)

Přehled nabízí otevřené úkoly po odpovědi nebo splnění posledního předpokladu v posledním týdnu. Odpověď sama nedokončí úkol. V Komunikaci se ukládají vlastní sliby jako záznamy v průběhu úkolu (`phases[].pledge` s autorem, termínem a případným časem splnění). Text je viditelný členům s přístupem k úkolu. Osobní přehled odlišuje vlastní sliby od čekání na druhé.

Při jednotlivém dokončení z detailu, seznamu a Přehledu proběhne kontrola otevřených kroků, slibů, čekání a návazností. Detail nabídne odblokované úkoly, Soustředění zpřístupní podklady předchozí práce a navrhne návaznost i napříč projekty. Při zapnutém učení v prostoru s jediným členem nabídne také přidání kroků dokončených ve dvou nebo více podobných úkolech projektu. Zápisy využívají stávající služby bez migrace. Ověření přes `node scripts/check-work.mjs` se smyšlenými daty.

## 3.40.0 – Navázat na práci (nasazeno)

Přehled ukazuje rozpracované úkoly s posledním zápisem, poznámkou a dalším krokem. Úklid nabízí revizi po 7 dnech bez změny u rozpracovaných a po 30 dnech u ostatních. Osobní archiv Přehledu nemění projekt ani úkol. Plán, termín, Top a čekání mají před archivem přednost.

V detailu je režim soustředění s poznámkami, přílohami, kontakty, komunikací a Asistentem. Návrhy kroků využívají zadání, připojenou poznámku a podobný hotový úkol ve stejném projektu. Prioritu vysvětlují termíny, návaznosti, komunikace, stav projektu a historie přesunů. Čekání využívá adresář a samostatný den kontroly odpovědi. Návrhy vznikají lokálně bez nové migrace. Kontrola se smyšlenými daty přes `node scripts/check-work.mjs`.

## 3.39.0 – Zpětná vazba Asistenta (nasazeno)

Při zapnutém osobním učení se viditelné tipy z Dnes, denního návrhu a proaktivních podnětů ukládají do soukromé preference `feedback:<workspace>` přes stávající RLS s kontrolou revize. Bez migrace. Jeden záznam na úkol za 24 hodin po sekundě viditelnosti alespoň 60 % s nezakrytým středem nebo po přímé akci. Posledních 60 dní, nejvýše 600 záznamů, bez názvů a textů. Při dalším zápisu se vyřadí starší data.

Nastavení → Aplikace zobrazuje souhrn, naučené vzory a dvě uzavřená 14denní období. Reakcí je otevření nebo dokončení do 24 hodin. Dokončení se vyhodnocuje z aktuálních úkolů a odklad z historie Plánu nebo volby Zítra. Skrytí a odklad jsou zvláštní výsledky. Po dvou tipech bez reakce klesá váha tři dny, bez potlačení termínů na Přehledu. Lze vypnout učení i vymazat samotnou zpětnou vazbu. Ověření přes `node scripts/check-briefing.mjs`.

## 3.38.1 – Priorita mimo Plán (nasazeno)

Volitelná alternativa pod trojicí doporučení. Zobrazí se v osobním prostoru při zapnutém učení, pokud alespoň 75 % započítaných dokončení za posledních 60 dní proběhlo mimo Plán (nejméně 3 úkoly ve dvou různých dnech). Nabízí vlastní úkol s vysokou prioritou bez termínu, pokud je třetí doporučení méně prioritní Top nebo rozpracovaný úkol bez závazků. Nemění pořadí, stav ani plán.

## 3.38.0 – Osobní pořadí na Přehledu (nasazeno)

Dnes používá přepínač osobního učení Asistenta, jeho historii Plánu, opakované fráze i přijaté a odmítnuté návrhy odblokovaných úkolů za 60 dní. Porovnává jen rovnocenné úkoly. Naplánované úkoly, dnešní a prošlé termíny, kontroly odpovědí a odklady zůstávají beze změny. Vysvětlení a dočasné porovnání se ukáže pouze při změně výběru nebo pořadí první trojice.

Výpočet probíhá v prohlížeči bez nové migrace. Přehled do paměti nezapisuje. Ověření přepínače, porovnání a rozložení se smyšlenými daty přes `node scripts/check-briefing.mjs`.

## 3.37.0 – Inteligentní Přehled (nasazeno)

Doporučení na kartě Dnes řadí až tři další kroky podle termínů, kontrol odpovědí a návazností. Při větším počtu závazků lze otevřít nabídku přesunu v Plánu. Přehled sám úkoly nepřesouvá. Zobrazuje i aktivní projekty s otevřenou prací bez změny úkolů alespoň 14 dní.

Od druhé návštěvy karty Dnes zobrazuje změny úkolů podle posledních časových údajů. Čas návštěvy se ukládá do localStorage pro daného uživatele a prostor v tomto prohlížeči. Bez nové migrace. Kontrola nad ukázkovými daty přes `node scripts/check-briefing.mjs`.

## 3.36.0 – Inteligentní komunikace (nasazeno)

Zpracovat odpověď v Asistentovi, Komunikace u projektu, kontaktu nebo úkolu. Lokální česká pravidla porovnávají věty s otevřenými úkoly a adresářem. Vstupem je ručně vložený text, bez přístupu ke schránce nebo externímu modelu. Nastavení analýzy e-mailů a vyloučené projekty platí i zde. Uživatel kontroluje každý zápis před společným uložením. Přijatá odpověď vrátí čekající úkol k řešení, příslib uloží čekání a den kontroly, pouhý zápis stav nemění.

Historie vychází z průběhu sdílených úkolů a eviduje také potvrzená odeslání. Úprava nebo odstranění fáze mění historii. Slíbené datum a kontrola jsou v waiting_context, termíny a e-mailové připomínky se nemění. Kontrola je v aplikaci, bez samostatného push nebo e-mailu. Standardně první pondělí až pátek po příslibu, bez data 4 kalendářní dny nebo 2 po opakované komunikaci, s posunem přes víkend. Časové pásmo Europe/Prague.

Před frontendem aplikovat `20261230121500_communication.sql`. RPC `record_task_replies` běží s právy volajícího pod RLS, zamyká úkoly ve stejném pořadí a odmítne konfliktní dávku (1–20 položek). Změna pravidla v existující hodinové funkci, bez změn Edge. Návrat přes frontend 3.35, obnovit pouze tělo funkce refresh_assistant_signals z 3.34 přes CREATE OR REPLACE a odebrat authenticated právo EXECUTE k nové RPC. Zachovat historii i čekání. Ověření přes npm run test:databaze a node scripts/check-connections.mjs.

## 3.35.0 – Osobní pořadí podnětů (nasazeno)

Paměť Asistenta → Osobní učení. Přijetí vyžaduje úspěšnou odpověď na původní dotaz se všemi původními úkoly ve stejné verzi. Odmítnutí se započítá až po skrytí celé skupiny. Otevření a odklad jsou neutrální. Při vypnutém učení se zachová běžné řazení a skrytí bez hodnocení.

V soukromé předvolbě `assistant:<workspace>` uchovává `signalChoices` nejvýše 100 rozhodnutí (ID úkolů, druh, den v Praze, volba). Při zápisu se vyřadí historie starší než 60 dní a překryvy téhož druhu. Pro pořadí se použijí jen dostupné úkoly z posledních 60 dní. Po alespoň třech rozhodnutích ze dvou dnů a převaze alespoň dvou hlasů rozhoduje rozdíl přijetí a odmítnutí dělený počtem rozhodnutí plus čtyři. Shody zachovají pořadí ze serveru. Lze smazat nezávisle na denním učení. Bez další migrace.

## 3.34.0 – Proaktivní Asistent (nasazeno)

Migrace `20261230091500_proactive_assistant.sql` využívá pg_cron (17. minuta každé hodiny). Po zapnutí v Prostoru → Personalizace AI a synchronizaci nastavení vybírá pro editora jeho úkoly. Sleduje čekání beze změny alespoň 7 dní, odblokování za poslední 3 dny a poslední dokončení v aktivním projektu bez otevřených úkolů za 7 dní. Vyloučené projekty vynechá. Po vypnutí odstraní podněty při dalším běhu.

V `assistant_signals` zůstávají jen identifikátory, druh a časové údaje. Asistent při otevření znovu kontroluje dostupnost a verzi podkladů. Až tři čekající úkoly se stejnou jedinou vazbou na kontakt nabídne společně. Akce připraví dotaz k potvrzení. Nic se automaticky neposílá AI ani kontaktům. Odklad do místní půlnoci nebo skrytí do změny se synchronizuje přes databázi.

## 3.33.0 – Souvislosti a podklady Asistenta (nasazeno)

Úvod Asistenta nabízí rozbalovací sekci Souvislosti k revizi. Vychází z povoleného kontextu, bez volání AI. Dvojice otevřených úkolů porovnává v rámci projektu podle českých tvarů slov, čísel a typu činnosti. Vynechá opakované úkoly. Porovnání připraví dotaz, nic samo neodesílá ani neslučuje. Navrženou návaznost uloží až oprávněný uživatel. Kontakt lze přiřadit k poznámce na základě jednoznačné zmínky nebo společného úkolu. Projektová spolupráce je odvozená ze dvou a více dostupných položek. Návrhy lze přeskočit pro aktuální zobrazení. Regresní kontrola běží přes `node scripts/check-connections.mjs` s Playwright Chromium.

Asistent nabízí v Podkladech nejvýše tři další úkoly nebo poznámky. Každý návrh musí mít s jedním vybraným podkladem alespoň dvě různé potvrzené vazby. Kontakt nebo firma mají váhu 4, štítek 2 a projekt 1. Při shodě rozhoduje otevřený stav a potom poslední změna. Výběr respektuje povolený kontext a vyloučené projekty. Doporučení se sama do zprávy pro AI nepřidávají. Pokud pohled není dostupný, původní přímé vazby zůstávají funkční.

Dne 29. 12. 2026 byla vydána 3.32 přes PR #68. Produkční historie Supabase eviduje task_sync jako 20261229224416 a relationships jako 20261229224417. Nespouštět znovu podle lokální časové značky. Edge funkce daily-reminders v36, task-reminders v37 a push-notify v15. Kontrola dvojího zpracování proběhla izolovaně a rezervace také v produkční transakci s návratem změn.

## 3.32.0 – Spolehlivější synchronizace

Úpravy běžných polí úkolu procházejí přes `patch_task_checked`. Databáze zamkne řádek, ověří původní hodnoty měněných polí a přijme i shodné opakování. Střet PT409 ukončí pokus a aplikace obnoví aktuální stav. Samostatné vazby štítků, řazení, předávání řešiteli a staré položky fronty bez původních hodnot mají vlastní původní režim. U úprav úkolů se potvrzení zobrazuje až po odpovědi. Přechodné chyby řeší fronta při obnovení spojení a po 30 sekundách za běhu aplikace. Administrace v diagnostice zobrazuje počty a místní historii posledních 40 neúspěšných pokusů podle účtu a prostoru bez obsahu změn.

Po schválení nasazení nejdřív aplikovat `20261229234000_task_sync.sql`, potom aktualizovat společně `daily-reminders`, `task-reminders` a `push-notify` se sdíleným modulem `delivery.ts`, poté frontend. Ověřit volání POST se sdíleným tajemstvím plánovače. Všechny tři zachovávají verify_jwt=false a kontrolu isValidCronRequest. Při výměně funkcí zabránit souběhu nové a staré verze. Rezervace je unikátní pro termín a příjemce nebo den a příjemce, u push podle odběru. Při odmítnutí se uvolní. Při nejasném výsledku zůstává, takže zpráva může chybět. Denní funkce čistí rezervace po sedmi dnech. Návrat provést obnovením původního frontendu a funkcí mimo běh plánovače, migrace ponechat a před dalším během prověřit neuzavřené rezervace.

## 3.33 – Datový základ (samostatná příprava)

Migrace `20261229234500_relationships.sql` připravuje čtecí pohled `workspace_relationships` s právy volajícího. Aplikace se má dotazovat na konkrétní prostor a typ i ID výchozího nebo cílového záznamu. Vazby zahrnují projekt úkolu, hlavní projekt poznámky, štítky úkolu, předpoklady úkolu, zaměstnavatele a explicitní odkazy adresáře. Bez odhadovaných vazeb a bez zápisu zpět. Pro návrat stačí pohled nepoužívat a případně odebrat SELECT roli authenticated.

Izolovaný test obou migrací spustí `node supabase/tests/task_sync_integration.mjs` s dostupným balíčkem @electric-sql/pglite nebo jeho cestou v PGLITE_MODULE. Používá zjednodušené tabulky a testovací politiky. Před vydáním ověřit také proti plnému schématu podle supabase/tests/RLS_CHECKLIST.md.

## 3.31.0 – Chytřejší zadávání (vývoj)

V novém úkolu se po slovesech komunikace nabízejí i některé skloňované tvary křestních jmen. Připomínka podle části dne vyžaduje termín a potvrzení. Priorita vychází z textu nebo opakované volby v podobných osobních úkolech. Návrhy respektují vypnutí našeptávání. Bez migrace.

Nabídka Více, hledání a detail upozornění sdílejí zavírací tlačítko o velikosti alespoň 44 × 44 px. Dlouhé názvy prostorů se v nabídce zalomí.

## 3.30.1 – Sytější akcent a čistší Nastavení

Žlutý akcent používá ve světlém režimu sytou žlutou s tmavým textem. Nastavení už nemá drobečkovou lištu pod hlavní navigací a všechny sekce jsou v jedné horizontální řadě záložek, která se na telefonu posouvá.

## 3.30.0 – Rozložení na telefonu a počítači (vývoj)

- [Audit rozhraní](docs/AUDIT-3.29.1.md) pokrývá deset výchozích problémů. Opravy zahrnují překryvy detailu a hledání, přepínač projektů, čitelnost nového úkolu, dlouhé názvy, Plán, Nastavení, Přehled a zavírání hledání.
- Na menším displeji se v Plánu posouvají dny uvnitř týdne. Kliknutí na zkrácený název otevře celý úkol. V Nastavení jsou na telefonu vidět všechny sekce.
- Kontrola `npm run test:layout` používá izolovaná data, ukládá snímky do `scratch/layout` a běží také při PR do main. Pro WebKit použij `LAYOUT_BROWSER=webkit LAYOUT_WIDTHS=320,390,768 npm run test:layout`. Vyžaduje příslušný prohlížeč Playwrightu. Bez migrace.

## 3.29.1 – Adresář a mobilní okna (nasazeno)

- Osoba → Firma → Nová firma funguje i v prázdném adresáři. Vytvoření firmy je samostatný potvrzený zápis. Vazba vzniká až uložením osoby. Při shodě názvu nebo aliasu nabídneme existující firmu.
- Okna na stránce Štítky zachovávají vnitřní odsazení. Detail úkolu odděluje kontakty od spolupracovníků, výběr osoby má vlastní vyhledávací pole a iniciály.
- Bez migrace. Kontrolu založení a propojení na telefonu i počítači obsahuje `npm run test:tags`.

## 3.29.0 – Souvislosti a tipy v detailu úkolu (vývoj)

- Po rozbalení u otevřeného úkolu se zobrazí možné duplicity, zmíněné kontakty a signály z posledních 50 změn (čekání alespoň týden, znovuotevření nebo opakovaný odklad).
- Se zapnutým osobním učením v prostoru jediného člena se porovná nejvýš 12 posledních podobných dokončení. Návrh projektu, kontaktu nebo dokončeného podúkolu vyžaduje většinu ve vzorku a dva různé pražské dny. Kroky a kontakty se posuzují uvnitř stejného nebo navrženého projektu.
- Výpočty běží místně, respektují výluky Asistenta. Změny vyžadují potvrzení a využívají stávající ukládání. Bez migrace.

## 3.28.1 – Opatrnější osobní doporučení (nasazeno)

- Při zapnutém učení se vyhodnocují jen dokončení po vzniku úkolu. Pro změnu pořadí je potřeba alespoň tří různých příkladů ze dvou pražských dnů. Bez rozpoznaného vzorce je řazení shodné s vypnutým učením.
- V prostoru s jediným členem se u úkolů vytvořených tímto uživatelem bez jiného řešitele vyhodnocují opakované fráze i mimo osobní Plán. Samotná četnost projektu mimo Plán pořadí nemění. Kontrola probíhá lokálně a respektuje vyloučené zdroje.
- Při historické simulaci nelze z dnešního stavu odvodit přesné dřívější pořadí, termíny, členství ani přijetí návrhů. Pozitivní dopad na dokončování se zatím nepotvrdil. Bez migrace.

## 3.28.0 – Osobní učení Asistenta (vývoj)

- Volitelná funkce v Paměti Asistenta. Ve výchozím stavu vypnutá. Mezi nenaplánovanými tipy stejné úrovně, termínu a priority rozhoduje historie projektu a opakování českých frází. Ruční pořadí, dnešní termíny, překážky a dostupná kapacita zůstávají nadřazené.
- Výpočet na zařízení za 60 pražských dní vychází z povolených úkolů aktivních projektů a úkolů bez projektu, dat osobního Plánu a jeho posledních 50 změn. Dokončení v Plánu neidentifikuje autora změny. Tři různé úkoly stačí pro opakovanou frázi nebo projektový signál. Opakované odklady jednoho úkolu se v profilu počítají jen jednou.
- Po úspěšném potvrzení denního návrhu se v existující soukromé předvolbě Asistenta ukládá nejvýše 100 dvojic ID úkolu a dne, bez názvů a textů. Po změně dne se přijetí nepoužije. Pozastavení zachová historii, zapomenutí vymaže záznamy o přijetí bez změny Plánu. Bez migrace a bez volání jazykového modelu.

## 3.27.0 – Denní doporučení podle Plánu (vývoj)

- Denní výběr zachová dnešní závazky. Při doplňování priorit respektuje pracovní dny, výjimky, blokace a obsazenost osobního Plánu včetně dokončené práce. Bez odhadu počítá stejně jako návrhy Plánu s 30 minutami. Vyloučené úkoly mohou lokálně zabrat místo, jejich obsah se do doporučení nepřenáší.
- U předpokladů dnešní a zpožděné práce upřednostní ty, které přímo odblokují více úkolů. Při dalších otevřených předpokladech uvede, že jde o dílčí krok. Naléhavé úkoly mimo výběr ukáže v části Pohlídat. Bez změny datového modelu.

## 3.26.0 – Denní doporučení Asistenta (vývoj)

- V nové konverzaci v kontextu Celý prostor Asistent lokálně seřadí povolené úkoly aktivních projektů a úkoly bez projektu. Přednost má dnešní Plán v ručním pořadí, potom předpoklady dnešních a zpožděných úkolů a samotné termíny.
- Volná místa do tří priorit doplní další prací. Zachová i delší dnešní Plán. Zbývající naléhavé úkoly, překážky a čekání ukáže zvlášť. Doporučení vycházejí z pravidel, adresáře a načtených odkladů.
- Kliknutí otevře detail. Návrh přesunu zahrne pouze nové priority a vyžaduje potvrzení v Plánu. Bez migrace, odesílání zpráv nebo automatických zápisů.

## 3.25.0 – Týden v projektu (vývoj)

- Na záložce Úkoly porovnává posledních 7 pražských dnů včetně dneška s předchozími 7 dny pro aktuální úkoly projektu. Přibylo znamená vytvořeno. U starších dokončení bez data uvádí použití poslední úpravy.
- Termíny v příštích sedmi dnech včetně dneška prověří podle otevřených předpokladů, čekání nebo alespoň dvou odkladů v dostupné historii Plánu. Jde o pravidla, která vysvětlují riziko.
- U čekání bez změny alespoň týden nebo s termínem nejpozději pozítří nabídne kontrolu odpovědi. Adresář načte při rozbalení, používá vazby na úkol ve stejném prostoru. Zprávy se neodesílají. Bez migrace.

## 3.24.0 – Chytré projekty

Na stránce Projekty lze aktivní projekty s upozorněním vybrat filtrem **K řešení**. Řazení **Podle naléhavosti** upřednostní počet otevřených úkolů po termínu, pak počet různých úkolů k řešení. Datumové řazení dál používá nejbližší termín, i když je navrženým krokem jiný úkol.

V detailu aktivního projektu s úkoly se na kartě Úkoly automaticky zobrazuje souhrn. Tři rozbalovací skupiny ukazují úkoly k řešení, dokončenou práci za posledních sedm kalendářních dní a termíny v následujících sedmi dnech. Obě období zahrnují dnešek v pásmu Europe/Prague. U starších dokončených úkolů bez data dokončení je použita poslední úprava, stejně jako na Přehledu. Ikona kopírování připraví stručný text v systémové schránce. Nic se samo neodesílá.

Společná pravidla v `src/pages/projects/projectBrief.js` vyhodnocují termíny, nedokončené předpoklady, čekání bez změny alespoň sedm dní, dvě a více odložení mezi posledními 50 událostmi osobního Plánu, 14 dní bez změny úkolů, čekání na všech otevřených úkolech nebo chybějící další krok. U projektových problémů se zobrazí jeden reprezentativní úkol. Více problémů jednoho úkolu nezvýší jeho počet. Souhrn používá lokální výpočty a existující čtení historie a návazností, bez volání jazykového modelu, migrace a nových zápisů.

### 3.42 · Muse API (více workspace, uživatelský token)

Nová Edge funkce `supabase/functions/muse-api` umožňuje externím asistentům (např. Muse) pracovat s více vybranými workspace přes osobní token `znt_*` uložený jako SHA-256 hash. Stávající `inbox-webhook` zůstává zpětně kompatibilní se scope `inbox:write` a nesmí číst data.

- **Endpoint:** `POST https://kdzztkclpfgnjjqovkns.supabase.co/functions/v1/muse-api`
- **Autentizace:** hlavička `x-api-key: znt_...` (režim `verify_jwt = false` v `supabase/config.toml`, stejně jako `inbox-webhook`, autorizace probíhá proti `public.user_api_tokens`, `public.user_api_token_workspaces` a aktuálnímu `workspace_members` při každém požadavku).
- **Oprávnění (scopes):**
  - `workspace:read` — čtení workspace, přehledu, projektů, úkolů a rychlého seznamu
  - `workspace:write` — zakládání a úprava projektů, úkolů a rychlého seznamu (vyžaduje roli `owner|admin|member` v cílovém workspace; `viewer` smí jen číst)
  - `notes:read` — pouze čtení a hledání poznámek (`search_notes` vrací zkrácený `snippet`, plný `content` vrací jen `get_note`)
  - `inbox:write` — rezervováno výhradně pro starší `inbox-webhook`
- **Povolené hodnoty stavů a priorit (podle `src/constants.js`):**
  - Úkoly (`status`): `todo`, `doing`, `waiting`, `done`
  - Priority (`priority`): `low`, `medium`, `high` (nebo `null`)
  - Projekty (`status`): `idea`, `active`, `done`, `archived`
  - Datumy (`due_date`, `due_from`, `due_to`): `YYYY-MM-DD`, připomínky (`remind_at`): ISO timestamp
- **Akce (JSON pole `action`):**
  - `list_workspaces`, `overview` (denní hranice v `Europe/Prague`, pole: `summary`, `projects`, `overdue_tasks`, `today_tasks`, `waiting_tasks`, `starred_tasks`, `next_steps`, plus příznaky `truncated`, `truncated_projects`, `truncated_tasks` při dosažení stropu 100 projektů / 500 otevřených úkolů)
  - `list_projects`, `create_project`, `update_project`
  - `list_tasks`, `get_task`, `search`, `create_task` (podporuje atomickou rezervaci `idempotency_key` s `409` při souběžném rozpracovaném požadavku, `subtasks`, `tag_ids` z téhož workspace včetně `owner`, a `waiting_context` jako objekt `{ people: string[], reason: string, summary: string }`), `update_task` (přesun jen v rámci téhož workspace; nové tagy se vkládají před odebráním starých), `complete_task` (nastaví `completed_at`), `reopen_task` (`completed_at = null`)
  - `list_quick`, `create_quick`, `update_quick`
  - `search_notes`, `get_note` (vyžaduje `notes:read`)
- **Chybové kódy:** `400` (nevalidní vstup / neznámá akce / tag z jiného workspace), `401` (chybějící, neplatný, zrušený nebo expirovaný token), `403` (chybějící scope, nevhodný typ tokenu nebo role `viewer`), `404` (nenalezeno v povoleném workspace), `409` (souběžný požadavek se stejným `idempotency_key`), `413` (moc velké tělo), `429` (rate limit 300 požadavků / hodinu / uživatel), `500` (chyba serveru).
- **Stránkování a výchozí řazení:** výchozí `limit = 50`, strop `limit = 100`, `offset >= 0`. Úkoly se řadí `due_date ASC NULLS LAST, position ASC, created_at DESC`, projekty `position ASC, created_at DESC`, rychlý seznam `done ASC, due_date ASC NULLS LAST, created_at DESC`, poznámky `updated_at DESC`.
- **Mimo rozsah:** žádné mazání čehokoli, žádný přesun úkolů mezi workspace, žádné přílohy, správa tagů ani zápis poznámek.

#### Příklad požadavku a odpovědi

```bash
curl -X POST https://kdzztkclpfgnjjqovkns.supabase.co/functions/v1/muse-api \
  -H "Content-Type: application/json" \
  -H "x-api-key: znt_..." \
  -d '{"action":"overview"}'
```

#### Postup nasazení (po schválení)

**Pořadí je kritické:**
1. **Nejdřív migrace** `supabase/migrations/20270101190000_muse_api_tokens.sql` (rollback je v `supabase/rollbacks/20270101190000_muse_api_tokens.rollback.sql`). Nový `inbox-webhook` čte sloupce `token_type`, `scopes` a `expires_at`, takže funkce se nesmí nasadit před migrací.
2. **Potom Edge funkce** včetně `inbox-webhook` (sdílí `_shared/apiToken.ts`):
   ```bash
   supabase functions deploy muse-api inbox-webhook --project-ref kdzztkclpfgnjjqovkns
   ```
3. **Teprve potom merge frontendu** do `main` (Vercel nasadí nové UI nastavení tokenů).
4. Po nasazení v Zenteru otevřít **Nastavení → Pracovní prostor → Integrace → API tokeny pro asistenty (Muse)**, vybrat workspace a oprávnění, vytvořit token a jednorázově ho zkopírovat.
5. Ověřit první `overview`, `create_task` s tagy a `waiting_context`, i stávající `inbox-webhook`.
