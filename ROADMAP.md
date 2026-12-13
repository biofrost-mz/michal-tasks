# Modernizační a opravný plán (ROADMAP.md)

Tento plán vychází přímo z technického auditu v [`AUDIT_REPORT.md`](./AUDIT_REPORT.md). Je rozdělen do 4 prioritních vrstev s hodnocením **Dopad** (`Nízký` / `Střední` / `Vysoký`) a **Pracnost** (`S` = do 0,5 dne, `M` = 0,5–2 dny, `L` = 2+ dny).

---

## P0 – Stabilizace a „oživení“ projektu (nutné ihned)

Cíl: Zprovoznit spolehlivě backend, AI modely, bezpečnost a sjednotit zdrojový kód bez regrese v datech.

| # | Úkol | Dopad | Pracnost | Konkrétní rozsah |
| --- | --- | --- | --- | --- |
| P0-1 | **Sjednocení kódu a revize RBAC změn** | Vysoký | S | Zkontrolovat a commitnout rozpracované RBAC opravy (`AppContext.jsx`, `QuickTodosPage.jsx`, `WorkspaceSettingsPage.jsx`), vyjasnit vztah k paralelní kopii v `Documents/Projekty/Zentero` a rozhodnout o PR #5. |
| P0-2 | **Oprava AI modelů a sjednocení AI klienta** | Vysoký | M | Vytvořit sdílený `supabase/functions/_shared/ai.ts`, odstranit ukončené modely (`claude-3-5-sonnet-20241022`, `claude-3-5-haiku-20241022`, `gemini-1.5-*`, `gemini-2.0-*`), nastavit aktuální podporované modely Gemini/Claude, přesunout klíč z `?key=` do hlavičky `x-goog-api-key` a opravit neplatné pole `model` v body `ai-task-assist`. |
| P0-3 | **Záplata bezpečnostních zranitelností (`npm audit`)** | Vysoký | S | Aktualizovat produkční balíčky (`dompurify` nad `3.4.18` vč. `overrides`, `ws`) a dev nástroje (`vite`, `undici`, `vitest`, `zod`) pomocí řízeného `npm audit fix` a ověřit `npm test` + `npm run build`. |
| P0-4 | **Ověření živé DB, RLS, Secrets a baseline dump** | Vysoký | M | Zkontrolovat stav Supabase projektu, aplikovat chybějící migrace, projet `supabase/tests/RLS_CHECKLIST.md` se 2 testovacími účty, ověřit `attachments` bucket (Private), Resend DNS a `CRON_SECRET`, a vyexportovat kompletní baseline schéma (`supabase db dump --schema public`) do první migrace. |
| P0-5 | **Oprava race condition připomínek a timezone** | Střední | S | Oddělit potvrzení odeslání e-mailu od `remind_at` (aby `task-reminders` nesmazalo `remind_at = null` dříve, než se spustí `push-notify`) a nastavit explicitně `timeZone: "Europe/Prague"` v `daily-reminders` a `task-reminders`. |
| P0-6 | **Aktivace DB rate limitingu a omezení CORS** | Střední | M | Napojit existující tabulku `public.ai_rate_limits` do sdíleného `_shared/ai.ts` (místo in-memory `Map`) a nahradit `"Access-Control-Allow-Origin": "*"` povoleným seznamem originů (`APP_URL` + localhost). |

---

## P1 – Quick Wins (vysoký poměr přínos / čas)

Cíl: Odstranit nejviditelnější provozní křehkost, mrtvý kód a rozporuplnou dokumentaci.

| # | Úkol | Dopad | Pracnost | Konkrétní rozsah |
| --- | --- | --- | --- | --- |
| P1-1 | **CI/CD deploy bez `dist/` v Gitu** | Vysoký | S | Vyřadit `dist/` z verzování (`git rm -r --cached dist`) a aktivovat automatický build+deploy z `docs/deploy-pages.yml.example`, aby push do `main` vždy nasadil čerstvý build i PWA `sw.js`. |
| P1-2 | **Úklid mrtvého kódu a sjednocení brandu** | Střední | S | Odstranit nepoužívaný default export `Sidebar` (`src/layout/Sidebar.jsx` — ponechat jen potřebný `WorkspaceSwitcher` nebo ho přesunout), `src/App.css`, šablonová loga (`react.svg`, `vite.svg`), `Michal TASKS-handoff.zip`, `supabase/supabase/.temp/` a změnit `"Michal Tasks"` na `"Zentero"` v `push-notify`. |
| P1-3 | **Oprava AI logování, `admin-users` a Deno importů** | Střední | S | Rozšířit `shouldTrackFunction` v `src/supabase.js` i na `gemini-*` funkce; v `admin-users` nahradit stahování všech řádků `tasks` agregací/SQL počtem a zvalidovat `role`; přejít z `std@0.168.0` na nativní `Deno.serve()`. |
| P1-4 | **Sjednocení dokumentace s realitou** | Střední | S | Opravit faktické chyby v `TECH-DOCS.md`, `AGENTS.md`, `PROJECT_PASSPORT.md` a `docs/ai-roadmap.md` (React 19, JS/JSX místo TS, custom CSS místo Tailwindu, reálné Edge funkce a modely). |
| P1-5 | **Dokončení `workspace_invites` hash migrace** | Střední | S | Po ověření živé DB spustit `DROP COLUMN token` na `workspace_invites` a odebrat zpětně-kompatibilní plaintext fallback z `AppContext.jsx`. |

