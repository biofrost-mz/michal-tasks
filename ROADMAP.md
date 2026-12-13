# Modernizační a opravný plán (ROADMAP.md)

Tento plán vychází z technického auditu v [`AUDIT_REPORT.md`](./AUDIT_REPORT.md) a průběžně eviduje reálný stav implementace. Hodnocení: **Dopad** (`Nízký` / `Střední` / `Vysoký`) a **Pracnost** (`S` = do 0,5 dne, `M` = 0,5–2 dny, `L` = 2+ dny).

Legenda stavů: `✅ Hotovo` | `⏳ Čeká` | `🎨 Odloženo – vizuální`

---

## P0 – Stabilizace a „oživení“ projektu

| # | Úkol | Stav | Dopad | Pracnost | Konkrétní rozsah |
| --- | --- | --- | --- | --- | --- |
| P0-1 | **Sjednocení kódu a revize RBAC změn** | ✅ Hotovo | Vysoký | S | RBAC opravy a kód sjednoceny v čistém repozitáři (`~/Projects/michal-tasks`). |
| P0-2 | **Oprava AI modelů a sjednocení AI klienta** | ✅ Hotovo | Vysoký | M | Sdílený `_shared/ai.ts`, aktuální Gemini/Claude modely s fallbackem, `x-goog-api-key` v hlavičce a revidované věcné české prompty napříč všemi 5 AI funkcemi. |
| P0-3 | **Záplata bezpečnostních zranitelností (`npm audit`)** | ✅ Hotovo | Vysoký | S | Produkční balíčky aktualizovány (`dompurify` ^3.5.1), `npm audit --omit=dev` bez zranitelností. |
| P0-4 | **Ověření živé DB, RLS, Secrets a baseline dump** | ⏳ Čeká | Vysoký | M | Všechny migrace (`20261213120000`–`170000`) i secrets jsou nasazené. Zbývá případně ručně uložit kompletní baseline dump (`supabase db dump --schema public`) a ověřit `attachments` bucket / Resend DNS. |
| P0-5 | **Oprava race condition připomínek a timezone** | ✅ Hotovo | Střední | S | Oddělené příznaky `remind_email_sent_at` a `remind_push_sent_at` místo mazání `remind_at`, explicitní `Europe/Prague` ve všech cron funkcích vč. `push-notify`. |
| P0-6 | **Aktivace atomického DB rate limitingu a CORS** | ✅ Hotovo | Střední | M | Atomická RPC `check_and_increment_rate_limit`, sjednocený CORS včetně `admin-users`, `inbox-webhook` i `client-error-log`, timing-safe `CRON_SECRET` (`isValidCronRequest`), HSTS a `X-Frame-Options: DENY` ve `vercel.json`. |
| P0-7 | **Sprint 02A.1–02A.2 — Integrita dat úkolů a izolace stavu (`R01–R04`, `Z19`)** | ⏳ Ve větvi `fix/sprint-02a-trust-quick-wins` (čeká na review/nasazení) | Vysoký | M | Oprava `this` vazby `supabase.functions.invoke` (`R01`), ověření aktualizovaného řádku v `updateTaskDB` přes `.select("id")` (`R02`), jednotný allowlist `sanitizeTaskPatch` + `toTaskUpdatePayload` lokálně i v DB vč. `waiting_for`/`collaborators` (`Z19`), per-task serializace DB zápisů a bezpečný částečný rollback souběžných mutací v `taskMutationTracker.js` (`R03`) a izolace workspace v `AIDailyPlan` + session token follow-upu (`R04`). |
| P0-8 | **Diagnostika persistence nových poznámek** | ⏳ Čeká (Sprint 02) | Vysoký | S–M | Prověřit nahlášené zmizení nově vytvořené poznámky v Testovacím prostoru po obnovení stránky (zápis vs. načtení/filtr v `NotesPage` / `useNoteMutations` / `dbFetchAll`). |

---

## P1 – Quick Wins a údržba

| # | Úkol | Stav | Dopad | Pracnost | Konkrétní rozsah |
| --- | --- | --- | --- | --- | --- |
| P1-1 | **CI/CD deploy bez `dist/` v Gitu** | ✅ Hotovo | Vysoký | S | Složka `dist/` vyřazena z Gitu (`git rm -r --cached dist`), nasazení běží přes Vercel build z `main`. |
| P1-2 | **Úklid mrtvého kódu a sjednocení brandu** | ✅ Hotovo | Střední | S | Odstraněny nepoužívané soubory (`Sidebar.jsx`, `App.css`, `react.svg`, `vite.svg`), `WorkspaceSwitcher` vyčleněn do `src/layout/WorkspaceSwitcher.jsx`, `APP_NAME` sjednocen na `"Zentero"`. |
| P1-3 | **Oprava `admin-users`, příloh, Deno a DB údržby** | ✅ Hotovo | Střední | S | `admin-users` používá agregovanou RPC `get_admin_task_counts()`, `attachmentService.js` validuje velikost/MIME a maže DB před Storage, `daily-reminders` volá úklid `cleanup_stale_backend_records()`. |
| P1-4 | **Sjednocení dokumentace s realitou** | ✅ Hotovo | Střední | S | Aktualizovány `README.md`, `AGENTS.md` a `ROADMAP.md` podle reálného stavu kódu, funkcí a nasazení. |
| P1-5 | **Dokončení `workspace_invites` hash migrace** | ✅ Hotovo | Střední | S | Sloupec `token` odstraněn z `workspace_invites`, plaintext fallback odebrán z `workspaceService.js` a aktualizovány testy. |

