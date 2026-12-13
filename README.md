# Zentero (Michal Tasks)

Osobní a týmový správce úkolů, projektů a poznámek postavený na **React 19 + Vite 7 + PWA + Supabase** (PostgreSQL s RLS, Auth, Realtime, Storage a Deno Edge Functions).

> Poznámka k dalším dokumentům: Komplexní audit technického stavu a nesrovnalostí ve starší dokumentaci najdeš v [`AUDIT_REPORT.md`](./AUDIT_REPORT.md), prioritizovaný plán oprav a rozšíření v [`ROADMAP.md`](./ROADMAP.md).

---

## 1. Architektura a datový model

- **Frontend (`src/`):** SPA bez `react-router-dom` (hash/stavová navigace v [`src/App.jsx`](./src/App.jsx)), globální stav a optimistické mutace v [`src/context/AppContext.jsx`](./src/context/AppContext.jsx) + [`src/context/mutations/`](./src/context/mutations/), datová vrstva v [`src/services/`](./src/services/), vlastní CSS design tokeny v [`src/styles/`](./src/styles/) a PWA Service Worker v [`src/sw.js`](./src/sw.js) (kompilovaný pluginem `zenteroPwa` ve [`vite.config.js`](./vite.config.js)).
- **Backend (`supabase/`):**
  - **PostgreSQL + RLS:** Izolace nájemců po `workspace_id`, RBAC role `owner` / `admin` / `member` / `viewer` a globální `app_admins`.
  - **Storage:** Privátní bucket `attachments` pro přílohy úkolů.
  - **Edge Functions (`supabase/functions/`):**
    - *AI asistence:* `ai-task-assist`, `ai-project-planner`, `ai-daily-plan`, `gemini-project-chat`, `gemini-task-optimize` (primárně Google Gemini REST API, záloha Anthropic Claude — viz upozornění na modely v `AUDIT_REPORT.md`).
    - *Administrace a telemetrie:* `admin-users`, `client-error-log`.
    - *Plánované notifikace (cron):* `daily-reminders`, `task-reminders` (Resend e-maily), `push-notify` (Web Push VAPID).

### Přehled databázového modelu
- **Pracovní prostory a uživatelé:** `workspaces`, `workspace_members`, `workspace_invites` (hashované tokeny přes `token_hash`), `user_profiles`, `app_admins`.
- **Produktivita:** `tasks` (vč. `subtasks` JSONB, `phases`, `recurrence`, `remind_at`, `assignee_user_id`), `projects`, `notes` (blokový obsah, `archived`, `tags`), `tags`, `task_tags`, `attachments`, `quick_todos`, `project_chats`.
- **Provoz a notifikace:** `push_subscriptions`, `notification_preferences`, `app_error_logs`, `ai_rate_limits`.

---

## 2. Aktuálně implementované funkce

- **Dashboard:** Ranní přehled dne, prioritní úkoly, počasí (OpenWeatherMap), české svátky/jmeniny, východ/západ slunce a AI denní plán (`AIDailyPlan`).
- **Úkoly & Kanban:** Seznam, Kanban board s drag-and-drop (`@dnd-kit`), podúkoly, fáze, priority, tagy, přílohy, přiřazení člena, opakování (`daily`, `weekly`, `biweekly`, `monthly`), časové připomínky (`remind_at`) a klávesové zkratky (`useTaskKeyboard`).
- **Rychlý seznam (`QuickTodosPage`):** Odlehčený seznam rychlých položek s archivačními gesty na mobilu.
- **Projekty:** Evidence projektů, detail projektu, AI generátor projektového plánu (`ai-project-planner`) a AI chat nad kontextem projektu (`ProjectChatPanel`).
- **Poznámky & Časová osa & Tagy:** Blokový editor poznámek se sanitizací (`DOMPurify`), časová osa termínů (`TimelinePage`) a správa barevných štítků (`TagsPage`).
- **Globální ovládání & PWA:** Command Palette (`Cmd/Ctrl+K`), Onboarding Wizard, Týdenní úklid (`WeeklyCleanup`), mobilní navigace + swipe gesta, offline banner a PWA update prompt.
- **Spolupráce & Admin:** Multi-workspace přepínání, pozvánky, RBAC (`owner`/`admin`/`member`/`viewer`), e-mailové souhrny/připomínky (Resend), Web Push notifikace, admin konzole (`AdminPage`, `AdminUsersPage`), logování klientských chyb a AI testovací konzole.

---

## 3. Proměnné prostředí a externí služby

