# Etapa 5 · Integrace a regresní kontrola (19. 12. 2026)

Integrační větev `claude/etapa5-integrace` vznikla z `origin/main` (`1c71cb4`) sloučením celé `codex/zentero-etapa5` (`710d5c7`). Obsahuje detail úkolu `34464e4`, pravidla mazání projektů `98ddaa2` s testy, seznam úkolů `3b59935`, Projekty `3f3ff16` a AI chat `710d5c7`. Jediný konflikt byl v `package.json` a zachovány jsou skripty obou stran. Etapa 6 (Plán) sem nepatří.

## Opravy v integrační větvi

Každá oprava má vlastní commit, oddělený od sloučení.

1. **Chat: návrat na původní panel.** Po migraci `20261219170000` by starý `ProjectChatPanel` (návrat vypnutím pilotu Projektů) při „Smazat historii“ smazal všechna vlákna projektu. Nově čte a maže jen původní historii (`thread_id IS NULL`). Na starším schématu bez sloupce se chová jako dosud.
2. **Chat: opakované uložení dvojice.** Dvojice zpráv má ID z klienta a ukládá se jedním insertem. Když se ztratí odpověď serveru, opakování skončí `23505`, a to dřív chat trvale blokovalo. `saveTurn` teď bere `23505` jako uloženo. Jiné chyby dál hlásí.
3. **Testy nezávislé na `.env`.** `onboarding.test.js`, `test:feedback`, `test:pwa-update` a `test:design` padaly v čistém worktree a v CI bez `VITE_SUPABASE_*`. Používají zástupnou adresu a požadavky ven se ruší.
4. **`test:workspace`** počítá s rychlým zadáním za plusem na nové stránce Úkoly. Ověřuje, že výchozí hodnoty prostoru a šablony fungují i v novém zadání.

## Kontroly

Všechny bez `.env` a s izolovanými daty. Přepínače pro sestavení s pilotem: `VITE_NAV_PILOT=true VITE_TASK_DETAIL_PILOT=true VITE_TASKS_PILOT=true VITE_PROJECTS_PILOT=true`. V režimu Vite dev jsou piloty etapy 5 zapnuté.

- `npm run lint`: 0 chyb, 0 varování.
- `npm test`: 414 testů v 63 souborech.
- `npm run build` bez pilotů i s piloty: prošlo.
- **Nová kontrola `npm run test:etapa5`** (15 scénářů, 15. přibyl 19. 12.: původní projektový chat):
  - detail z hledání a z upozornění, návrat beze změny hashe;
  - filtr štítku z hledání a filtr osoby (konkrétní člen i Nepřiřazeno);
  - zkratky;
  - přepnutí prostoru během pomalého zápisu: zápis jde jen do původního prostoru a druhý zůstane čistý;
  - AI chat jako záložka `#project-detail?id=…` bez nového hashe;
  - přepnutí prostoru během čekání na AI: do druhého prostoru se nic nezapíše;
  - plus v mobilní liště založí úkol v aktivním prostoru;
  - 320 px pro pozorovatele: filtry, zkratky a detail se vejdou a plus chybí;
  - `?nav=0`: starý příkazový panel otevře detail, zkratky a filtry fungují;
  - archivace a koš podle role: vlastník, člen a pozorovatel.
- **Kontroly etapy 5:** `test:tasks`, `test:task-detail`, `test:projects` (přesun, vrácení a zamítnutí zápisu v Kanbanu) a `test:project-chat`.
- **Kontroly z main:** `test:shell`, `test:feedback`, `test:cleanup`, `test:pwa-update`, `test:boot`, `test:auth`, `test:onboarding`, `test:admin`, `test:admin-users`, `test:design`, nastavení, `test:quick`, `test:notes`, štítky a `test:trash`.

## Migrace

