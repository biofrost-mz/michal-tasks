# Modernizační a opravný plán (ROADMAP.md)

Tento plán vychází z technického auditu v [`AUDIT_REPORT.md`](./AUDIT_REPORT.md) a průběžně eviduje stav implementace. Je rozdělen do 4 prioritních vrstev s hodnocením **Dopad** (`Nízký` / `Střední` / `Vysoký`) a **Pracnost** (`S` = do 0,5 dne, `M` = 0,5–2 dny, `L` = 2+ dny).

Legenda stavů: `✅ Hotovo` | `⏳ Čeká` | `🎨 Odloženo – vizuální`

---

## P0 – Stabilizace a „oživení“ projektu (nutné ihned)

Cíl: Zprovoznit spolehlivě backend, AI modely, bezpečnost a sjednotit zdrojový kód bez regrese v datech.

| # | Úkol | Stav | Dopad | Pracnost | Konkrétní rozsah |
| --- | --- | --- | --- | --- | --- |
| P0-1 | **Sjednocení kódu a revize RBAC změn** | ✅ Hotovo | Vysoký | S | RBAC opravy (`AppContext.jsx`, `QuickTodosPage.jsx`, `WorkspaceSettingsPage.jsx`) a kód sjednoceny v čistém repozitáři (`~/Projects/michal-tasks`). |
| P0-2 | **Oprava AI modelů a sjednocení AI klienta** | ✅ Hotovo | Vysoký | M | Vytvořen sdílený `supabase/functions/_shared/ai.ts`, odstraněny ukončené modely, API klíč přesunut do `x-goog-api-key` a opraven `ai-task-assist`. |
| P0-3 | **Záplata bezpečnostních zranitelností (`npm audit`)** | ✅ Hotovo | Vysoký | S | Produkční balíčky aktualizovány (`dompurify` ^3.5.1), `npm audit --omit=dev` bez zranitelností. |
| P0-4 | **Ověření živé DB, RLS, Secrets a baseline dump** | ⏳ Čeká | Vysoký | M | Migrace z Sprintu 1–2 (`20261213120000`–`140000`) aplikovány v Supabase. Zbývá ručně projít `supabase/tests/RLS_CHECKLIST.md` se 2 účty, ověřit `attachments` bucket (Private), Resend DNS a exportovat baseline dump (`supabase db dump --schema public`). |
| P0-5 | **Oprava race condition připomínek a timezone** | ✅ Hotovo | Střední | S | Oddělené příznaky `email_sent_at` a `push_sent_at` místo mazání `remind_at`, explicitní `timeZone: "Europe/Prague"`. |
| P0-6 | **Aktivace DB rate limitingu a omezení CORS** | ✅ Hotovo | Střední | M | `public.ai_rate_limits` napojeno přes `_shared/ai.ts`, CORS sjednoceno na povolené originy včetně `admin-users`. |

---

## P1 – Quick Wins (vysoký poměr přínos / čas)

Cíl: Odstranit nejviditelnější provozní křehkost, mrtvý kód a rozporuplnou dokumentaci.

| # | Úkol | Stav | Dopad | Pracnost | Konkrétní rozsah |
| --- | --- | --- | --- | --- | --- |
| P1-1 | **CI/CD deploy bez `dist/` v Gitu** | ✅ Hotovo | Vysoký | S | Složka `dist/` vyřazena z Gitu (`git rm -r --cached dist`), nasazení běží ze zdrojáků přes build (`deploy.yml` / Vercel). |
| P1-2 | **Úklid mrtvého kódu a sjednocení brandu** | ✅ Hotovo | Střední | S | Smazány nepoužívané soubory (`src/layout/Sidebar.jsx`, `src/App.css`, `src/assets/react.svg`, `public/vite.svg`), `WorkspaceSwitcher` přesunut do `src/layout/WorkspaceSwitcher.jsx` a `APP_NAME` v `src/appMeta.js` sjednocen na `"Zentero"`. |
| P1-3 | **Oprava AI logování, `admin-users` a Deno importů** | ✅ Hotovo | Střední | S | `shouldTrackFunction` pokrývá `gemini-*`; `admin-users` používá agregovaný `count: "exact", head: true`, validaci rolí a sdílený CORS; `inbox-webhook` používá nativní `Deno.serve()`. |
| P1-4 | **Sjednocení dokumentace s realitou** | ✅ Hotovo | Střední | S | `ROADMAP.md` aktualizována podle skutečného stavu kódu a dokončených sprintů. |
| P1-5 | **Dokončení `workspace_invites` hash migrace** | ✅ Hotovo | Střední | S | Odstraněn sloupec `token` z `workspace_invites` (`20261213150000_backend_hardening.sql`), odebrán plaintext fallback z `workspaceService.js` a aktualizovány testy. |