---

## P2 – Zlepšení jádra Task Manageru

| # | Úkol | Stav | Dopad | Pracnost | Konkrétní rozsah |
| --- | --- | --- | --- | --- | --- |
| P2-1 | **Rychlý globální Inbox capture & triage** | ✅ Hotovo | Vysoký | M | Smart Capture v `QuickAdd.jsx`, 1-klik konverze `QuickTodo → Úkol` a modal `AIInboxTriage.jsx`. |
| P2-2 | **Hromadné akce a uložené pohledy** | ✅ Hotovo | Vysoký | M | Hromadné akce (`bulkSnooze`, priorita, projekt) a uložené pohledy (`savedViews`) v `TasksPage.jsx`. |
| P2-3 | **Flexibilnější termíny a opakování** | ✅ Hotovo | Vysoký | M | Rychlé odložení termínu a sdílený `recurrenceService.js` s režimem `weekdays` (Po–Pá) a opraveným měsíčním posunem v `TaskDrawer.jsx`. |
| P2-4 | **Modularizace `AppContext.jsx` a batch D&D** | ✅ Hotovo | Střední | L | Vyčleněny `useTagMutations.js`, `useProjectMutations.js`, `useNoteMutations.js`; D&D pozice ukládány atomicky přes RPC `reorder_tasks(items)`. |
| P2-5 | **Zjednodušení mobilního `TaskDrawer` & offline sync** | 🎨 Odloženo – vizuální / ⏳ Čeká | Střední | M | Mobilní okraje i spodní iOS PWA lišta už upraveny; zbývá rozdělit dlouhý mobilní `TaskDrawer` do přehlednějších sekcí/záložek a případně doplnit lokální offline frontu mutací pro PWA. |

---

## P3 – Chytrá a osobní rozšíření

| # | Úkol | Stav | Dopad | Pracnost | Popis přínosu |
| --- | --- | --- | --- | --- | --- |
| P3-1 | **Smart Capture přirozeným jazykem** | ✅ Hotovo | Vysoký | S–M | Parsování termínu, připomínky, priority, projektu a tagů v `naturalDate.js` + `QuickAdd.jsx` a AI Brain Dump z `Cmd+K`. |
| P3-2 | **Chytrý týdenní review (`WeeklyCleanup`)** | ✅ Hotovo | Střední | M | Přehled úkolů bez aktivity ≥ 14 dní s AI doporučením (`done` / `snooze` / `split` / `delete`). |
| P3-3 | **Jednoklikový AI rozpad úkolu při zadání** | ✅ Hotovo | Střední | S | Tlačítko **„AI rozpad na podúkoly“** a správa draft podúkolů přímo v modalu `QuickAdd.jsx`. |
| P3-4 | **Webhook / Apple Shortcuts do Rychlého seznamu** | ✅ Hotovo | Vysoký | M | Edge funkce `inbox-webhook` (s osobním `znt_*` tokenem) zapisuje výchozím směrem do `quick_todos` (nebo `target: "task"` do `tasks`). |
| P3-5 | **Jednoklikový export / záloha dat (JSON & Markdown)** | ✅ Hotovo | Střední | S | Stažení zálohy workspace přímo z **Nastavení → Workspace**. |
| P3-6 | **E-mail → Úkol, Lidé & „Čeká na“ + AI Follow-up** | ✅ Hotovo | Vysoký | M | Sloupce `waiting_for` a `collaborators[]`, štítky `⏳`/`👥`/`🔔 N d bez reakce`, vyhledávání podle lidí i v `Cmd+K`, zpracování celých e-mailů v `QuickAdd`/`TaskDrawer` (`parse_email`) a AI generátor follow-up zpráv (`followup_message`); ve větvi `fix/sprint-02a-trust-quick-wins` odděleno čisté kopírování od potvrzeného záznamu odeslání (`Z01`, čeká na review/nasazení). |
| P3-7 | **Klikací akční `AIDailyPlan`** | ✅ Hotovo | Vysoký | S | Klikací tlačítka zmíněných úkolů pod plánem a 1-klik označení Top úkolů hvězdičkou; ve větvi `fix/sprint-02a-trust-quick-wins` opraveno tak, aby neměnilo `dueDate` a respektovalo nejednoznačné/již označené úkoly (`Z02`, čeká na review/nasazení). |
| P3-8 | **Soukromý `.ics` kalendářový feed** | ⏳ Čeká | Střední | S | Osobní URL chráněná API tokenem pro zobrazení úkolů s termínem/připomínkou přímo v Apple/Google Kalendáři. |