---

## P2 – Zlepšení jádra Task Manageru

Cíl: Zrychlit každodenní rytmus práce (zachytit → roztřídit → zpracovat → dokončit) na desktopu i mobilu.

| # | Úkol | Dopad | Pracnost | Konkrétní rozsah |
| --- | --- | --- | --- | --- |
| P2-1 | **Rychlý globální Inbox capture & triage** | Vysoký | M | Lehký plovoucí vstup (zkratka `N`) pro okamžité zachycení myšlenky bez otevírání velkého modalu `QuickAdd`, plus 1-kliková konverze mezi `QuickTodo` a plným `Task` a rychlý triage režim Inboxu. |
| P2-2 | **Hromadné akce a uložené pohledy** | Vysoký | M | Výběr více úkolů v `TasksPage` (checkbox / `Shift+klik`) s hromadnou změnou termínu, projektu, priority nebo archivací; uložení vlastních kombinací filtrů do sidebaru. |
| P2-3 | **Flexibilnější termíny, opakování a archiv** | Vysoký | M | Rychlé odložení termínu jedním klikem („Dnes / Zítra / Příští týden“) přímo na kartě úkolu i na desktopu, podpora opakování v pracovní dny nebo konkrétní den v měsíci a přehledný archiv dokončených úkolů. |
| P2-4 | **Modularizace `AppContext.jsx` a batch D&D zápis** | Střední | L | Dokončit rozdělení mutací (`useTaskMutations`, `useProjectMutations`, `useNoteMutations`, `useRealtimeSync`) podle vzoru z `src/context/mutations/` a nahradit N paralelních `UPDATE` v `updateTaskPositions` jednou RPC funkcí. |
| P2-5 | **Zjednodušení `TaskDrawer` na mobilu & jasný offline stav** | Střední | M | Rozdělit `TaskDrawer` (1 074 řádků) do přehledných kompaktních sekcí/tabů pro úzké displeje a jasně odlišit read-only offline stav u editačních ovládacích prvků (případně přidat lehkou lokální frontu nových úkolů). |

---

## P3 – Nové možnosti a chytrá rozšíření

Cíl: Praktická rozšíření s každodenní hodnotou a nízkou mírou zbytečné komplexity.

| # | Úkol | Dopad | Pracnost | Popis přínosu a technické náročnosti |
| --- | --- | --- | --- | --- |
| P3-1 | **AI Quick Capture přirozeným jazykem** | Vysoký | S–M | *Přínos:* Zápis typu „Zítra v 9 zavolat zubaři #osobni !vysoka“ automaticky nastaví název, datum, připomínku, prioritu i projekt/tagy. *Náročnost:* Rozšíření `naturalDate.js` + napojení na lehký Gemini Flash endpoint s JSON schématem. |
| P3-2 | **Chytrý týdenní review v `WeeklyCleanup`** | Střední | M | *Přínos:* Jednou týdně ukáže nedotažené úkoly („zombie“ úkoly starší než 14 dní), navrhne co odložit/zrušit/rozdělit a shrne hotovou práci. *Náročnost:* Klientská agregace nad `tasks` + volitelné 1 AI volání týdně. |
| P3-3 | **Jednoklikový AI rozpad úkolu přímo při zadání** | Střední | S | *Přínos:* U složitějšího úkolu ihned navrhne 3–5 konkrétních podúkolů a odhad délky, které jedním klikem uložíš jako `subtasks`. *Náročnost:* Využívá stávající `ai-task-assist`, stačí zjednodušit UX v `QuickAdd`/`TaskDrawer`. |
| P3-4 | **Lehký vstup přes Webhook / Apple Shortcuts** | Vysoký | M | *Přínos:* Rychlé odeslání úkolu z mobilu (Apple Shortcut / hlasový diktát) nebo z automatizace do Inboxu bez nutnosti otevírat webovou appku. *Náročnost:* Nová Edge funkce s osobním hashovaným API tokenem uživatele a zápisem do `tasks`. |
| P3-5 | **Jednoklikový export / záloha dat (JSON & Markdown)** | Střední | S | *Přínos:* Okamžité stažení kompletní čitelné zálohy projektů, úkolů a poznámek ze Settings bez závislosti na DB. *Náročnost:* Čistě klientský export z již načteného stavu v `AppContext`. |