---

## P2 – Zlepšení jádra Task Manageru

Cíl: Zrychlit každodenní rytmus práce (zachytit → roztřídit → zpracovat → dokončit) na desktopu i mobilu.

| # | Úkol | Stav | Dopad | Pracnost | Konkrétní rozsah |
| --- | --- | --- | --- | --- | --- |
| P2-1 | **Rychlý globální Inbox capture & triage** | ✅ Hotovo | Vysoký | M | Smart Capture přímo v `QuickAdd.jsx` bez otevírání těžkého modalu a 1-kliková konverze `QuickTodo → Úkol` v `QuickTodosPage.jsx`. |
| P2-2 | **Hromadné akce a uložené pohledy** | ✅ Hotovo | Vysoký | M | Hromadné akce (`bulkSnooze`, priorita, projekt) a uložené pohledy (`savedViews`) v `TasksPage.jsx`. |
| P2-3 | **Flexibilnější termíny, opakování a archiv** | ✅ Hotovo | Vysoký | M | Rychlé odložení termínu a sdílený `recurrenceService.js` s režimem `weekdays` (Po–Pá) a opraveným měsíčním posunem v `TaskDrawer.jsx`. |
| P2-4 | **Modularizace `AppContext.jsx` a batch D&D zápis** | ✅ Hotovo | Střední | L | Vyčleněny mutace do `useTagMutations.js`, `useProjectMutations.js` a `useNoteMutations.js`; `updateTaskPositions` volá atomickou RPC `reorder_tasks(items)`. |
| P2-5 | **Zjednodušení `TaskDrawer` na mobilu & jasný offline stav** | 🎨 Odloženo – vizuální | Střední | M | Rozdělení `TaskDrawer` na mobilu do kompaktních sekcí/tabů a viditelný read-only offline stav odloženy na samostatný vizuální sprint. |

---

## P3 – Nové možnosti a chytrá rozšíření

Cíl: Praktická rozšíření s každodenní hodnotou a nízkou mírou zbytečné komplexity.

| # | Úkol | Stav | Dopad | Pracnost | Popis přínosu a technické náročnosti |
| --- | --- | --- | --- | --- | --- |
| P3-1 | **AI Quick Capture přirozeným jazykem** | ✅ Hotovo | Vysoký | S–M | Parsování termínu, připomínky, priority, projektu a tagů z textu v `naturalDate.js` + `QuickAdd.jsx`. |
| P3-2 | **Chytrý týdenní review v `WeeklyCleanup`** | ✅ Hotovo | Střední | M | Přehled dlouhodobě neuzavřených úkolů a doporučení v `WeeklyCleanup.jsx`. |
| P3-3 | **Jednoklikový AI rozpad úkolu přímo při zadání** | ✅ Hotovo | Střední | S | Tlačítko **„AI rozpad na podúkoly“** a správa draft podúkolů přímo v modalu `QuickAdd.jsx` nad `ai-task-assist`. |
| P3-4 | **Lehký vstup přes Webhook / Apple Shortcuts** | ✅ Hotovo | Vysoký | M | Edge funkce `inbox-webhook` + tabulka `user_api_tokens` (SHA-256 hash) + správa tokenů v **Nastavení → Workspace → Integrace**. |
| P3-5 | **Jednoklikový export / záloha dat (JSON & Markdown)** | ✅ Hotovo | Střední | S | Okamžité stažení JSON a Markdown zálohy workspace přímo z **Nastavení → Workspace**. |
