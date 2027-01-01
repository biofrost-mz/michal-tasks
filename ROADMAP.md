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
| P0-4 | **Ověření živé DB, RLS, Secrets a baseline dump** | ✅ Hotovo (3.1.0) | Vysoký | M | Všechny migrace (`20261213120000`–`170000`) i secrets jsou nasazené. Popis databáze je v `supabase/schema/zaklad.sql`, úložiště `attachments` ověřené. Zbývá Resend DNS. |
| P0-5 | **Oprava race condition připomínek a timezone** | ✅ Hotovo | Střední | S | Oddělené příznaky `remind_email_sent_at` a `remind_push_sent_at` místo mazání `remind_at`, explicitní `Europe/Prague` ve všech cron funkcích vč. `push-notify`. |
| P0-6 | **Aktivace atomického DB rate limitingu a CORS** | ✅ Hotovo | Střední | M | Atomická RPC `check_and_increment_rate_limit`, sjednocený CORS včetně `admin-users`, `inbox-webhook` i `client-error-log`, timing-safe `CRON_SECRET` (`isValidCronRequest`), HSTS a `X-Frame-Options: DENY` ve `vercel.json`. |
| P0-7 | **Sprint 02A — Trust & Reliability (`Z01`, `Z02`, `Z19`, `R01–R04`, `R03a`, `R03b`)** | ✅ Hotovo | Vysoký | M | Oddělené kopírování od potvrzeného záznamu follow-upu (`Z01`), Top úkoly beze změny `dueDate` (`Z02`), oprava `this` vazby `supabase.functions.invoke` (`R01`), ověření aktualizovaného řádku v `updateTaskDB` přes `.select("id")` (`R02`), jednotný allowlist `sanitizeTaskPatch` + `toTaskUpdatePayload` lokálně i v DB vč. `waiting_for`/`collaborators` (`Z19`), per-task serializace DB zápisů, zachování mutací při `refetchAll` (`R03a`), oddělené potvrzené hodnoty pro vedlejší operace (`R03b`) a bezpečný rollback v `taskMutationTracker.js` (`R03`), plus izolace workspace v `AIDailyPlan` a session token follow-upu (`R04`). |
| P0-8 | **Sprint 02B.1 — Spolehlivost poznámek (`Z03`, `N01`, `N02`, `N03`)** | ✅ Hotovo (kód nasazen; `[VYŽADUJE RUČNÍ OVĚŘENÍ]` incidentu P0-8) | Vysoký | M | Sériová fronta zápisů poznámek s odděleným verzováním `title`/`content` (`N02`, `A1`: dílčí mutace `pinned`/`icon`, uložení samotného názvu ani opožděný zápis neodstraní neuložený obsah; bezpečný `deleteNote` během insertu), `.select("id")` v `noteService.js`, viditelná chyba načtení v `NotesPage` se zachováním stávajících dat ve stejném workspace a tlačítkem **Zkusit načíst znovu** (`N03`), obnova osiřelých konceptů z `localStorage` (`N01`, `listNoteDrafts` + **Obnovit koncept** bez auto-insertu a detekce selhání `localStorage`). Konkrétní historický incident `P0-8` v Testovacím prostoru zůstává do praktického ověření v živém prohlížeči označen `[VYŽADUJE RUČNÍ OVĚŘENÍ]`. |
| P0-9 | **Sprint 02B.2 — Bezpečný převod QuickTodos (`Z05`, `Q01`)** | ✅ Hotovo | Vysoký | S | Dvoufázový převod `QuickTodo → Úkol` (`quickTodoPromoteService.js`) s deterministickým UUIDv5 ID cílového úkolu (`derivePromotedTaskId`), pre/post DB kontrolou existence, workspace i `status !== "deleted"` přes `fetchTaskById`, kontrolou kontextu po async ověření (`A1`), odděleným výsledkem hlavního insertu a tagů (`tagsSynced: false`) a ochranou proti dvojkliku i při nedostupném `localStorage`. |
| P0-10 | **Konsolidace RLS politik na `public.notes` (`Z20`)** | ✅ Hotovo | Vysoký | S | Migrace `20261214120000_z20_consolidate_notes_rls.sql` aplikována do živé DB (`supabase db push`): ponechány výhradně 4 kanonické politiky `TO authenticated` (`notes_select`, `notes_insert`, `notes_update`, `notes_delete`), odstraněny `"Manage notes"`, `"View notes"` a `"owner"`, helpery `user_workspace_ids()`/`user_editor_workspace_ids()` uzavřeny pomocí `SET search_path = ''` + plné kvalifikace a bez `EXECUTE` pro `PUBLIC`/`anon`, doplněn `.select("id")` v `deleteNoteDB` i přesný rollback (`supabase/rollbacks/`) a CI Postgres 16 test (`supabase/tests/z20_notes_rls_integration.sql`). |
| P0-11 | **Sprint 02C — Data Integrity & Connected Context (`Z07`, `Z08`, `Z09`)** | ✅ Hotovo | Vysoký | M | Sdílené vazby poznámek `noteRelationsService.js` (`primary*` + `extra*`, vyloučení koše, archivovaných v detailech/chatu a cizích workspace, minimalizovaný payload pro `ProjectChatPanel` — `Z07`), pravdivé statistiky dokončení `taskStatsService.js` podle `completedAt` v `Europe/Prague` s DST ochranou a označením **Hotovo · 7 dní** (`Z08`), vzájemně se vylučující dashboard sekce `partitionDashboardTasks` bez duplicity úkolů po termínu a pravdivé důvody doporučení `buildTaskSuggestionReason` (`Z09`). |
| P0-12 | **Odstranění starších RLS pravidel členství a pozvánek** | ✅ Hotovo (aplikováno do živé DB 18. 12. 2026) | Kritický | S | Na živé DB existovala jen ručně vytvořená permisivní pravidla: `"Join workspace"` (kdokoli přihlášený se mohl vložit do libovolného prostoru s libovolnou rolí), `"View invites"` s `OR true` (pozvánky všech prostorů čitelné komukoli), `"Manage members"` a `"Manage invites"` (správce mohl povýšit sám sebe na vlastníka nebo vytvořit pozvánku na správce). Migrace `20261218160000_harden_workspace_membership_policies.sql` je odstraňuje, zakládání prostoru řeší helper `can_claim_new_workspace`, zpřísňuje `members_insert` a doplňuje `invites_update`. Rollback v `supabase/rollbacks/`, CI test `supabase/tests/membership_rls_integration.sql`. |
| P0-13 | **Transakční přepnutí pracovního prostoru** | ✅ Hotovo (větev `claude/zentero-izolace`) | Kritický | S | `switchWorkspace` v `AppContext.jsx` potvrdí nový prostor (activeWorkspaceId, `lastWorkspaceId`, členy i data) až po úspěšném načtení všeho; při selhání zůstává původní prostor s daty a zobrazí se chyba, zastaralé odpovědi se zahazují (A→B→C, A→B→A), kontext zápisů se zneplatní až při potvrzení. Regresní testy `AppContext.switchWorkspace.test.jsx`, ověření v prohlížeči 1440/390 px. |
| P0-14 | **RLS pozvánek, profilů a úpravy prostoru + oprava RPC pozvánek** | ✅ Hotovo (aplikováno do živé DB 18. 12. 2026, `test:rls-live` 36/36) | Kritický | S | Migrace `20261218180000_harden_invites_profiles_rls.sql` (+ rollback): RPC `create_workspace_invite`/`accept_workspace_invite` volají `extensions.gen_random_bytes`/`extensions.digest` (v produkci od `20260701120000` padaly na 42883), `invites_select` jen owner/admin, `invites_delete` sjednoceno s `invites_update`, odstraněno `"Profiles readable"` a `"Update workspace"`. Před nasazením ověřeno nanečisto v transakci na živé DB; živé integrační testy `npm run test:rls-live` (viz `docs/design-system/etapa-2-izolace-rls.md`). |
| P0-15 | **Pravidla `*_own` obcházela členství v prostoru + ukázková data prázdného prostoru** | ✅ Hotovo (aplikováno do živé DB 18. 12. 2026, živé testy 36/36 + 36/36 + 14/14) | Kritický | S | Migrace `20261219130000_drop_owner_bypass_policies.sql` (+ rollback) odstraní 21 pravidel `owner = auth.uid()` na `tasks`/`projects`/`tags`/`task_tags` (vkládání do cizího prostoru, zápisy vieweru a odebraného člena) a větev `workspace_id IS NULL` u `attachments`. `seedIfEmpty` používá platná deterministická UUID a jeho selhání neblokuje načtení. Ověření týmu, tokenů `znt_*` a incidentu P0-8: `docs/design-system/etapa-2-izolace-rls.md`. |
| P0-16 | **Veřejně spustitelné funkce SECURITY DEFINER** | ✅ Hotovo (aplikováno do živé DB 18. 12. 2026, živé testy 36/36 + 36/36 + 10/10 + 28/28) | Vysoký | S | Anon mohl číst ID všech uživatelů s počty úkolů (`get_admin_task_counts`), vyčerpat AI limit libovolného účtu a spustit noční úklid; `REVOKE FROM PUBLIC` nestačil. Migrace `20261219160000_revoke_public_rpc_execute.sql` (+ rollback). Záznam: `docs/design-system/etapa-8-administrace.md`. |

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
| P3-9 | **Muse API (více workspace, uživatelský token)** | ⏳ Čeká na nasazení (PR `feature/muse-api`, 3.42.0) | Vysoký | M | Nová Edge funkce `muse-api`, migrace `20270101190000_muse_api_tokens.sql` (+ rollback), multi-workspace tokeny s `scopes` a volitelnou expirací, `idempotency_key` pro `create_task`, čtení poznámek jen s `notes:read`, bez mazání. UI správa v `SpaceTools` / `MuseApiTokens.jsx`. `inbox-webhook` zachovává zpětnou kompatibilitu (`inbox:write`). |