- **Živá DB (jen čtení, 19. 12.)** eviduje `20261219140000`, `150000` a `160000`. Sloupce `estimate_minutes` a `waiting_context` existují. Na `projects` je `projects_delete` přes `user_admin_workspace_ids()` a trigger `guard_project_trash_transition`. Tyto migrace se znovu neaplikují.
- **`20261219170000_project_chat_threads`** je od 19. 12. aplikovaná v produkci (jedna transakce se záznamem v `schema_migrations`, předtím záloha 2 řádků `project_chats`). Kontrola po nasazení: sloupce `thread_id` a `chat_context` jsou volitelné, index existuje, 2 řádky zůstaly beze vlákna, RLS a tři pravidla beze změny. Před nasazením v živé DB nebyla. Tabulka `project_chats` existuje s RLS (select členové, insert a delete editoři, `owner = auth.uid()`). Obsahuje 2 řádky.
- **Izolovaný Postgres** (PGlite 17.5, schéma a RLS podle živé DB): `supabase/tests/project_chat_threads_integration.mjs`. Ověřuje:
  - opakované použití migrace a NULL u starých záznamů;
  - vložení dvojice jedním insertem a odmítnutí pozorovatele, cizího prostoru i cizího `owner`;
  - `23505` bez duplicity;
  - pořadí otázka → odpověď po obnovení a čtení pozorovatelem;
  - smazání vlákna, které nesmaže jiné, a samostatné mazání staré historie;
  - nedotčený druhý prostor;
  - riziko starého panelu i jeho opravu.
- `supabase/tests/project_delete_integration.sql` v PGlite prošel.

## Zjištění, která nebrání vydání

- **Přepnutí prostoru během čekání na AI:** odpověď se zahodí a rozepsaný dotaz se ztratí. Projekt v druhém prostoru ukáže „Projekt už není dostupný“ s návratem na Projekty.
- **AI volání v komponentě:** ✅ opraveno 19. 12. Nový i původní projektový chat volají `gemini-project-chat` přes `aiService.invokeProjectChat`. `test:etapa5` ověřuje i původní panel.
- **Projekt v pravidle insertu:** pravidlo insertu do `project_chats` ověřuje prostor, ne příslušnost `project_id` k prostoru. Takový záznam se v cizím projektu nezobrazí, protože čtení filtruje podle prostoru. Riziko je nízké a stav je původní.
- **Starší výběr v původním panelu:** původní panel načítá nejstarších 50 zpráv místo nejnovějších. Jde o původní stav.

## Pořadí nasazení a návrat

1. Sloučit integrační větev do `main` (Vercel nasadí). Piloty etapy 5 jsou v produkci vypnuté, takže se změní jen opravy chatu ve starém panelu a testy.
2. ✅ (19. 12.) Aplikovat `20261219170000` (jen přidané sloupce a index, RLS beze změny). Návrat: sloupce zůstávají, nový kód funguje i bez nich.
3. Detail úkolu ✅ zapnutý v buildu od 19. 12. (`vite.config.js`, nouzově `VITE_TASK_DETAIL_PILOT=false` ve Vercelu a nové nasazení). Zbývá zapnout `VITE_TASK_DETAIL_PILOT`, `VITE_TASKS_PILOT` a `VITE_PROJECTS_PILOT`, nejlépe po jednom, a nasadit. Návrat: proměnnou odebrat a nasadit znovu, případně Instant Rollback.

Edge funkce se nemění. `gemini-project-chat` zůstává.

## Potřebuje autorizaci nebo fyzické zařízení

- **Autorizace:** sloučení do `main`, aplikace migrace `20261219170000` v produkci, změna produkčních přepínačů, spuštění `scripts/rls-live/project-delete.mjs` proti produkci.
- **Živá služba:** skutečné volání `gemini-project-chat` (odpověď, cena, limit 429) a obnovení vláken po reloadu na živé DB.
- **Fyzický iPhone (Safari a PWA):** detail úkolu, seznam a karty, Kanban táhnutím za úchyt, AI chat, plus v liště, VoiceOver.
