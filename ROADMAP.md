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
| P0-7 | **Sprint 02A — Trust & Reliability (`Z01`, `Z02`, `Z19`, `R01–R04`, `R03a`, `R03b`)** | ✅ Hotovo | Vysoký | M | Oddělené kopírování od potvrzeného záznamu follow-upu (`Z01`), Top úkoly beze změny `dueDate` (`Z02`), oprava `this` vazby `supabase.functions.invoke` (`R01`), ověření aktualizovaného řádku v `updateTaskDB` přes `.select("id")` (`R02`), jednotný allowlist `sanitizeTaskPatch` + `toTaskUpdatePayload` lokálně i v DB vč. `waiting_for`/`collaborators` (`Z19`), per-task serializace DB zápisů, zachování mutací při `refetchAll` (`R03a`), oddělené potvrzené hodnoty pro vedlejší operace (`R03b`) a bezpečný rollback v `taskMutationTracker.js` (`R03`), plus izolace workspace v `AIDailyPlan` a session token follow-upu (`R04`). |
| P0-8 | **Sprint 02B.1 — Spolehlivost poznámek (`Z03`, `N01`, `N02`, `N03`)** | ✅ Hotovo (kód nasazen; `[VYŽADUJE RUČNÍ OVĚŘENÍ]` incidentu P0-8) | Vysoký | M | Sériová fronta zápisů poznámek s odděleným verzováním `title`/`content` (`N02`, `A1`: dílčí mutace `pinned`/`icon`, uložení samotného názvu ani opožděný zápis neodstraní neuložený obsah; bezpečný `deleteNote` během insertu), `.select("id")` v `noteService.js`, viditelná chyba načtení v `NotesPage` se zachováním stávajících dat ve stejném workspace a tlačítkem **Zkusit načíst znovu** (`N03`), obnova osiřelých konceptů z `localStorage` (`N01`, `listNoteDrafts` + **Obnovit koncept** bez auto-insertu a detekce selhání `localStorage`). Konkrétní historický incident `P0-8` v Testovacím prostoru zůstává do praktického ověření v živém prohlížeči označen `[VYŽADUJE RUČNÍ OVĚŘENÍ]`. |
| P0-9 | **Sprint 02B.2 — Bezpečný převod QuickTodos (`Z05`, `Q01`)** | ✅ Hotovo | Vysoký | S | Dvoufázový převod `QuickTodo → Úkol` (`quickTodoPromoteService.js`) s deterministickým UUIDv5 ID cílového úkolu (`derivePromotedTaskId`), pre/post DB kontrolou existence, workspace i `status !== "deleted"` přes `fetchTaskById`, kontrolou kontextu po async ověření (`A1`), odděleným výsledkem hlavního insertu a tagů (`tagsSynced: false`) a ochranou proti dvojkliku i při nedostupném `localStorage`. |
| P0-10 | **Konsolidace RLS politik na `public.notes` (`Z20`)** | ✅ Hotovo | Vysoký | S | Migrace `20261214120000_z20_consolidate_notes_rls.sql` aplikována do živé DB (`supabase db push`): ponechány výhradně 4 kanonické politiky `TO authenticated` (`notes_select`, `notes_insert`, `notes_update`, `notes_delete`), odstraněny `"Manage notes"`, `"View notes"` a `"owner"`, helpery `user_workspace_ids()`/`user_editor_workspace_ids()` uzavřeny pomocí `SET search_path = ''` + plné kvalifikace a bez `EXECUTE` pro `PUBLIC`/`anon`, doplněn `.select("id")` v `deleteNoteDB` i přesný rollback (`supabase/rollbacks/`) a CI Postgres 16 test (`supabase/tests/z20_notes_rls_integration.sql`). |
| P0-11 | **Sprint 02C — Data Integrity & Connected Context (`Z07`, `Z08`, `Z09`)** | ✅ Hotovo | Vysoký | M | Sdílené vazby poznámek `noteRelationsService.js` (`primary*` + `extra*`, vyloučení koše, archivovaných v detailech/chatu a cizích workspace, minimalizovaný payload pro `ProjectChatPanel` — `Z07`), pravdivé statistiky dokončení `taskStatsService.js` podle `completedAt` v `Europe/Prague` s DST ochranou a označením **Hotovo · 7 dní** (`Z08`), vzájemně se vylučující dashboard sekce `partitionDashboardTasks` bez duplicity úkolů po termínu a pravdivé důvody doporučení `buildTaskSuggestionReason` (`Z09`). |
| P0-12 | **Odstranění starších RLS pravidel členství a pozvánek** | ✅ Hotovo (aplikováno do živé DB 18. 12. 2026) | Kritický | S | Na živé DB existovala jen ručně vytvořená permisivní pravidla: `"Join workspace"` (kdokoli přihlášený se mohl vložit do libovolného prostoru s libovolnou rolí), `"View invites"` s `OR true` (pozvánky všech prostorů čitelné komukoli), `"Manage members"` a `"Manage invites"` (správce mohl povýšit sám sebe na vlastníka nebo vytvořit pozvánku na správce). Migrace `20261218160000_harden_workspace_membership_policies.sql` je odstraňuje, zakládání prostoru řeší helper `can_claim_new_workspace`, zpřísňuje `members_insert` a doplňuje `invites_update`. Rollback v `supabase/rollbacks/`, CI test `supabase/tests/membership_rls_integration.sql`. |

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
| P3-4 | **Webhook / Apple Shortcuts do Rychlého seznamu** | ✅ Hotovo | Vysoký | M | Edge funkce `inbox-webhook` (s osobním `znt_*` tokenem) zapisuje výchozím směrem do `quick_todos` (nebo `target: "task"` do `tasks`). Od 18. 12. 2026 ověřuje při každém požadavku aktuální členství a roli v prostoru (owner/admin/member), odebraný člen ani pozorovatel přes starý token nezapíše (HTTP 403). |
| P3-5 | **Jednoklikový export / záloha dat (JSON & Markdown)** | ✅ Hotovo | Střední | S | Stažení zálohy workspace přímo z **Nastavení → Workspace**. |
| P3-6 | **E-mail → Úkol, Lidé & „Čeká na“ + AI Follow-up** | ✅ Hotovo | Vysoký | M | Sloupce `waiting_for` a `collaborators[]`, štítky `⏳`/`👥`/`🔔 N d bez reakce`, vyhledávání podle lidí i v `Cmd+K`, zpracování celých e-mailů v `QuickAdd`/`TaskDrawer` (`parse_email`) a AI generátor follow-up zpráv (`followup_message`) s odděleným kopírováním a potvrzenou evidencí odeslání (`Z01`). |
| P3-7 | **Klikací akční `AIDailyPlan`** | ✅ Hotovo | Vysoký | S | Klikací tlačítka zmíněných úkolů pod plánem a 1-klik označení Top úkolů hvězdičkou (`Z02`, beze změny `dueDate` a s izolací podle workspace `R04`). |
| P3-8 | **Soukromý `.ics` kalendářový feed** | ⏳ Čeká | Střední | S | Osobní URL chráněná API tokenem pro zobrazení úkolů s termínem/připomínkou přímo v Apple/Google Kalendáři. |