## Sjednocení design systému · 17. 12. 2026

Připraven [plán implementace a kontroly](docs/design-system/README.md), pravidla, pracovní CSS proměnné a index 25 hlavních návrhů. Lokální vzorník je v `scratch/zentero-system/preview.html`. Produkční změny zůstávají otevřené. Následuje DS-01 (výchozí stav), poté izolované komponenty a pilot v nastavení vzhledu. Nové datové funkce se plánují samostatně.

### Etapa 0 v Reactu · 17. 12. 2026

[Záznam implementace a ověření](docs/design-system/etapa-0.md) zahrnuje izolované styly, společné prvky, ovládání dialogů, zpětnou vazbu a lokální ukázku se dvěma prostory. Sjednocen limit příloh a doplněn výsledek zápisu předvoleb. Další krok je DS-05, pilot sekce Vzhled s ověřením na testovacích účtech a zařízení s iOS. Změny dosud nebyly nasazeny.

### Etapa 1 · Nastavení → Vzhled · 18. 12. 2026

[Implementace a ověření pilotu](docs/design-system/etapa-1.md). Editor je zapojený do WorkspaceSettingsPage. Nové volby se ukládají lokálně, před potvrzením se promítají do náhledu. Vývojový režim zpřístupňuje pilot, výchozí produkční sestavení jej vynechá. Proběhly místní kontroly v Chromiu s testovacími daty. Otevřená zůstává kontrola na fyzických zařízeních a s přihlášeným testovacím účtem. Pojmenované motivy a vlastní barvy počkají na vyhodnocení pilotu.

### Etapa 1 · Galerie motivů · 18. 12. 2026

Po schválení rozšíření pilotu přibylo sedm předvoleb, správa vlastních motivů s možností vrátit poslední změnu, výběr barvy včetně HEX, pozadí, materiály, vzory a velikost textu úkolů. [Záznam ověření](docs/design-system/etapa-1.md) popisuje oddělení galerie a aktivního vzhledu. Uložení je místní. Před nasazením zbývá ověřit účet v testovacím prostředí, mobilní zařízení a přístupnost.

### Etapa 2 · Můj profil · 18. 12. 2026

[První část etapy 2](docs/design-system/etapa-2-profil.md) připojuje návrh profilu ke stávajícímu účtu. Opravena obnova původního jména z registrace přes jméno uložené v profilu. Nové volby vizitky a dostupnosti jsou místní. Zbývá ověřit účet v testovacím prostředí a zařízení. Další částí etapy je pracovní prostor, poté doručování upozornění a členové týmu.

### Etapa 2 · Pracovní prostor · 18. 12. 2026

[Implementace prostoru](docs/design-system/etapa-2-prostor.md) propojuje výchozí nastavení s rychlým zadáním i detailem nového úkolu. Přidává pracovní kalendář, místní šablony a předvolby AI, upravuje správu osobních tokenů a umožňuje export vybraného projektu. Produkční pilot zůstává vypnutý. Zbývá ověřit testovací účet a fyzické zařízení. Následuje doručování upozornění a správa členů.

### Etapa 2 · Doručování upozornění · 18. 12. 2026

[Implementace upozornění](docs/design-system/etapa-2-dorucovani.md) propojuje kanály s předvolbami účtu a kontroluje stav odběru podle zařízení a prostoru. Service worker umí skrýt text push. Dny a čas klidu jsou v simulaci. Preferovaná hodina se ukládá, odesílání ji zatím nezohledňuje. Zbývá ověřit doručení na testovacím účtu a fyzickém zařízení. Další částí etapy je správa členů týmu.

### Etapa 2 · Členové týmu · 18. 12. 2026

[Implementace týmu](docs/design-system/etapa-2-tym.md) přidává profil člena, filtrování, správu pozvánek a předání úkolů před změnou přístupu. Zápisy jsou postupné. Před nasazením prověřit oddělení pozvánek mezi prostory a oprávnění správců v provozních pravidlech Supabase. V etapě 2 dále zbývají Štítky a Koš.

### Etapa 2 · Štítky

[Implementace a audit](docs/design-system/etapa-2-stitky.md). Při odmítnutí načtení prostoru zůstávají zobrazená stará data. Závada blokovala vydání, opravu načítání dodal Claude v commitu `7368bf5` a změna byla začleněna do této větve.

### Etapa 2 · Koš a rozšíření Štítků

[Koš](docs/design-system/etapa-2-kos.md) a [Štítky](docs/design-system/etapa-2-stitky.md) mají nový pilot a doplněné ověřování zápisů. Sloučení a obnova používají samostatnou migraci `20261219120000_tag_studio_transactions.sql`, aplikovanou po Claudově RLS. Živý integrační test Koše a Štítků prošel 50 kontrolami nad oddělenými dočasnými prostory, které byly následně odstraněny.

### Etapa 3 · Navigace a globální hledání · 18. 12. 2026

[Výsledek a ověření](docs/design-system/etapa-3-navigace.md). Hotový je nový obal, tedy postranní panel, horní lišta, přepínač prostoru a mobilní lišta s nabídkou Více. K němu hledání `⌘K` / `/` s rozsahy, prefixy, nedávnými a uloženými dotazy a serverovým rozsahem *Všechny prostory* přes RLS, centrum upozornění odvozené z dat prostoru a návrat na původní stránku. Od 18. 12. 2026 je nový obal výchozí i v produkci; nouzově jde vypnout `VITE_NAV_PILOT=false` nebo `?nav=0`. Klávesové zkratky jsou vypsané jen dole v levém panelu. Opraveny zkratky `g n` / `g t` a doplněna chybějící `⌘K`. Kontroly: 325 unit testů, `npm run test:shell` 105/105 (320–1440 px), živě `check-search.mjs` 10/10. Volitelně: hledání bez diakritiky na serveru (`unaccent`, migrace) a počty upozornění pro ostatní prostory.

### Etapa 7 · Vstup do aplikace · 18. 12. 2026
- **Startovací obrazovka** pro desktop i iPhone, viz [záznam](docs/design-system/etapa-7-vstup.md):
  - statický start ještě před JavaScriptem;
  - rychlý start bez umělých 1,2 s;
  - odlišené stavy „Ověřuji přihlášení“ a „Načítám tvůj prostor“, po 4 s „trvá déle“ a po 12 s *Načíst znovu*;
  - chyba načtení s *Zkusit znovu* místo prázdného prostoru;
  - offline bez dat má vlastní stav a po připojení se načte samo;
  - offline lišta s časem dat, bez slibu uložení;
  - opraveno bliknutí přihlašovacího formuláře.
- **Kontrola:** `npm run test:boot` 19/19 (včetně barvy startu podle akcentu).
- **Přístup k účtu** v novém stylu, viz [záznam](docs/design-system/etapa-7-vstup.md):
  - přihlášení heslem i odkazem, registrace, zapomenuté a nové heslo;
  - chyby u polí česky a vysvětlení vypršelého odkazu;
  - odkaz e-mailem nezaloží účet pro neznámou adresu;
  - návrat na původní stránku po přihlášení z e-mailu;
  - pozvánka hlásí výsledek a neplatný token zmizí;
  - opraven starý přechod pod myší u tlačítek nového stylu.
- **Kontrola:** `npm run test:auth` 27/27, živě `check-auth-live.mjs` 16/16.
- **První spuštění** v novém stylu, viz [záznam](docs/design-system/etapa-7-vstup.md):
  - průvodce ve třech krocích (prostor a vzhled, e-maily, hotovo) jako dialog, na iPhonu spodní okno;
  - dokončení i přeskočení se ukládá do profilu (`onboarded_at`), takže se nevrací na jiném zařízení ani po smazání prohlížeče;
  - chyba uložení upozornění už neposune dál a nabídne *Zkusit znovu* i *Nechat na později*;
  - člen sdíleného prostoru nedostane pole pro přejmenování;
  - karta První kroky počítá jen vlastní obsah, ne ukázková data, a zobrazuje se 14 dní;
  - otevřený dialog skryje spodní mobilní lištu, která dřív překrývala jeho tlačítka.
- **Kontrola:** `npm run test:onboarding` 15/15.
- **Otevřené (návrh, nedělat bez rozhodnutí):** offline mezipaměť dat a blokování úprav offline.