### Frontend (`.env.local` v kořenu projektu)
| Proměnná | Povinná | Účel |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Ano | URL adresa Supabase projektu |
| `VITE_SUPABASE_ANON_KEY` | Ano | Veřejný `anon` klíč Supabase projektu |
| `VITE_OWM_API_KEY` | Ne | Klíč OpenWeatherMap pro widget počasí |
| `VITE_VAPID_PUBLIC_KEY` | Ne | Veřejný VAPID klíč pro Web Push registraci |
| `VITE_SYSTEM_ADMIN_EMAILS` | Ne | Volitelný klientský fallback e-mailů systémových adminů (hlavní zdroj je DB `app_admins`) |
| `VITE_AI_HISTORY_INPUT_PREVIEW` | Ne | Nastavením `"true"` ukládá náhled vstupu do lokální AI historie |
| `VITE_ENABLE_REMOTE_ERROR_LOGGING` | Ne | Nastavením `"true"` zapne vzdálený error log i v dev módu |
| `VITE_APP_VERSION` | Ne | Přepíše výchozí verzi aplikace v logách chyb |

### Backend (Supabase Edge Functions Secrets)
| Secret | Používají funkce | Účel |
| --- | --- | --- |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Všechny Edge funkce | Přístup k Supabase Auth a DB |
| `GOOGLE_GENERATIVE_AI_API_KEY` | 5× AI Edge funkce | Primární volání Google Gemini API |
| `ANTHROPIC_API_KEY` | 5× AI Edge funkce | Záložní volání Anthropic Claude API *(vyžaduje aktualizaci modelů)* |
| `RESEND_API_KEY` | `daily-reminders`, `task-reminders` | Odesílání e-mailů přes Resend (`tasks.zichmichal.cz`) |
| `CRON_SECRET` | `daily-reminders`, `task-reminders`, `push-notify` | Tajná hlavička `x-cron-secret` pro plánované spouštění |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | `push-notify` | Podepisování Web Push notifikací |
| `APP_URL`, `EMAIL_LOGO_URL` | `daily-reminders`, `task-reminders` | Odkazy a logo v HTML e-mailech |

---

## 4. Krok-za-krokem zprovoznění po delší pauze

### A. Lokální kontrola a frontend
1. **Zkontroluj stav Gitu:** Spusť `git status` a ověř rozpracované změny (případně porovnej se záložní kopií uvedenou v `00 - STAV PROJEKTU.md`).
2. **Nainstaluj závislosti:**
   ```bash
   npm ci
   ```
3. **Ověř `.env.local`:** Ujisti se, že v kořenu existuje `.env.local` s platnými `VITE_SUPABASE_URL` a `VITE_SUPABASE_ANON_KEY` (a volitelně `VITE_OWM_API_KEY`, `VITE_VAPID_PUBLIC_KEY`).
4. **Spusť lokální ověření a vývojový server:**
   ```bash
   npm run lint
   npm test
   npm run dev
   ```
5. **Ověř produkční build a PWA manifest:**
   ```bash
   npm run build
   npm run preview
   ```

### B. Ověření backendu (Supabase a externí služby)
1. **Stav Supabase projektu:** V Supabase Dashboardu zkontroluj, zda projekt není pozastavený (Free tier se po neaktivitě uspává) a zda běží Auth, Database i Storage.
2. **Privátní Storage bucket:** Ověř v Supabase Storage, že bucket `attachments` existuje a je nastaven jako **Private** (nikoli Public).
3. **Databáze a migrace:** Ověř v SQL Editoru / přes Supabase CLI (`supabase migration list`), že jsou aplikovány všechny migrace z `supabase/migrations/` a doplňkové SQL skripty z `supabase/*.sql`, a následně projdi kontrolní scénáře v [`supabase/tests/RLS_CHECKLIST.md`](./supabase/tests/RLS_CHECKLIST.md).
4. **Secrets a Edge Functions:** V Supabase (`Project Settings → Edge Functions → Secrets`) ověř platnost klíčů `GOOGLE_GENERATIVE_AI_API_KEY`, `ANTHROPIC_API_KEY`, `RESEND_API_KEY`, `CRON_SECRET`, `VAPID_*` a zkontroluj, že je nasazeno všech 10 funkcí ze složky `supabase/functions/`.
5. **E-maily a Cron:** V administraci Resend ověř doménu `tasks.zichmichal.cz` a v plánovači (`pg_cron` / externí cron) zkontroluj, že volání `daily-reminders`, `task-reminders` a `push-notify` posílají hlavičku `x-cron-secret` shodnou se secretem `CRON_SECRET`.
6. **Smoke test v aplikaci:** Přihlas se v lokální instanci (`npm run dev`), vytvoř zkušební úkol, ověř načtení workspace, nahraj/smaž přílohu a v Admin sekci (`AI konzole` a `Diagnostika`) otestuj latenci DB a volání AI Edge funkcí.
