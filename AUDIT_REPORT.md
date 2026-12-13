# Hloubkový audit projektu Zentero / Michal Tasks

**Datum auditu:** 2026-12-13  
**Auditovaná větev / commit:** `main` (`1ad45f0`, datum posledního commitu `2026-07-01`) + necommitnuté lokální změny  
**Režim auditu:** Pouze čtení (žádné zásahy do aplikačního kódu ani databáze)

> [!IMPORTANT]
> Položky označené **`[VYŽADUJE RUČNÍ OVĚŘENÍ]`** nelze ověřit z lokálního repozitáře (stav živého Supabase projektu, platnost API klíčů, nastavení cronů či GitHub Pages / produkční domény) a vyžadují kontrolu v administraci příslušných služeb.

---

## 1. Inventura a architektura

### 1.1 Skutečný technologický stack
- **Frontend:** JavaScript (JSX, **ne** TypeScript), `react` `^19.2.0`, `react-dom` `^19.2.0`, `vite` `^7.3.1` (`@vitejs/plugin-react` `^5.1.1`).
- **Styling:** Vlastní CSS design tokeny a styly (`src/styles/tokens.css`, `src/styles/ui.css`, `src/styles/atlas-shell.css`, `src/index.css`) + rozsáhlé inline styly v komponentách (**ne** Tailwind CSS, jak chybně uvádí část starší dokumentace).
- **Drag & Drop:** `@dnd-kit/core` `^6.3.1`, `@dnd-kit/sortable` `^10.0.0`, `@dnd-kit/utilities` `^3.2.2`.
- **Sanitizace HTML:** `dompurify` `^3.4.11` (vynuceno také v `package.json` `overrides`).
- **PWA / Service Worker:** Vlastní Vite plugin `zenteroPwa()` ve [`vite.config.js`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/vite.config.js#L70-L130), který po hlavním buildu zkompiluje `src/sw.js` jako IIFE a injektuje precache manifest (`self.__WB_MANIFEST`) s podporou `workbox-build` `^7.4.1`.
- **Testování a linting:** `vitest` `^4.1.8`, `jsdom` `^29.1.1`, `@vitest/coverage-v8` `^4.1.8`, `eslint` `^9.39.1`. Testy jsou soustředěny v `src/services/*.test.js` a `src/utils/*.test.js`.
- **Backend / BaaS:** Supabase (`@supabase/supabase-js` `^2.98.0`) — PostgreSQL s Row Level Security (RLS), Auth, Realtime, Storage (privátní bucket `attachments`), 10 Deno Edge funkcí v `supabase/functions/`.
- **Externí služby:** Google Gemini REST API (`generativelanguage.googleapis.com`), Anthropic Messages API (`api.anthropic.com`), Resend (`api.resend.com`), Web Push (VAPID v `push-notify`), OpenWeatherMap (`src/data/weather.js`).

### 1.2 Struktura složek, vstupní body a tok dat
- **Vstupní body:** [`index.html`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/index.html) → [`src/main.jsx`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/src/main.jsx) (v `PROD` registruje Service Worker) → [`src/App.jsx`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/src/App.jsx) (845 řádků; SPA bez `react-router-dom`, navigace přes hash/interní stav a lazy-loadované stránky).
- **Stránky (`src/pages/`):** `DashboardPage.jsx`, `TasksPage.jsx`, `QuickTodosPage.jsx`, `ProjectsPage.jsx` (+ export `ProjectDetailPage`), `NotesPage.jsx`, `TimelinePage.jsx`, `TagsPage.jsx`, `WorkspaceSettingsPage.jsx`, `AdminPage.jsx`, `AdminUsersPage.jsx`.
- **Globální stav (`src/context/`):** Monolitický [`src/context/AppContext.jsx`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/src/context/AppContext.jsx) (1 611 řádků) + rozpracovaná extrakce mutací do [`src/context/mutations/useQuickTodoMutations.js`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/src/context/mutations/useQuickTodoMutations.js) a [`src/context/mutations/useTagMutations.js`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/src/context/mutations/useTagMutations.js).
- **Servisní vrstva (`src/services/`):** `taskService.js`, `projectService.js`, `noteService.js`, `quickTodoService.js`, `tagService.js`, `workspaceService.js`, `permissionService.js`, `attachmentService.js`, `aiService.js`, `aiHistoryService.js`, `aiProjectSaveReportService.js`, `projectChatService.js`, `errorLogsService.js`, `notificationPreferencesService.js`.
- **Tok dat:**
  1. UI komponenty volají akce z `AppContext` (optimistické aktualizace přes `src/utils/optimistic.js`, lokální cache a UI preference v `localStorage` — celkem 66 výskytů `localStorage` v `src/`).
  2. `AppContext` deleguje databázové operace na `src/services/*` a klienta [`src/supabase.js`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/src/supabase.js).
  3. `src/supabase.js` obaluje `supabase.functions.invoke` — u funkcí se jménem začínajícím na `ai-` automaticky zapisuje historii volání (`aiHistoryService`) a u `ai-project-planner` spouští report ukládání (`aiProjectSaveReportService`).
  4. Backendové zápisy a čtení probíhají přímo přes PostgREST / Realtime / Storage pod JWT uživatele (chráněno RLS) nebo přes Supabase Edge funkce.

### 1.3 Build, lokální spuštění a deploy pipeline
- **NPM skripty (`package.json`):**
  - `npm run dev` — spustí Vite dev server.
  - `npm run build` — `vite build --configLoader runner` (generuje `dist/` vč. `dist/sw.js` s precache manifestem).
  - `npm test` — `vitest run --configLoader runner` (unit testy v `src/services/*.test.js` a `src/utils/*.test.js`).
  - `npm run lint` — `eslint src`.
- **CI (`.github/workflows/ci.yml`):** Dva joby na `main`, `fix/**`, `feature/**`, `codex/**` a PR na `main`:
  1. `lint-test-build` (Node 22): `npm ci`, `npm run lint`, `npm run test`, `npm run build`.
  2. `deno-check` (Deno `v2.x`): `deno cache` a `deno check` pro všechny `supabase/functions/*/index.ts`.
- **Deploy pipeline a verzování `dist/`:**
  - Složka `dist/` (30 souborů) je stále verzovaná přímo v Gitu (`git ls-files dist`). Každý deploy tak vyžaduje ruční `npm run build` + commit + push (náchylné na servírování zastaralého buildu).
  - Automatizovaný GitHub Pages deploy je v repozitáři jen jako neaktivovaný příklad [`docs/deploy-pages.yml.example`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/docs/deploy-pages.yml.example).
  - **`[VYŽADUJE RUČNÍ OVĚŘENÍ]`** Jakým způsobem je aktuálně připojen produkční hosting pro `tasks.zichmichal.cz` (GitHub Pages vs. jiný server servírující `dist/`) a zda má nasazená verze aktuální kód.
- **Rozštěpený stav pracovních kopií a necommitnuté změny:**
  - Lokální pracovní strom má necommitnuté úpravy RBAC v [`src/context/AppContext.jsx`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/src/context/AppContext.jsx), [`src/pages/QuickTodosPage.jsx`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/src/pages/QuickTodosPage.jsx) a [`src/pages/WorkspaceSettingsPage.jsx`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/src/pages/WorkspaceSettingsPage.jsx) (zpřísňují `canEditContent`, opravují `canChangeMemberRole` / `canRemoveMember` / omezení pozvánek pro roli `admin` vs `owner`), dále rozpracované změny v `Webova stranka/*.html` a `auth-redesign-preview.html`.
  - Současně [`00 - STAV PROJEKTU.md`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/00%20-%20STAV%20PROJEKTU.md) odkazuje na další pracovní kopii v `/Users/michalzich/Documents/Projekty/Zentero` a otevřené PR #5 na GitHubu **`[VYŽADUJE RUČNÍ OVĚŘENÍ]`**.

---

## 2. Backend, databáze a externí integrace (kritická oblast)

### 2.1 Přehled Edge funkcí, autentizace a oprávnění
V `supabase/functions/` je 10 Edge funkcí a 2 sdílené moduly (`_shared/email.ts`, `_shared/validate.ts`):

| Funkce | Typ / Trigger | Autorizace | Klíčová zjištění |
| --- | --- | --- | --- |
| `ai-task-assist` | User-facing | Bearer JWT + `auth.getUser()` | In-memory rate limit (30/h), Gemini + Claude fallback, posílá neplatné `model` v body Gemini requestu (`index.ts:259`), klíč v URL `?key=`. |
| `ai-project-planner` | User-facing | Bearer JWT + `auth.getUser()` | In-memory rate limit (15/h), Zod validace výstupu, Gemini Pro + Claude fallback, klíč v URL `?key=`. |
| `ai-daily-plan` | User-facing | Bearer JWT + `auth.getUser()` | In-memory rate limit (10/h), čte aktivní úkoly z DB pod uživatelským kontextem, Gemini Pro + Claude fallback. |
| `gemini-project-chat` | User-facing | Bearer JWT + `auth.getUser()` | In-memory rate limit (30/h), konverzační historie projektu, Gemini Flash + Claude fallback. |
| `gemini-task-optimize` | User-facing | Bearer JWT + `auth.getUser()` | In-memory rate limit (20/h), Zod validace výstupu, Gemini Flash + Claude fallback. |
| `client-error-log` | User-facing | Bearer JWT + `auth.getUser()` | Loguje klientské chyby do `app_error_logs` s `user_id = user.id`; používá `_shared/validate.ts`. |
| `admin-users` | Admin API | Bearer JWT + kontrola tabulky `app_admins` (service role) | Listuje až 1000 uživatelů, akce `disable`/`enable`/`delete`/`add_to_workspace`. Viz škálovací chyba níže. |
| `daily-reminders` | Cron (`verify_jwt = false`) | Hlavička `x-cron-secret` == `CRON_SECRET` | Service role; čte nedokončené úkoly s `due_date <= zítra`, posílá HTML e-mail přes Resend. |
| `task-reminders` | Cron (`verify_jwt = false`) | Hlavička `x-cron-secret` == `CRON_SECRET` | Service role; čte úkoly s `remind_at` v poslední hodině, posílá e-mail přes Resend a **maže `remind_at = null`**. |
| `push-notify` | Cron (`verify_jwt = false`) | Hlavička `x-cron-secret` == `CRON_SECRET` | Service role; vlastní Web Push AES-128-GCM + VAPID JWT implementace, maže expirované `404`/`410` subskripce. |

**Kritické nálezy v Edge funkcích:**
1. **Race condition mezi `task-reminders` a `push-notify`:** [`supabase/functions/task-reminders/index.ts`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/supabase/functions/task-reminders/index.ts#L244-L247) po odeslání e-mailu nastaví `remind_at = null`. Funkce [`supabase/functions/push-notify/index.ts`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/supabase/functions/push-notify/index.ts#L157-L166) přitom hledá úkoly s `remind_at` v okně `±5 min`. Pokud `task-reminders` proběhne dříve, push notifikace se nikdy neodešle.
2. **UTC časová zóna v připomínkových e-mailech:** V `daily-reminders/index.ts:38,153` i `task-reminders/index.ts:36,46,84` je `toLocaleString("cs-CZ", ...)` a výpočet `todayStr` bez `timeZone: "Europe/Prague"` — v Deno runtime (UTC) jsou časy připomínek posunuté o 1–2 hodiny oproti českému času.
3. **Škálovací a validační chyba v `admin-users/index.ts`:** Na řádku 48 stahuje všechny řádky z `tasks` (`select("created_by").in("created_by", userIds)`) do paměti (narazí na defaultní limit 1000 řádků PostgRESTu a je zbytečně drahé), a v akci `add_to_workspace` (řádek 111) nijak nevaliduje hodnotu `role`.
4. **Starý název aplikace v push notifikaci:** `push-notify/index.ts:203` stále posílá titulek `"📋 Michal Tasks"` místo `"Zentero"`.
5. **Zastaralé Deno importy:** 6 z 10 Edge funkcí používá `https://deno.land/std@0.168.0/http/server.ts` (z roku 2022) místo nativního `Deno.serve()` a nepinnuté major tagy `https://esm.sh/@supabase/supabase-js@2` / `zod@3`.

### 2.2 AI integrace — stav modelů, SDK a ošetření chyb
- **SDK:** Žádné AI SDK není použito — všech 5 AI Edge funkcí volá přímo REST API přes `fetch()`.
- **Použité modely a jejich stav (k 12/2026):**
  - *Flash funkce (`ai-task-assist`, `gemini-project-chat`, `gemini-task-optimize`):* zkouší sekvenci `["gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-flash"]` a fallback `claude-3-5-haiku-20241022`.
  - *Pro funkce (`ai-project-planner`, `ai-daily-plan`):* zkouší sekvenci `["gemini-2.5-pro", "gemini-2.0-pro", "gemini-1.5-pro"]` a fallback `claude-3-5-sonnet-20241022`.
  - **Problém 1 — mrtvý Anthropic fallback:** Modely `claude-3-5-sonnet-20241022` (ukončen 10/2025) a `claude-3-5-haiku-20241022` (ukončen 02/2026) jsou ukončené. Pokud selže Gemini API nebo vyčerpá kvótu, záložní volání na Claude vrátí HTTP 404/400 chybu.
  - **Problém 2 — zastaralá fallback pole Gemini:** `gemini-1.5-*` i `gemini-2.0-*` modely jsou ukončené nebo na odchodu (navíc `gemini-2.0-pro` nebyl stabilní GA model na `v1beta`), takže reálně nese provoz jen první model `gemini-2.5-flash` / `gemini-2.5-pro`.
  - **Problém 3 — nefunkční DB rate limiting:** Migrace [`20260611090019_add_ai_rate_limits.sql`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/supabase/migrations/20260611090019_add_ai_rate_limits.sql) sice založila tabulku `public.ai_rate_limits`, ale žádná AI Edge funkce do ní nezapisuje — všechny používají lokální in-memory `Map`, která se při každém cold startu smaže.
  - **Problém 4 — chyba v payloadu `ai-task-assist`:** Řádek 259 v `ai-task-assist/index.ts` vkládá `model: modelName` přímo do JSON těla pro Gemini `generateContent`, kde toto pole nepatří.
  - **Problém 5 — duplicitní logika:** Všech 5 funkcí kopíruje cca 100 řádků identické logiky fallback smyčky místo sdíleného helperu v `_shared/`.
  - **Pozitivum:** Všechny 5 funkcí používají `_shared/validate.ts` (`readJsonLimited` 32 KB limit + `clampText`), ověřují JWT přes `auth.getUser()`, a `gemini-task-optimize` + `ai-project-planner` validují výstup pomocí `zod`.

### 2.3 Databázové schéma, migrace a RLS
- **Tabulky používané kódem (`src/` + `supabase/`):**
  - Jádrové (chybí v `supabase/migrations/`): `workspaces`, `workspace_members`, `workspace_invites`, `user_profiles`, `tasks`, `projects`, `notes`, `tags`, `task_tags`, `attachments`.
  - Rozšiřující v kořenu `supabase/*.sql` (mimo `migrations/`): `quick_todos` (`add_quick_todos.sql`, `add_quick_todos_extras.sql`), `project_chats` (`add_project_chats.sql`), `push_subscriptions` (`add_push_subscriptions.sql`), `notification_preferences` (`add_notification_preferences.sql`), sloupce `tasks.subtasks`, `tasks.remind_at`, `projects.position`, `notes.*`, `user_profiles.last_seen_at`, `user_profiles.onboarded_at`.
  - Verzované migrace v `supabase/migrations/` (12 souborů): `app_admins`, `invite_token_hash`, `anon`/`authenticated` grant hardening, `ai_rate_limits`, `app_error_logs`, `harden_role_escalation`, `viewer_read_only_content`.
- **Kritické nesrovnalosti a rizika DB:**
  1. **Chybějící baseline migrace:** V `supabase/migrations/` neexistuje úvodní `CREATE TABLE` pro 10 jádrových tabulek ani pro 4 tabulky z volných `supabase/*.sql` souborů. Obnova čisté databáze (`supabase db reset`) z repozitáře není možná. Navíc je v repozitáři prázdná/dočasná vnořená složka `supabase/supabase/.temp/`.
  2. **Neověřené RLS v produkci:** Soubor [`supabase/tests/RLS_CHECKLIST.md`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/supabase/tests/RLS_CHECKLIST.md) má všechny kontrolní body nezaškrtnuté (`[ ]`). **`[VYŽADUJE RUČNÍ OVĚŘENÍ]`**
  3. **Chybějící `INSERT`/`DELETE` politiky pro `workspaces` v `rls_policies.sql`:** [`supabase/rls_policies.sql`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/supabase/rls_policies.sql#L70-L80) definuje na `workspaces` pouze `SELECT` a `UPDATE` (není jasné, zda zakládání workspace probíhá přes RPC nebo další politiku na živé DB). **`[VYŽADUJE RUČNÍ OVĚŘENÍ]`**
  4. **Riziko regrese `search_path` při ručním spuštění `rls_policies.sql`:** `supabase/rls_policies.sql` definuje `SECURITY DEFINER` funkce bez `SET search_path = public`, čímž by při opětovném spuštění přepsal opravu z migrace `20260610090423`.
  5. **Nedokončená migrace `workspace_invites.token`:** Migrace `20260610120000_invite_token_hash.sql` nechala sloupec `token` (plaintext) pro zpětnou kompatibilitu a `AppContext.jsx` stále drží fallback na vkládání plaintext tokenu.

### 2.4 Inventura proměnných prostředí a externích API
*(Hodnoty tajných klíčů nejsou uváděny; přítomnost v `.env.local` ověřena jen pro frontendové klíče.)*

**Frontend (`.env.local` / Vite build):**
| Proměnná | Použití v kódu | Povinná | Stav v lokálním `.env.local` |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | `src/supabase.js` | Ano | Přítomna **`[VYŽADUJE RUČNÍ OVĚŘENÍ platnosti URL]`** |
| `VITE_SUPABASE_ANON_KEY` | `src/supabase.js` | Ano | Přítomna **`[VYŽADUJE RUČNÍ OVĚŘENÍ]`** |
| `VITE_OWM_API_KEY` | `src/data/weather.js` (OpenWeatherMap) | Ne | Přítomna **`[VYŽADUJE RUČNÍ OVĚŘENÍ]`** |
| `VITE_VAPID_PUBLIC_KEY` | `src/hooks/usePushNotifications.js` | Ne | Přítomna **`[VYŽADUJE RUČNÍ OVĚŘENÍ shody s backendem]`** |
| `VITE_SYSTEM_ADMIN_EMAILS` | `src/context/AppContext.jsx:234` (UI fallback) | Ne | Chybí (používá se DB `app_admins`) |
| `VITE_AI_HISTORY_INPUT_PREVIEW` | `src/services/aiHistoryService.js:3` | Ne | Chybí (výchozí `false`) |
| `VITE_ENABLE_REMOTE_ERROR_LOGGING` | `src/services/errorLogsService.js:5` | Ne | Chybí (v `PROD` vždy zapnuto) |
| `VITE_APP_VERSION` | `src/services/errorLogsService.js:33` | Ne | Chybí (fallback na `APP_VERSION`) |

**Backend (Supabase Edge Functions Secrets):**
- Supabase infra (automaticky v Supabase): `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- AI: `GOOGLE_GENERATIVE_AI_API_KEY`, `ANTHROPIC_API_KEY` **`[VYŽADUJE RUČNÍ OVĚŘENÍ]`**.
- E-maily (Resend): `RESEND_API_KEY`, volitelně `APP_URL` (výchozí `https://tasks.zichmichal.cz`), `EMAIL_LOGO_URL` **`[VYŽADUJE RUČNÍ OVĚŘENÍ]`**.
- Web Push: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, volitelně `VAPID_SUBJECT` **`[VYŽADUJE RUČNÍ OVĚŘENÍ]`**.
- Cron zabezpečení: `CRON_SECRET` **`[VYŽADUJE RUČNÍ OVĚŘENÍ]`**.

---

## 3. Závislosti a bezpečnost

### 3.1 Výsledky `npm audit` a stav balíčků
Při auditu lokálního `package-lock.json` hlásí `npm audit`:
- **Produkční závislosti (`npm audit --omit=dev`): 2 High zranitelnosti:**
  1. `dompurify <=3.4.18` (nainstalováno `^3.4.11` i v `overrides`) — 8 XSS/sanitačních bypass advisories (`GHSA-55q2-fjhq-7xh7` aj.). Oprava dostupná přes `npm audit fix`.
  2. `ws 8.0.0–8.22.2` (tranzitivní závislost `@supabase/supabase-js`) — High DoS (`GHSA-37g9-w4hg-h9qr`). Oprava dostupná přes `npm audit fix`.
- **Celkem včetně `devDependencies`: 23 zranitelností** (1 critical, 12 high, 9 moderate, 1 low):
  - Critical: `cross-spawn 7.0.0–7.1.0` (Windows command injection, dev tooling).
  - High (mimo prod): `vite <=7.3.6`, `undici <=7.30.0` (připíchnuto v `overrides` na `^7.28.0`), `zod <4.6.6`, `brace-expansion`, `browserslist`, `fast-uri`, `js-yaml` (připíchnuto na `^4.3.0`), `nanoid`, `postcss`, `source-map-js`.
  - Moderate: `vitest <=4.1.10` / `@vitest/mocker`, `glob <=14.0.5` + `minimatch` (přes `workbox-build >=7.4.0` — `npm audit fix --force` by degradoval `workbox-build` na `7.3.0`), `terser`, `@humanfs/node`, `baseline-browser-mapping`.
- **Poznámka k `overrides` v `package.json`:** `package.json` zafixoval konkrétní minimální verze (`dompurify: ^3.4.11`, `undici: ^7.28.0`, `js-yaml: ^4.3.0`, `esbuild: ^0.28.1`), které už mezitím dostaly novější bezpečnostní záplaty.

### 3.2 Bezpečnostní slabiny v kódu
1. **Otevřené CORS v Edge funkcích:** Všechny user-facing Edge funkce mají `"Access-Control-Allow-Origin": "*"` místo whitelistu povolených originů (`https://tasks.zichmichal.cz` + `http://localhost:*`).
2. **Gemini API klíč v URL query parametru:** Všech 5 AI Edge funkcí posílá `GOOGLE_GENERATIVE_AI_API_KEY` jako `?key=${apiKey}` v URL místo HTTP hlavičky `x-goog-api-key` (riziko zalogování klíče v infrastrukturních logách).
3. **`VITE_SYSTEM_ADMIN_EMAILS` na klientovi:** `src/context/AppContext.jsx:234` čte e-maily systémových adminů z Vite proměnné. Pokud se použije v buildu, e-maily se dostanou do veřejného JS bundlu (skutečná autorizace musí zůstat výhradně v `app_admins` / `is_system_admin()`).
4. **Necommitnuté a nenasazené RBAC opravy:** Lokální necommitnuté úpravy v `AppContext.jsx`, `QuickTodosPage.jsx` a `WorkspaceSettingsPage.jsx` opravují stav, kdy `admin` mohl v UI vidět volbu pozvat dalšího `admina` nebo editovat před načtením membership, a kdy `canEditContent` povoloval editaci před zjištěním role. Tyto opravy zatím nejsou na `origin/main` ani v produkčním `dist/`.
5. **Chybějící AI audit pro `gemini-*` funkce:** `src/supabase.js:35` (`shouldTrackFunction`) zachycuje pouze funkce začínající na `ai-`, takže volání `gemini-project-chat` a `gemini-task-optimize` se neevidují v lokální historii ani v metrikách.
6. **Pozitivní kontrola XSS:** Všechna místa používající `dangerouslySetInnerHTML` pro Markdown (`ProjectChatPanel`, `AIDailyPlan`, `AITaskAssist`, `NotesPage`, `NoteBlockEditor`) procházejí přes `DOMPurify.sanitize` a notifikační popup v `aiProjectSaveReportService.js` používá `escapeHtml()` — nutné je ale aktualizovat `dompurify` nad `3.4.18`.

---

## 4. Kvalita kódu, technický dluh a UX

### 4.1 Mrtvý kód, duplicity a technický dluh
- **Monolitické soubory:** 9 souborů v `src/` má přes 1 000 řádků (celkem 19 996 řádků napříč stránkami, komponentami a kontextem):
  - `src/pages/NotesPage.jsx` (1 910), `src/pages/ProjectsPage.jsx` (1 828), `src/components/QuickAdd.jsx` (1 662), `src/context/AppContext.jsx` (1 611), `src/pages/DashboardPage.jsx` (1 268), `src/pages/TimelinePage.jsx` (1 251), `src/pages/TasksPage.jsx` (1 177), `src/components/AuthGate.jsx` (1 145), `src/components/TaskDrawer.jsx` (1 074).
- **Nedokončený refaktoring `AppContext.jsx`:** V `src/context/mutations/` jsou zatím vyčleněny pouze `useQuickTodoMutations.js` a `useTagMutations.js`; logika pro úkoly, projekty, poznámky, realtime a bootstrap stále leží v 1 611řádkovém souboru.
- **N+1 HTTP zápisy při přeřazování úkolů:** [`src/services/taskService.js:201-207`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/src/services/taskService.js#L201-L207) (`updateTaskPositions`) provádí `Promise.all` s jedním `UPDATE` dotazem na každý jednotlivý úkol místo jednoho batch volání/RPC.
- **Mrtvý kód a balast v repozitáři:**
  - [`src/layout/Sidebar.jsx`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/src/layout/Sidebar.jsx) — default export `Sidebar` nemá žádný import (`App.jsx` používá `AtlasSidebar.jsx`), pouze `MobileNav.jsx` z něj importuje `WorkspaceSwitcher`.
  - [`src/App.css`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/src/App.css) — 0 importů v celém `src/`.
  - Balast z vývoje v kořenu a složkách: `src/assets/react.svg`, `public/vite.svg`, `auth-redesign-preview.html`, `Michal TASKS-handoff.zip`, `email-mockups/`, `redesign_micha_tasks/`, `.superpowers/`, `supabase/supabase/.temp/`.
- **Testování:** Existují unit testy pro služby a utility, ale chybí komponentové a integrační testy UI toků (např. `AppContext`, `TasksPage`, `TaskDrawer`, `AuthGate`) a v prostředí při auditu test runner `vitest` zůstal viset v neukončeném stavu (nutno ověřit příčinu či timeout při dalším běhu).

### 4.2 Mapa uživatelských toků a UX tření
1. **Vytvoření úkolu (`QuickAdd.jsx`, `QuickTodosPage.jsx`):**
   - *Stav:* Aplikace má dva paralelní vstupy — `QuickTodos` (lehký seznam) a `Tasks` (plné úkoly). `QuickAdd` má 1 662 řádků a podporuje `naturalDate.js`.
   - *Tření:* Chybí okamžitý mikro-vstup ("capture bar") dostupný jedním stiskem odkudkoli bez nutnosti otevírat velký formulář a chybí plynulé hromadné překlopení / třídění Inboxu.
2. **Třídění a prioritizace (`TasksPage.jsx`, `DashboardPage.jsx`, `AIDailyPlan.jsx`):**
   - *Stav:* Existuje seznam i Kanban (`@dnd-kit`), základní klávesové zkratky (`useTaskKeyboard.js`) a AI denní plán.
   - *Tření:* Chybí hromadné akce (označit více úkolů → hromadně posunout termín, změnit projekt nebo archivovat) a uložitelné vlastní pohledy/filtry.
3. **Zpracování (`TaskDrawer.jsx`, `AITaskAssist.jsx`, `ProjectChatPanel.jsx`):**
   - *Stav:* Bohatý detail úkolu včetně fází, podúkolů, příloh, poznámek, připomínky a AI asistenta.
   - *Tření:* `TaskDrawer` (1 074 řádků) soustředí příliš mnoho sekcí na jednu plochu, což na menších obrazovkách a mobilech vyžaduje dlouhé scrollování.
4. **Dokončení, opakování a archivace (`AppContext.jsx:964`):**
   - *Stav:* Opakující se úkoly (`daily`, `weekly`, `biweekly`, `monthly`) se generují klientsky v `AppContext` při označení stavu `done`. Smazané položky jdou do měkkého koše (`status = "deleted"`).
   - *Tření:* Chybí flexibilnější pravidla opakování (např. pracovní dny Po–Pá, konkrétní den v měsíci), jedno-klikové "odložit na zítra / příští týden" mimo mobilní `SnoozeSheet` a přehledný časový archiv dokončených úkolů.
5. **Vyhledávání (`CommandPalette.jsx`):**
   - *Stav:* Rychlá paletka (`Cmd+K`) nad lokálně načtenými daty aktivního workspace.
   - *Tření:* Nehledá v poznámkách podle obsahu napříč větším množstvím dat na serveru ani napříč více workspacy.
6. **Responzivita, mobilní použití a offline režim:**
   - *Stav:* Implementována spodní mobilní navigace (`MobileNav.jsx`), swipe karty (`SwipeTaskCard.jsx`), okrajové gesto (`useEdgeSwipe.js`) a `OfflineBanner`.
   - *Tření:* Rozsáhlé inline styly v `NotesPage`, `ProjectsPage` a `TaskDrawer` zhoršují čitelnost na malých displejích; offline režim je pouze **read-only informační banner** (chybí fronta offline mutací, takže úprava úkolu bez signálu selže).

---

## 5. Revize existující dokumentace (výsledky Fáze 2)

| Dokument | Stav vůči kódu | Zjištěné nesrovnalosti |
| --- | --- | --- |
| [`README.md`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/README.md) | **Zastaralé → aktualizováno** | Popisovalo jen „Michal Tasks“ bez Zentero, AI funkcí, PWA, Push/Resend připomínek, RBAC, testů a 8 z 10 env proměnných. Kompletně aktualizováno v Fázi 2. |
| [`TECH-DOCS.md`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/TECH-DOCS.md) | **Chybné údaje** | Uvádí React 18.3 (reálně 19.2), Tailwind CSS (neexistuje), `vercel.json` (neexistuje), `recurrenceService.js` (neexistuje), `VITE_OPENAI_API_KEY` (nepoužívá se — AI běží přes Supabase Edge + Gemini/Anthropic). |
| [`AGENTS.md`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/AGENTS.md) | **Chybné údaje** | Uvádí stack „TypeScript“ a persistenci „LocalStorage“ — ve skutečnosti je kód v JS/JSX a hlavní persistence je Supabase PostgreSQL (`localStorage` je jen cache/preference). |
| [`PROJECT_PASSPORT.md`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/PROJECT_PASSPORT.md) | **Chybné údaje** | Uvádí „React 18, Tailwind CSS“. |
| [`docs/ai-roadmap.md`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/docs/ai-roadmap.md) | **Zastaralé** | Označuje `ai-daily-plan` a `gemini-project-chat` jako budoucí cíle (již existují) a uvádí jiné názvy Claude modelů (`claude-haiku-4-5`, `claude-sonnet-4-6`), než jsou reálně v kódu (`claude-3-5-*`). |
| [`docs/HARDENING.md`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/docs/HARDENING.md) | **Částečně splněno** | `push-notify` (`x-cron-secret`) a `_shared/validate.ts` už jsou v kódu nasazeny; `dist/` v Gitu, `DROP COLUMN token`, RLS scénáře a zbytek splitu `AppContext` stále čekají. |
| [`docs/ADMIN_NOTES.md`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/docs/ADMIN_NOTES.md) | **Částečně splněno** | Funkce `admin-users` už je implementovaná, návrh 3 tak byl z velké části naplněn. |
| [`00 - STAV PROJEKTU.md`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/00%20-%20STAV%20PROJEKTU.md), [`PROJECT_INDEX.md`](file:///Users/michalzich/Desktop/Hero%20projekty/michal-tasks/PROJECT_INDEX.md) | **Generováno katalogem** | Nemodifikovat ručně; odkazují na paralelní složku `/Users/michalzich/Documents/Projekty/Zentero` **`[VYŽADUJE RUČNÍ OVĚŘENÍ]`**. |