### Etapa 9 · Přechod na nový vzhled (příprava) · 18. 12. 2026
- [Plán a inventura](docs/design-system/etapa-9-prechod.md), zatím bez mazání a zapínání.
- **Zjištění:**
  - Produkce nemá nastavený žádný `VITE_*_PILOT`; hash balíčků je shodný s buildem bez pilotů.
  - Nový vzhled tam má jen obal a navigace, start, přihlášení, první spuštění a Administrace.
  - Nastavení, Štítky, Koš, Rychlý seznam a Poznámky běží ve starém vzhledu.
- **Navrženo:**
  - zapínat po skupinách, od nastavení účtu, s nouzovým vypnutím;
  - 40 nepoužitých tříd v `atlas-shell.css` jako první úklid.
- **Hotovo · aktualizace PWA:**
  - otevřená aplikace se po nasazení už sama nenačte znovu;
  - nabídne lištu v novém stylu a rozepsaný text zůstane;
  - ani první instalace stránku nenačte znovu.
- **Kontrola:** `npm run test:pwa-update` 6/6.
- **Hotovo · oznámení a potvrzení** v novém stylu pro celou aplikaci beze změny API. Kontrola `npm run test:feedback` 6/6.
- **Hotovo · úklid** `atlas-shell.css`: −249 řádků nepoužitých tříd.
- **Hotovo · chybové obrazovky, zkratky, týdenní úklid a AI třídění** v novém stylu:
  - chyby vykreslení se nově zapisují do chybového logu;
  - týdenní úklid posílá úkoly do koše místo mazání a *Ponechat vše* ukáže jedno oznámení;
  - AI třídění doplňuje jen chybějící údaje.
- **Kontrola:** `test:feedback` 10/10, `test:cleanup` 6/6.
- **V produkci od 19. 12.:**
  - skupina 1: Vzhled, Profil, Doručování a Tým;
  - skupina 2: Prostor, Štítky a Koš;
  - nový detail úkolu z etapy 5.
- **Nouzové vypnutí:** `VITE_<SKUPINA>_PILOT=false` ve Vercelu.
- **Hotovo · AI pomocník v detailu úkolu** v novém stylu:
  - návrh se změní až po potvrzení;
  - nepřepíše popis a nezdvojí podúkoly;
  - AI jde přes `aiService`;
  - kontrola `test:task-assist` 11/11.

### Etapa 8 · Administrace · 18. 12. 2026

[Průběžný záznam](docs/design-system/etapa-8-administrace.md).
- **P0-16:** veřejně spustitelné databázové funkce, nasazeno.
- **Statistiky** podle předlohy ze skutečných dat prostoru: filtr projektu, vývoj úkolů za 7/14/30 dní s porovnáním, stav úkolů, *K řešení*, porovnání projektů, řešitelé, Rychlý seznam a přílohy ze skutečné tabulky `attachments`. Detaily mají hledání a CSV.
- **Oprava:** správce při přímém otevření `#admin` / `#admin-users` nebo po obnovení stránky skončil na přehledu. Přesměrování teď čeká na dokončené ověření.
- **Kontrola:** `npm run test:admin`, 45/45 na 320–1440 px.
- **Správa uživatelů:**
  - **Problém:** mazání účtu by kaskádou smazalo jeho úkoly a projekty i ve sdílených prostorech.
  - **Oprava:** smazat jde jen prázdný účet. Správce a vlastník prostoru jsou chránění. U účtu jsou vidět jeho prostory a role a jde je měnit. Funkční je i přidání do prostoru.
  - **Kontrola:** `npm run test:admin-users`, 30/30.
  - **Nasazeno:** Edge funkce `admin-users` je na produkci, živá kontrola prošla 26/26.
- **Technická administrace:**
  - **Problém:** chybové logy ukládaly celou adresu stránky, takže by do logu i exportu mohly dostat přihlašovací token nebo token pozvánky.
  - **Oprava:** z adres, zpráv a stacku logů mizí tokeny na klientu i na serveru. Export diagnostiky obsahuje jen počty a technický stav, žádné AI zadání ani texty. Hláška o latenci se ukáže jen při ručním testu.
  - **Kontrola:** `test:admin` 48/48.
  - **Nasazeno:** `client-error-log` je na produkci, živá kontrola prošla 11/11.

### Etapa 4 · Rychlý seznam

[Pilot Rychlého seznamu](docs/design-system/etapa-4-rychly-seznam.md) přidává chytré zadávání, vlastní sady, zkratky a kompaktní karty se zachováním původního převodu na úkol. Opraveno převzetí implicitního dotyku, zajištěna izolace zápisů podle prostoru. [Poznámky a Šablony](docs/design-system/etapa-4-poznamky-sablony.md) doplňují knihovnu, revizi, souvislosti, formátovaný výběr šablon a šablony úkolů v QuickAdd. Živé ověření obou sekcí 5/5 v odděleném testovacím prostoru. Etapa 4 je připravena jako pilot k integraci s navigací.

### Etapa 5 · Detail úkolu

[Pilot detailu](docs/design-system/etapa-5-detail.md) zachovává vstup `setTaskDetail(id)`. Migrace 20261219140000 je nasazená; přidává ukládané čekání a odhad práce, živé ověření 14/14.

Mazání projektů je sjednoceno s migrací 20261219150000: owner/admin, editor může upravovat a archivovat. Lokální SQL regresní kontrola prošla; živá kontrola je připravena k samostatnému schválení. Větev etapy 5 začlenila main včetně etap 7 a 8 a nového onboardingu. Úkoly, vizuál Projektů a AI chat zůstávají otevřené.

### Etapa 5 · Moje úkoly

[Seznam, tabulka a karty](docs/design-system/etapa-5-ukoly.md) jsou implementované ve vývojovém pilotu. Zahrnují hlavní úkol, týdenní souhrn, filtry podle odhadu a osoby, uložení rozložení pro prostor a hromadné změny. Produkční aktivace čeká na schválení. Další částí etapy jsou Projekty a projektový AI chat.

### Etapa 5 · Projekty

[Přehled, detail a Kanban](docs/design-system/etapa-5-projekty.md) používají stávající projektové odkazy, úkoly a poznámky. Vývojový pilot se zapíná pro sestavení pomocí `VITE_PROJECTS_PILOT=true`. Před vydáním zbývá kontrola zápisů po obnovení stránky na skutečném účtu a dotykového přesunu na iPhonu.

### Etapa 5 · Projektový AI chat

[Asistent v detailu projektu](docs/design-system/etapa-5-projektovy-chat.md) je součástí pilotu Projektů. Pro uchování vláken a odkazů po obnovení je připravena migrace `20261219170000_project_chat_threads.sql`. Před vydáním ověřit migraci a sdílení historie v cílovém prostředí i skutečné volání AI. Navigace zůstává beze změny.

### Etapa 5 · Integrace a regresní kontrola · 19. 12. 2026

[Integrační větev](docs/design-system/etapa-5-integrace.md) `claude/etapa5-integrace` spojuje etapu 5 s main.
- **Opravy:** opravuje návrat na původní chatový panel a opakované uložení zpráv. Testy už nezávisí na `.env`.
- **Kontroly:** přibyla `test:etapa5` se 14 scénáři. Migraci chatu ověřil izolovaný Postgres. Prošly všechny kontroly.
- **Stav 19. 12.:** sloučeno do main, migrace `20261219170000` aplikovaná, detail úkolu zapnutý v produkci. Zbývá zapnout Úkoly a Projekty, otestovat živé volání AI a fyzický iPhone.

### Etapa 6 · Plán

[Časová osa a agenda](docs/design-system/etapa-6-plan.md) jsou ve vývojovém pilotu. Osobní rozvrh, rezervace a vyrovnání kapacity vyžadují migraci 20261219180000. Před zapnutím v produkci ověřit skutečný přístup přes API a dotykovou práci v Safari. Týdenní revize a Přehled navazují samostatně.

### Etapa 6 · Týdenní revize

[Pilot revize](docs/design-system/etapa-6-tydenni-revize.md) je dostupný přes stávající událost otevření úklidu. Přidává filtrovanou frontu, vratnou místní historii, odhad kapacity a tři návrhy priorit. Před nasazením ověřit živou AI, osobní rozvrh a iOS Safari. Dalším celkem etapy 6 je Přehled.

### Etapa 6 · Přehled

[Pilot Přehledu](docs/design-system/etapa-6-prehled.md) používá osobní plán, stávající mutace úkolů a společné statistiky. Před zapnutím v produkci ověřit dostupnost osobního plánu a skutečný průchod mezi Přehledem a Plánem pro stejný účet a prostor.

### Etapa 6 · Integrace · 19. 12. 2026

[Integrační větev](docs/design-system/etapa-6-integrace.md) `claude/etapa6-integrace` spojuje Plán, Týdenní revizi, Přehled a vizuální audity s main. Prošly všechny kontroly včetně RLS testu osobního plánu. Zbývá aplikovat migraci `20261219180000`, zapnout piloty a vyzkoušet je na iPhonu.

### Nové logo a ikony · 19. 12. 2026

[Brand kit Z1.1](docs/design-system/brand-kit-plan.md): nový znak a nápis `zentero` v levém panelu, na startovací obrazovce a na přihlášení (s claimem). Dále favicona, ikony plochy (iOS, PWA, Android maskable), bílý znak pro notifikace, barvy systémové lišty a sdílecí karta. Zbývá ověřit ikonu na iPhonu po novém přidání na plochu.

### Verze 2.2.0–2.3.3 · 19.–20. 12. 2026

Od verze 2.2.0 má každá větší změna novou verzi a záznam v okně „Co je nového“ (`src/releaseNotes.js`, `src/boot/WhatsNew.jsx`, Nastavení › Aplikace). Podrobnosti jsou v [přechodu na nový vzhled](docs/design-system/etapa-9-prechod.md), oddíly 3k–3o.

- **2.2.0:** detail úkolu, projekt a nastavení podle návrhů. Nové karty a řádky úkolů.
- **2.2.1:** úspornější štítky v detailu a vizuální načítání (`PageLoading`).
- **2.2.2:** stavová lišta iOS `default` místo `black-translucent`, což odstranilo rozmazaný pruh nahoře v PWA (vyžaduje nové přidání na plochu). Plnější karty.
- **2.2.3:** spodní lišta v PWA kousek nad čárou Home. Ověřeno na iPhonu.
- **2.3.0:** na telefonu filtry v jednom řádku (segmentové pilulky) a menší hero v Úkolech i na Přehledu.
- **2.3.1:** správné popisky termínů v rychlém zadání (PR #13).
- **2.3.2:** Projekty a Nastavení na telefonu podle návrhu.
- **2.3.3:** spodní lišta v PWA o 6 px výš.
- Diagnostika rozměrů obrazovky v Nastavení › Aplikace pro ladění PWA.


### Verze 2.4.0 · Přehled v přípravě

- Mobilní ovládání v záhlaví a u seznamu úkolů, jemný vypínatelný vzor pozadí, neutrální tmavé formuláře. Stávající statistiky zachovány.
- Můj den s filtrováním výběru a doplněním práce do kapacity. Automatický výběr respektuje uzamčení, existující plánované dny, vyřazení pro dnešek a odhady.
- Rychlé volby termínu v editoru Přehledu používají stejnou obsluhu připomínek jako kalendář.
- Aktivní projekty v postranním panelu využívají stávající projektové motivy a piktogramy i při sbaleném panelu.
- Kontroly: `test:dashboard`, `test:shell`, `dayCapacity.test.js`, lint, Vitest a build.

### Verze 2.5.0 · Sjednocení Projektů s HTML náhledem

- Rozložení přehledu, hlavičky detailu, tabulky úkolů, Kanbanu a poznámek podle návrhu `scratch/zentero-projekty/preview.html`.
- Na telefonu průběh projektu zůstává viditelný i v Kanbanu; navigace sloupců je nad záložkami.
- Projektový zápisník má rychlé zadání názvu, oddělený výběr rozsahu a karty s vazbou na úkol nebo projekt.
- Ověření v prohlížeči přes `test:projects`, včetně režimu jen pro čtení, přesouvání, mobilu a původního obalu. Živý zápis a fyzický iPhone nebyly v rámci této úpravy testovány.

### Verze 2.5.1 · Interakce a čitelnost projektových úkolů

- Ovládání štítků, termínu a odhadu otevírá přímo odpovídající editor v detailu úkolu. Kanban zachovává přesouvání myší i dotykem.
- Štítky mají vlastní barvy a mezery, vybrané řádky v nabídkách samostatné obrysy.
- Nativní kalendář je dostupný z piktogramu při zadávání i úpravě termínu. Prohlížečový test ověřuje vyvolání nativního výběru a otevření příslušného detailu.

- **2.5.2:** Zachování aktivní záložky detailu projektu pro daného uživatele a pracovní prostor v průběhu relace prohlížeče.

### Verze 2.6.0 · Moje úkoly v Přehledu

- Fluidní panel podle `zentero-fluid-044.html`: animovaná aktivní záložka, adaptivní počítadla, společný obrys s řazením a filtry na široké ploše, ikonové akce v záhlaví na úzké ploše.
- Opravená dědičnost pevné šířky ikonových tlačítek na interaktivních metadatech karet úkolů. Dlouhé názvy projektů zůstávají na jednom řádku, ostatní metadata se přirozeně zalamují.
- Prohlížečový regresní test ověřuje rozměry karet s dlouhými názvy a polohu akcí a posuvného indikátoru v různých šířkách.

### Verze 2.7.0 · Poznámky podle schváleného náhledu (příprava)

- Třísloupcová galerie s původními motivy obálek, kontrolními seznamy a mobilní policí připnutých poznámek.
- Soustředěný detail s vlastnostmi, historií, asistentem a přehledem navázaných položek. Zachován blokový editor a jeho ukládání.
- Nové modály pro filtry, přehled, vlastnosti, revize, souvislosti a vzhled. Osobní obálky, revize, priorita a historie mají původní lokální rozsah uživatele a prostoru.
- Ověření v izolovaném prohlížeči pomocí `test:notes` bez produkčních zápisů.

### Verze 2.8.1 · Vizuální doladění ovládání Přehledu

- Rychlé zadávání používá jediný stav zaostření. Modály Nový/Upravit úkol, Rozdělit zadání a Plán dne mají samostatně posuvný obsah a kompaktní záhlaví a patičku.
- Kruh kapacity, stavové indikátory a štítky priorit jsou čitelné i v tmavém režimu. Vnořené nabídky termínu, projektu a štítků se otevírají mimo posuvný obsah editoru.

### Verze 2.9.0 · Rychlý seznam

- Vizuální sjednocení seznamu a modálů s původním náhledem. Rychlé přidání zpřístupňuje všechny podporované vlastnosti položky a náhled chytrého zápisu.
- Dvoufázový převod na úkol má nově výběr projektu, řešitele, stavu a odhadu. Opakování po částečném selhání nadále dokončí archivaci bez duplicitního úkolu.

### Verze 3.13.0 · Lidé a firmy

- Navazující lokální úprava přidává vlastní rastrové piktogramy prostoru, projektu, kontaktu, štítku a poznámky. Přímé vazby adresáře jsou viditelné v úkolu i projektu. Před nasazením aplikovat migraci `20261227203000_contact_icons.sql`. Test synchronizace používá oddělené mobilní a desktopové relace se společným testovacím serverem.

- Produkce 3.13.0 s migrací adresáře ověřena. Samostatný návrh vzhledu odděluje kategorie Doporučení, zarovnává volnou kapacitu a zpřehledňuje statistiky a úkoly kontaktu.

- Adresář ve Štítcích a v detailu úkolu, vazby na úkoly a poznámky, odvozené projekty a agenda schůzky. Převod zachová zdrojový štítek. Poslední zápis lze v otevřeném adresáři vrátit při shodě revize.
- Před vydáním je potřeba migrace `20261227184837_workspace_directory.sql`. Návrat přes předchozí frontend ponechá data adresáře v databázi. Ověření přes `npm run test:databaze` a `npm run test:tags`.

### Verze 3.12.0 · České tvary a fráze v našeptávání

- Našeptávání využívá běžné české koncovky a opakované dvou- až tříslovné fráze z otevřených i dokončených úkolů. Ruční nastavení a přesné shody mají přednost. Samotné tvary slov potřebují pro nový návrh projektu shodu alespoň tří úkolů, štítky a kroky alespoň dva příklady stejné fráze.
- Lokální porovnání 272 úkolů proti verzi 3.11 zvýšilo správné návrhy projektu z 97 na 109. Chybných přibyly tři (14 → 17). U štítků byly výsledky stejné (5 správných z 85 návrhů).
- Pro zopakování použij `node scripts/compare-entry-history.mjs CESTA_K_ZALOZE`. Porovnání používá dříve založené úkoly z jednoho prostoru a vypisuje jen souhrny. Záloha obsahuje konečný stav úkolů, proto jde o retrospektivní srovnání, ne o rekonstrukci původních voleb při založení.

### Verze 3.11.0 · Našeptávání v okně Nový úkol

- Název nabídne existující projekt, štítky a opakované kroky. Osobní historie vychází až z 12 podobných vlastních úkolů z prostoru. Doporučená hodnota musí mít většinu a alespoň dva výskyty. Otevřenou duplicitu lze zkontrolovat i přeskočit.
- Pravidla a šablony se štítky používají stávající lokální předvolby uživatele a prostoru. V nastavení prostoru lze pravidla přidávat, upravovat a mazat nebo našeptávání vypnout.
- Volitelný kontext AI je ve výchozím stavu vypnutý. Při ručním vyžádání návrhu nebo kroků může do stávajícího požadavku připojit názvy, štítky a kroky až tří vlastních dokončených úkolů vybraného povoleného projektu. Bez změny databáze a Edge funkcí.
- Izolovaná kontrola celého postupu v prohlížeči přes `npm run test:entry`. Produkční nasazení čeká na schválení.

### Verze 3.10.0 · Doporučení v Přehledu a návrh rozvrhu

- Čtyři záložky oddělují linky. V návrhu týdne odlišuje vlajka termín odevzdání a hodiny odhad práce.
- Jedna sekce Doporučení v Přehledu. Dnes ukazuje nejvýše tři priority a vysvětlení, Vytížení shrnuje dostupný čas i přetížené dny. Při přetížení dostane přednost návrh přesunu. V pátek se jinak otevře Příští týden s upravitelným návrhem od pondělí do neděle. Do osobního plánu se uloží až potvrzený výběr.
- K revizi zahrnuje tři přesuny na pozdější den v posledních 50 změnách plánu, rozpracování nejméně sedm dní a čekání od tří dní. Po potvrzeném připomenutí se čeká další tři dny. Pro délku stavu se používá posledních 500 změn stavů v prostoru, případně datum poslední úpravy. Jednotlivé položky lze skrýt do dalšího pražského dne. Příprava zprávy vyžaduje ruční volbu a respektuje nastavení AI. Nic se neodesílá automaticky.
- Kontroly doporučení v prohlížeči spouští `npm run test:advice` s pevným pátkem a izolovanými daty. Testy Přehledu zahrnují souběžnou změnu kapacity, vrácení přesunu a režim čtenáře.

- Přehled kontroluje dnešek a šest dalších dní. U přetížení ukáže možné přesuny do volné kapacity do čtyř týdnů od dneška včetně dřívějšího dne, pokud odklad není možný. Zohledňuje výjimky, rezervace a dnešní dokončenou práci. Práci bez odhadu počítá orientačně jako 30 minut. Úkol musí být naplánovaný, ve stavu K řešení, s odhadem, bez zámku a bez pevného času. Termín se nemění.
- Nabídku lze přepnout na jiný den nebo úkol, skrýt v dané kartě prohlížeče do změny vytížení, otevřít Plán a po potvrzení přesun krátce vrátit. Přesun i vrácení používají kontrolu revize z migrace 3.10. Výpočet běží lokálně v Přehledu. Testy pokrývají také přístup pouze pro čtení a souběžnou změnu rozvrhu.

- V Plánu při návrhu rozvrhu počítej i s rezervacemi a již zařazenými úkoly bez odhadu (30 minut). Při shodném termínu a prioritě řaď podle počtu přesunů na pozdější den v posledních 50 soukromých událostech. Při výpadku historie pokračuj bez ní.
- Náhled po dnech ukazuje volnou kapacitu pro aktuální výběr a důvody vynechání. Při potvrzení ověřuje [nová funkce](supabase/migrations/20261227140911_schedule_proposal.sql) revizi celého osobního Plánu a provede zápis v jedné transakci. Samostatné úpravy používají dál původní RPC. Migrace ověřena na produkci 27. 12. 2026. Návrat na 3.9 funkci nevyužívá.

### Verze 3.9.0 · Historie a ukládání Plánu

- Osobní historie zobrazuje posledních 50 změn rozvrhu, kapacity a pracovních dnů. U úkolů dohledává aktuální názvy. Historie úkolu v nabídce Možnosti zobrazuje stav, prioritu, termín a odhad podle přístupu ke sdílenému úkolu. Staré změny se zpětně nedopočítávají.
- RPC `patch_work_plan` zamkne řádek, ověří původní hodnoty upravených položek a zapíše dávku v jedné transakci. Shodné opakování nic nepřidá. Odlišný souběžný zápis stejné položky vrátí PT409. Konflikt nevrací zpět již uložená pole sdíleného úkolu. Klient odesílá rozdíly, PostgreSQL nadále ukládá plán jako JSONB.
- Nasazení po schválení začíná zálohou a [migrací](supabase/migrations/20261227133930_plan_history.sql), potom frontend. Edge funkce beze změny. Návrat na 3.8 zachová tabulky, historii i původní zápis s revizí. Při chybě triggeru lze správcem po schválení dočasně vypnout příslušný trigger `journal_plan` nebo `journal_task` bez smazání dat. Během vypnutí nové záznamy nevzniknou.
- Kontroly nad izolovanými daty pokrývají dvě pracovní prostředí, vlastníka, člena a čtenáře (`npm run test:databaze`), změny i vrácení plánu (`npm test`) a zobrazení historie (`npm run test:plan`, `npm run test:task-detail`).

### Verze 3.8.0 · Přesun úkolů z Přehledu

- Sekce nedokončených úkolů z minulých dnů nabízí přesun na dnes, na nejbližší den s volnou kapacitou v příštích čtyřech týdnech nebo do zásobníku. Mění se pouze osobní plán. Zamčený den se upravuje v Plánu.

### Verze 3.7.0 · Rychlý seznam do Plánu

- Při převodu lze vybrat osobní den práce a ověřit kapacitu. Původní položka se archivuje až po uložení úkolu i plánu. Po výpadku převod naváže na uložený úkol.

### Verze 3.6.0 · E-maily Zentero

- Kruhová statistika v denním přehledu má vlastní PNG vložené do zprávy. Stejné počty zůstávají i v boxech a v textové verzi. Ověřit doručený e-mail v tmavém režimu Gmailu na iPhonu.

- Denní přehled ve variantě A má stav vlevo, termín vpravo, ikonu projektu, popis a legendu. Před aktualizací daily-reminders ověřit dostupnost mail-dg-*.png. Návrat přes zálohu verze 33.

- Pro tmavý režim Gmailu na iOS chráníme bílý text v záhlaví všech pěti šablon před převrácením barev. Ověřit přímo na telefonu s načtenými obrázky.

- Patička A pro denní přehled a připomínky má vlevo logo a vpravo nastavení. Přehled odkazuje přímo na úkoly, připomínky zachovávají tlačítka jednotlivých úkolů. Patičky Auth mají jen bezpečnostní informace a logo.

- Sdílené záhlaví a patička pro oba druhy připomínek, registraci, přihlášení a obnovu hesla. Před nasazením zálohovat šablony Auth a obě verze Edge funkcí pro případ návratu.

- Připravená šablona pro `daily-reminders` používá vlny z Přehledu, tři počty podle termínu a odkazy na úkoly. Náhled najdeš v Nastavení → Upozornění.
- Při vydání nejprve zpřístupnit obrázky `digest-*.png` a `mail-*.png` na webu. Návrat umožní předchozí verze funkce. Datový model i plán doručování jsou stejné.

### Verze 3.5.0 · Nové Moje úkoly

- **Skládání stránky:** `src/pages/tasks/board.js` spojuje úkoly s osobním plánem. Den práce z Plánu má přednost před termínem, skupiny jdou podle dne, stavu, projektu nebo priority. Časy dneška počítá stejný `dayFlow` jako Plán.
- **Plánování mimo Plán:** `usePlanner.js` ukládá změny dne postupně za sebou a umí je vrátit. Stránka i detail úkolu si uloženou verzi předávají. Bez migrace.
- **Zobrazení:** seznam (na širokém okně s náhledem vedle), karty, nástěnka přes `@dnd-kit` a tabulka s řazením v záhlaví. Uložené pohledy a pořadí sloupců ze starší verze se převezmou.
- **Detail:** `TaskOverview.jsx` sdílí stav a dlaždice mezi rychlým oknem a celým detailem. Ten má záložky Úkol, Poznámky a Více.
- **Řazení:** Plán nově dává vysokou prioritu před termín. Stav „To do“ se jmenuje „K řešení“.
- **Odpadlo:** týdenní proužek, ruční Hlavní úkol a samostatné okno Soustředění na stránce úkolů.

### Verze 3.4.0 · Nový Plán s časovou osou

- **Den:** `src/pages/plan/DayFlow.jsx` kreslí osu dne. `dayFlow` v `model.js` skládá úkoly podle ručního pořadí a odhadů, obtéká pevné začátky a neplánuje do hodin, které už uplynuly. Úkol bez odhadu zabere na ose 30 minut, do kapacity se nepočítá.
- **Nedokončené z minula:** úkol z minulého dne bez termínu dřív z Plánu zmizel. Teď ho panel nabídne přesunout na dnes, nebo rozložit do volné kapacity.
- **Uložení:** osobní plán má u úkolu navíc `order` a `at` (minuty od půlnoci) a pro celý plán `start`. Bez migrace. Starší verze aplikace pole nezná a při uložení plánu je odstraní.
- **Přetažení** se uloží hned a jde vrátit, okno s potvrzením odpadlo. Překročená kapacita zůstává vidět.
- **Období:** 30 dní nahradily 4 týdny, týdny jsou pod sebou místo posouvání do strany.

### Verze 3.3.0 · Jednotný kalendář a společná upozornění

- **Kalendář:** `src/design/Calendar.jsx` (`Calendar`, `DateField`) nahradil systémový výběr data na všech místech. Na počítači se otevře u pole, na telefonu ve stejném okně jako ostatní výběry. Ovládá se i šipkami. Test hlídá, že se `type="date"` do aplikace nevrátí. Čas připomínky zůstává systémový.
- **Upozornění:** přečtené, odložené, vyřízené a ztlumené se ukládá přes `user_preferences` (klíč `notifications:<prostor>`), u každého upozornění platí poslední akce. Bez migrace.
- **Vlastní datum a Vrátit:** posunutí na libovolný den, odložení na vlastní den v 8:00 a vrácení z hlášky. U opakovaného úkolu se dokončení nevrací, protože už založilo další.
- **Úklid Poznámek:** odstraněné nedosažitelné staré obrazovky (panel vlastností, mřížka, postranní seznam), přes 1 000 řádků.

### Verze 3.2.0 · Upozornění, nabídka Více a piktogramy

- **Piktogramy projektů:** mutace projektu piktogram zahazovaly, takže zůstal jen v zařízení. Nově se ukládá do `projects.icon` a dřívější místní volby jednou přenese `src/sync/projectIcons.js`. Sdílený `ProjectGlyph` je i v Upozornění, poznámce, filtrech a výběrech projektu.
- **Upozornění:** detail bez duplicitního pruhu, jedna hlavní akce a stejně velké dlaždice. Na telefonu je to celá stránka se šipkou zpět.
- **Více:** `MoreSheet.jsx`, skupiny určuje `moreTargets` v `src/navigation/model.js`. Posouvá se jen obsah nad spodní lištou.
- **Kontrola:** `npm run test:upozorneni`, běží i v CI. Databáze ani Edge funkce se nemění.

### Verze 3.1.0 · Obnova databáze, přílohy a přesnější připomínky

- **Popis databáze:** `supabase/schema/zaklad.sql` je struktura produkce bez dat. `npm run test:databaze` ji postaví v paměti a ověří pravidla přístupu, běží i v CI.
- **Záloha:** `npm run zaloha` uloží databázi do soukromé složky a hned vyzkouší obnovu. Postup je v `docs/OBNOVA-DATABAZE.md`.
- **Přílohy:** chybělo právo číst soubory, proto nešly otevřít a po smazání zůstávaly v úložišti. Opravuje migrace `20261224120000_attachment_read_policy.sql`.
- **Připomínky:** plánovač `supabase/planovac.sql` je kontroluje každých 5 minut, souhrn běží zvlášť jednou za hodinu.
- **Před vydáním:** záloha, migrace `20261224120000` a `20261224130000`, funkce `task-reminders` a `push-notify`, plánovač, frontend.

### Verze 3.0.0 · Stejné nastavení všude

- **Synchronizace nastavení:** `src/sync/` slučuje místní nastavení s tabulkou `user_preferences` po položkách proti poslednímu společnému stavu. Obrazovky dál čtou ze zařízení, takže start ani práce bez signálu nezpomalí. V zařízení zůstává rozvržení (seznam, karty, tabulka), historie verzí poznámek, naposledy otevřené a běžící časovač.
- **Připomínky:** `task-reminders` a `push-notify` doženou zmeškané až 12 hodin zpět.
- **Denní souhrn:** `daily-reminders` a `push-notify` s parametrem `hourly=1` respektují zvolenou hodinu a pošlou souhrn nejvýš jednou denně. Bez parametru se chovají jako dřív.
- **Měsíční opakování:** sloupec `tasks.recurrence_day` drží původní den, jen když ho kratší měsíc zkrátil. Ručně změněný termín má přednost. Bez sloupce se úkol uloží, jen si den nepamatuje.
- **Před vydáním:** migrace `20261223120000_user_preferences.sql` a `20261223130000_task_recurrence_day.sql`, nasazení tří funkcí a hodinový plánovač. Bez migrace se synchronizace sama vypne a volba času se neukáže.

### Verze 2.21.0 · AI modely, písma a ochrana stránky

- **AI:** seznam modelů i čtení odpovědí je v `_shared/aiModels.ts`. Test hlídá, že se nepoužívá vyřazený model. Každé volání má časový limit a useknutou nebo odmítnutou odpověď zkusí další model. Projeví se až po nasazení funkcí `ai-daily-plan`, `ai-project-planner`, `ai-task-assist`, `gemini-project-chat` a `gemini-task-optimize`, frontend na nich nezávisí.
- **Písma:** JetBrains Mono je přibalené, Satoshi se stáhne jen při použití nebo v ukázce písem, Google Fonts zrušené.
- **CSP** je vynucené (`vercel.json`), kontrola `npm run test:csp` běží nad produkčním buildem i v CI.
- **Vývojové balíčky** aktualizované v rámci stávajících hlavních verzí.

### Verze 2.20.0 · Úklid starých obrazovek

- **Jedna podoba každé obrazovky:** pryč jsou původní Přehled, Úkoly, Projekty, Plán, týdenní úklid, Koš, Štítky, sekce Nastavení, starý detail úkolu, Poznámky a Rychlý seznam i starý obal. S nimi přes 12 000 řádků kódu a styly, které už nic nepoužívalo.
- **Přepínače zrušené:** proměnné `VITE_*_PILOT` a parametry `?nav=0`, `?tasks=0` a podobné už nic nedělají. Nouzový návrat je předchozí nasazení ve Vercelu, ne přepínač. Zmínky o pilotech v dřívějších záznamech jsou historie.
- **Kontroly:** části testující starou podobu odstraněny, opuštění prostoru a režim jen ke čtení se ověřují v nové.

### Verze 2.19.0 · Funguje i bez signálu

- **Fronta změn:** `src/offline/outbox.js` drží neodeslané úpravy úkolů, štítků a Rychlého seznamu v zařízení podle účtu a prostoru, slučuje je a po připojení odešle popořadě. Stažená data je nepřepíšou. Změnu, kterou server odmítne, aplikace ohlásí. Při úpravě téhož pole na dvou zařízeních platí ta, která dorazí později. Pořadí přetažením, projekty, štítky samotné a přílohy dál potřebují připojení.
- **Načítání bez stropu:** `src/services/fetchAllRows.js` stránkuje po 1 000 řádcích, štítky úkolů se čtou po dávkách. Výpadek části dat už neukáže prázdný seznam.
- **Upozornění:** klepnutí předá odkaz i běžící aplikaci (`notificationLink.js`, `useTaskLink.js`).
- **Opakování:** další termín je vždy po dnešku. Měsíční opakování z 31. si po kratším měsíci původní den nepamatuje, vyžaduje nový sloupec v databázi.
- **Revize:** i po termínu, bez termínu a čekající déle než týden.
- **Poznámky:** asistent volá `ai-task-assist` místo ukázkových textů.
- **CI:** hlavní cesty v prohlížeči u každého PR. Další etapy: `docs/superpowers/specs/2026-12-22-dalsi-etapy.md`.

### Verze 2.18.0 · Spolehlivost, hlášky a Nastavení

- **Start z posledního stavu:** `src/boot/offlineStart.js` drží v IndexedDB poslední načtený stav jednoho prostoru pro přihlášený účet. Zobrazí se hned, čerstvá data se dotáhnou na pozadí a nepřepíšou změnu provedenou mezitím. Výpadek sítě už neznamená odhlášení, odhlášení kopii smaže. Bez internetu jde dál jen číst.
- **Kratší načítání:** profil, prostory a data běží souběžně, ukázková data se zjišťují jen v prázdném prostoru. HTML se bere z uložené verze bez čekání na síť. Hlavní balíček 1 004 → 750 kB.
- **Hlášky:** jedna fronta (`src/feedback/toastQueue.js`), zavření, „Vrátit“ u mazání a dokončení, česky i u chyb AI (`src/utils/aiErrors.js`). Potvrzovací okno má otázku v nadpisu.
- **Nastavení:** jednotné záhlaví sekcí, nová `AppSettings.jsx`, ruční kontrola aktualizace, odstraněné volby bez účinku. Čas denního souhrnu server zatím nepoužívá, proto není v nabídce.
- Kontrola `npm run test:offline`. Šest dříve selhávajících prohlížečových kontrol odpovídá dnešním obrazovkám. Bez změny databáze a Edge funkcí.

### Verze 2.17.0 · Nový editor poznámek

- ✅ Editor je postavený na Tiptapu a dál ukládá HTML ve stejné podobě (úkolové body, zvýrazněné bloky, odkazy na poznámky, zarovnání). Schéma je v `noteSchema.js`, převody a čištění v `noteContent.js`.
- ✅ Otevření poznámky nic nezapisuje. Při první úpravě se původní podoba uloží do historie verzí a nevytlačí ji novější záznamy.
- ✅ Lišta ukazuje zapnuté styly, nabídka „/“, zkratky Markdownu, tabulky, čištění vloženého textu, úprava HTML s upozorněním na odstraněné značky, stažení HTML a Markdownu.
- Historie verzí je dál jen v prohlížeči daného zařízení. Bez změny databáze a Edge funkcí. Klávesnice a gesta na fyzickém iPhonu zatím neověřeny.

### Verze 2.16.0 · Rychlý seznam a Poznámky

- **Rychlý seznam:** nové záhlaví s vystupujícím polem pro zápis, skupiny podle termínu (`groupByDue`), souhrn rozpoznaných hodnot (`captureSummary`) a plocha posunutí, která lícuje s kartou. Dokončí se až po 72 px.
- **Knihovna poznámek:** karty s barevným záhlavím, stavem, projektem a postupem checklistu; záložky Vše, Připnuté, K revizi, Archiv.
- **Detail poznámky:** stejný okraj jako ostatní stránky, od 1100 px panel vlastností `NoteSide.jsx`, užší displej má vlastnosti pod názvem. Ukládání, koncepty a řešení střetu verzí beze změny.
- Bez změny databáze a Edge funkcí. Editor a práce s HTML následují ve verzi 2.17.0. Gesta na fyzickém iPhonu zatím neověřena.

### Verze 2.15.0 · Jednotné stránky

- **Okna Přehledu a týdenní revize** běží na společném `Dialog`. Vlastní vrstvy, hlavičky a patičky ve stylech stránek jsou odstraněné. Tlačítka formuláře dává do pevné patičky okna `WindowActions`.
- **Společná pole úkolu:** `src/components/tasks/TaskFields.jsx` (název, mřížka vlastností, podúkoly) používá Nový úkol, Upravit úkol i Převést na úkol. Převod předá i připomínku, opakování, štítky a stav Čekám.
- **Jedna řada velikostí:** `--zf-1` až `--zf-7` (11/13/14/16/18/22/28 px) a `--zr-1` až `--zr-4`, `--zr-full` (8/12/16/26 px, kapsle) v `src/styles/tokens.css`. Výjimky: drobnosti do 6 px, popisky do 10 px a velká čísla nad 34 px.
- **Zavření tažením dolů** na telefonu: `src/design/sheetDrag.js`. Odposunutý obsah a otevřená klávesnice mají přednost.
- Bez změny databáze a Edge funkcí. Tažení, klávesnice a bezpečná oblast na fyzickém iPhonu zatím neověřeny.

### Verze 2.14.0 · Jednotná okna

- **Jeden základ:** každé okno je `Dialog` ze `src/design/Controls.jsx`, vzhled má celý v `src/design/windows.css` (tvar, okraje, materiál podle Vzhledu). `DetailSheet` a `BottomSheet` jsou jen obaly, přepisy vzhledu oken ve stylech stránek jsou odstraněné.
- **Bez vrstvení:** `Dialog` uvnitř `Dialogu` i `Select` na telefonu se ukáže jako další stránka téhož okna se šipkou zpět. Výjimkou je potvrzení nevratné akce.
- **Společné výběry:** `src/design/Choices.jsx` (`ChoiceList`, `ChoiceTiles`, `PickerRow`, `ActionList`) a `src/components/pickers/` (stav, priorita, termín, projekt, opakování, připomínka, odhad) se stejnými piktogramy v detailu, Novém úkolu, Rychlém seznamu i filtrech.
- **Nový úkol:** jedno kompaktní okno i pro Přehled, čtyři hlavní vlastnosti v zarovnané mřížce, ostatní (nově i odhad a opakování) pod „Další možnosti“. AI doplní jen prázdná pole, návrh je čárkovaný a jde zrušit (`src/components/quickadd/aiFill.js`). Používá stávající akci `draft_task`.
- **Rychlejší zápis:** název v okně rozpozná datum, čas, prioritu, projekt i štítek (`parseSmartTaskInput`), ručně zvolený termín má přednost. „Založit a další“ ponechá projekt. Stav Čekám se zeptá na koho, Odložit umí vlastní datum.
- Bez změny databáze a Edge funkcí. Ověření: `npm run test:okna` (tvar při 320/393/1280 px, dotykové plochy, přetečení a kontrast ve všech materiálech a obou režimech). Návrh: [jednotná okna](docs/superpowers/specs/2026-12-22-jednotna-okna-design.md).

### Verze 2.13.0 · Jednotný vzhled a nová spodní lišta

- Společný okraj karet na telefonu 12 px (`--page-pad-x`) podle Přehledu na všech stránkách.
- Jediný zdroj zvolené barvy v `src/design/themeOptions.js` (`accentVars`); starší `--accent*` i nové `--zt-action` mají stejnou hodnotu, hlavní plochy používají `--hero-*`. Barvy stavů, priorit, projektů, poznámek a zvolené obálky se nemění.
- Jeden grafitový podklad tmavého režimu; `data-theme` na `<html>` zapíná tmavé styly i mimo `DesignRoot` (hledání).
- Mobilní lišta jako skleněný pás bez kapsle, materiál a číslovky (`navBadges`) podle Vzhled › Spodní lišta s náhledem `DockSample.jsx` (`src/shell/MobileDock.jsx`): řádek 44 px + `max(16px, safe-area)`, jeden posuvný ukazatel, vlastní piktogramy v `src/shell/navGlyphs.js`, skrytí při klávesnici (`useKeyboardOpen.js`). Kontrola `npm run test:lista`. Počítač má dál původní ikony.
- Bez změny databáze a Edge funkcí. Ověření: `npm run test:vzhled` (okraje při 320/390/430 px, barvy a okna v obou režimech) a `src/design/palette.test.js`.

### Verze 2.12.0 · Nic se neztratí

- **Neodeslané úkoly:** nový úkol z rychlého přidání i další opakování se před odesláním uloží do zařízení (`src/utils/unsavedTasks.js`), po potvrzení serverem se smaže. Lišta `UnsavedTasksBar` nabízí odeslání a zahození, po každém načtení dat se odeslání zkusí samo. Opakovaný pokus používá stejné ID, úkol se nezdvojí.
- **Tichá obnova:** `useForegroundRefresh` a `refreshSilently` načtou data po návratu do aplikace a po připojení. Data stažená během jiné změny se zahodí a načtou znovu (`src/utils/dataActivity.js`).
- **Poznámky na dvou zařízeních:** `saveNoteDB` zapisuje jen nad verzí, ze které úprava vyšla. Změny různých polí se sloučí, při střetu rozhodne uživatel (`ConflictDialog`).
- **Chyby spojení** jsou česky a říkají, co se neuložilo.
- Bez změny databáze a Edge funkcí. Ověření: `npm run test:ukladani` (10 scénářů v prohlížeči na smyšlených datech).
- **Mimo rozsah:** úpravy existujících úkolů bez signálu a data dostupná po startu offline.

### Verze 2.11.0 · Plán v2

- Plán podle schváleného náhledu: týdenní deska se zásobníkem na počítači, denní rozvrh na mobilu, doplnění dne podle volné kapacity, hromadný odhad a plánování, volitelné pracovní dny. Bez migrace, pracovní dny se ukládají do stávajícího osobního plánu. Viz [etapa 6 · Plán](docs/design-system/etapa-6-plan.md). Otevřená zůstává kontrola na fyzickém iPhonu.

### Verze 2.10.0 · Navigace

- Schválená varianta C v postranním panelu, varianta A jako kompaktní ikonová glass lišta na mobilu (46 px, dotykové cíle 44 px). Bezpečný okraj PWA se přesouvá před plovoucí lištu, kořen PWA zůstává neprůhledný.

- Návrh detailu projektu upravuje ukazatel dokončení a přesouvá související kontakty pod navigaci projektu.

- Další návrh přesouvá kontakty pod obsah aktuální záložky a používá kulaté značky.

- Detail projektu sjednocuje kontakty do karty s rolí a barevnou kulatou ikonou. Dokončení ukazuje počet a procenta na jednom řádku.

- 3.14.1 · Kompaktní řazení, skrytí prázdných polí na telefonu, upozornění na zpoždění, sbalitelné kontakty a ikony v Rychlém seznamu.

### Verze 3.15.0 · Kontakty a zdraví projektů

- Formulář úkolu navrhuje kontakty podle názvu, aliasů a souvisejících projektů a štítků. Potvrzenou vazbu ukládá až po uložení úkolu.
- Přehled seskupuje čekání a vyhodnocuje zpoždění, odklady a další krok. Hranice nečinnosti je 14 dní.
- Podklady na schůzku vybírají otázky a poslední změny stavu. Návrhy přiřazení ve Štítcích zahrnují kontrolu duplicit a předvybraný cíl sloučení.

### Verze 3.16.0 · Kontext a návaznosti

- Lokálně připraveny tři kategorie doporučení, vazby úkolů, společná zpráva, české dotazy, rozbor schůzek a osobní návrhy pro nový úkol, převod a zápis.
- Před nasazením aplikovat migraci task_dependencies. Ověřit synchronizaci dvou zařízení a živý výstup AI nad zvolenými testovacími daty.
- Směr 4.0 · Rozšířit místní vyhledávání a graf úkolů o asistenta s odkazy na podklady a náhledem změn před potvrzením.

### Verze 3.17.0 · Společné podklady pro AI

- Sdílený výběr podkladů pro úkoly, projekty, kontakty a poznámky. Shrnutí na vyžádání s náhledem vstupu a kontrolou limitu. Bez nové migrace nebo změny Edge funkcí.
- Obnoveno ověřování pátečního návrhu, termínů, zápisu do Plánu a vrácení změny.
- Pro 3.18 využít identifikátory vybraných zdrojů jako odkazy z konverzace.

### Verze 3.18.0 · Zentero Asistent

- Asistent v mobilním a desktopovém záhlaví. Otázky nad výběrem z prostoru, náhled před odesláním, ruční doplnění a odkazy z odpovědi. Krátká historie v paměti. Bez nové migrace a bez změn Edge funkcí.
- Další etapa 3.19 může přidat náhled konkrétních změn s jednotlivým potvrzením.

### Verze 3.19.0 · Asistent a Plán

- Lokální návrh přesunů, úprava jednotlivých dnů, potvrzení a vrácení. Výběr otevřených úkolů, navazující otázky a kopírování bez čísel zdrojů.
- Soukromé kopie konverzací mezi zařízeními s kontrolou dostupnosti podkladů a izolovaným testem RLS.
- Dále modernizovat okno Asistenta, oddělit konverzaci, zdroje a potvrzení operací.

- Rozhraní 3.19 doplněno o personalizovaný úvod, chat s pevným zadáváním, volitelný druhý sloupec, týdenní filtr a celoobrazovkový režim telefonu. Bez další migrace.

### Verze 3.20.0 · Asistent v souvislostech

- Implementováno lokálně. Soukromá paměť, výběr relevantních podkladů, vztahy a historie stavů, doporučení s hodnocením, přepínatelný kontext a postup od zápisu přes úkoly až k návrhu zprávy.
- Vyhledávání je pravidlové. Další možností je porovnat kvalitu s vektorovým vyhledáváním na stejné sadě dotazů. Před nasazením výslovný souhlas s produkcí.

### Verze 3.21.0 · Lokální vektorové vyhledávání

- Významové hledání a výběr zdrojů pro chat. Řídký index v paměti prohlížeče, omezení podle aktuálního kontextu, vysvětlení shody a textová záloha.
- Na 16 záměrně vybraných dotazech se synonymy a překlepy byl očekávaný výsledek první 15×, u řazení 3.20 byl první 2×. Pro rozhodnutí o dalším modelu bude užitečný nezávislý vzorek skutečných dotazů.

## 3.22.0 – Lokální neuronové vyhledávání (vývoj)

- Implementováno volitelné MiniLM, přepnutí řazení bez ztráty výběru a záložní hledání 3.21.
- Lokální porovnání nad 242 záznamy hlavního prostoru bez smazaných úkolů a archivovaných projektů. Pro 238 názvů se dvěma slovy délky alespoň pět znaků se hledala dvě nejdelší slova a jejich varianta s přehozeným druhým a třetím znakem obou slov. Shoda názvu v prvních pěti pro 3.20 / 3.21 / MiniLM vyšla 238 / 238 / 233 a při dvou překlepech 4 / 87 / 72. Pro 18 ručně připravených tematických dotazů s kontrolou očekávaného výrazu v názvu vyšla 3 / 9 / 15. Jde o orientační test nad zkrácenými texty úkolů, ne o statistiku uživatelových dotazů.
- Další ověření na iPhonu a Vercel Preview. Změřit čas indexace opakovaně a zvážit postupné přepočítání změněných záznamů.

## 3.23.0 – Inteligence napříč aplikací (vývoj)

- Společné významové vyhledávání, řazení podle shody a překlepů, návrhy při zadávání, související práce v detailu, zohlednění uložených oprav a lokální opětovné využití vektorů.
- WebKit na Macu, 242 syntetických položek. V jednom párovém měření první indexace 8 968 ms, další 37 ms. Inicializace modelu zvlášť 5 910 a 5 675 ms. Výsledky nelze přenést na fyzický iPhone bez testu.
- Další ověření na iPhonu se zaměřením na spotřebu paměti a srozumitelnost nabídek. Produkční nasazení vyžaduje samostatný souhlas.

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

Podněty a Paměť sdílejí piktogramy pro čekání, odblokování a další krok. Hlavní akce má na telefonu vlastní řádek, na počítači je vedle odložení a odmítnutí. Výklad pořadí se rozbalí na vyžádání.

Paměť Asistenta → Osobní učení. Přijetí vyžaduje úspěšnou odpověď na původní dotaz se všemi původními úkoly ve stejné verzi. Odmítnutí se započítá až po skrytí celé skupiny. Otevření a odklad jsou neutrální. Při vypnutém učení se zachová běžné řazení a skrytí bez hodnocení.

V soukromé předvolbě `assistant:<workspace>` uchovává `signalChoices` nejvýše 100 rozhodnutí (ID úkolů, druh, den v Praze, volba). Při zápisu se vyřadí historie starší než 60 dní a překryvy téhož druhu. Pro pořadí se použijí jen dostupné úkoly z posledních 60 dní. Po alespoň třech rozhodnutích ze dvou dnů a převaze alespoň dvou hlasů rozhoduje rozdíl přijetí a odmítnutí dělený počtem rozhodnutí plus čtyři. Shody zachovají pořadí ze serveru. Lze smazat nezávisle na denním učení. Bez další migrace.

## 3.34.0 – Proaktivní Asistent (nasazeno)

Migrace `20261230091500_proactive_assistant.sql` využívá pg_cron (17. minuta každé hodiny). Po zapnutí v Prostoru → Personalizace AI a synchronizaci nastavení vybírá pro editora jeho úkoly. Sleduje čekání beze změny alespoň 7 dní, odblokování za poslední 3 dny a poslední dokončení v aktivním projektu bez otevřených úkolů za 7 dní. Vyloučené projekty vynechá. Po vypnutí odstraní podněty při dalším běhu.

V `assistant_signals` zůstávají jen identifikátory, druh a časové údaje. Asistent při otevření znovu kontroluje dostupnost a verzi podkladů. Až tři čekající úkoly se stejnou jedinou vazbou na kontakt nabídne společně. Akce připraví dotaz k potvrzení. Nic se automaticky neposílá AI ani kontaktům. Odklad do místní půlnoci nebo skrytí do změny se synchronizuje přes databázi.

## 3.33.0 – Souvislosti a podklady Asistenta (nasazeno)

Úvod Asistenta nabízí rozbalovací sekci Souvislosti k revizi. Vychází z povoleného kontextu, bez volání AI. Dvojice otevřených úkolů porovnává v rámci projektu podle českých tvarů slov, čísel a typu činnosti. Vynechá opakované úkoly. Porovnání připraví dotaz, nic samo neodesílá ani neslučuje. Navrženou návaznost uloží až oprávněný uživatel. Kontakt lze přiřadit k poznámce na základě jednoznačné zmínky nebo společného úkolu. Projektová spolupráce je odvozená ze dvou a více dostupných položek. Návrhy lze přeskočit pro aktuální zobrazení. Regresní kontrola běží přes `node scripts/check-connections.mjs` s Playwright Chromium.

Asistent nabízí v Podkladech nejvýše tři další úkoly nebo poznámky. Každý návrh musí mít s jedním vybraným podkladem alespoň dvě různé potvrzené vazby. Kontakt nebo firma mají váhu 4, štítek 2 a projekt 1. Při shodě rozhoduje otevřený stav a potom poslední změna. Výběr respektuje povolený kontext a vyloučené projekty. Doporučení se sama do zprávy pro AI nepřidávají. Pokud pohled není dostupný, původní přímé vazby zůstávají funkční.

Dne 29. 12. 2026 byla vydána 3.32 přes PR #68. Produkční historie Supabase eviduje task_sync jako 20261229224416 a relationships jako 20261229224417. Nespouštět znovu podle lokální časové značky. Edge funkce daily-reminders v36, task-reminders v37 a push-notify v15. Kontrola dvojího zpracování proběhla izolovaně a rezervace také v produkční transakci s návratem změn.

## 3.32.0 – Spolehlivost a synchronizace

- Kontrola souběžných úprav polí, potvrzení zápisu, opakování přechodných chyb, rezervace e-mailů a push zpráv a místní přehled potíží v administraci.
- Před vydáním ověřit na oddělené instanci se skutečným schématem a dvěma účty včetně oprávnění. Zkontrolovat změnu termínu při odesílání a opakovaný běh plánovače. Nasazení a návrat popisuje README.
- Pro 3.33 je připraven samostatný pohled potvrzených vazeb. Navazuje vyhodnocování podobnosti a návrhů s uvedením důvodu a možností potvrzení nebo zamítnutí.

## 3.31.0 – Chytré zadávání a společný vzhled (vývoj)

- Návrhy podle části dne, naléhavosti a historie priorit. Jména po slovesech komunikace nabízejí kontakty k potvrzení.
- Sdílená karta návrhů pro kontakty i pole úkolu. Dialogy používají společné rozměry ikon, mezer a dotykových cílů. Detail úkolu je zatím samostatný návrh.
- Nabídka Více, hledání a detail upozornění sdílejí zavírací tlačítko o velikosti alespoň 44 × 44 px. Dlouhé názvy prostorů se v nabídce zalomí.

## 3.30.1 – Sytější akcent a čistší Nastavení (vývoj)

- Žlutý akcent má ve světlém režimu skutečně žlutý akční odstín a kontrastní tmavý text.
- Drobečková lišta v Nastavení je odstraněná. Záložky tvoří jeden zaoblený horizontální řádek, na telefonu posuvný.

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

## 3.24.0 – Chytré projekty (vývoj)

- Sdílené hodnocení na Přehledu a v Projektech, filtr K řešení, řazení podle naléhavosti, doporučená akce a kopírovatelný automatický souhrn.
- V detailu se souhrn omezuje na záložku Úkoly, aby nezabíral prostor při přesouvání na Kanbanu. Testy pokrývají přechod na letní čas, souběh více problémů, návaznosti, neaktivní projekty a oddělení prostorů.
- Při další iteraci ověřit čitelnost na fyzickém iPhonu a užitečnost prahů pro dlouhé čekání. Produkce vyžaduje samostatný souhlas.
