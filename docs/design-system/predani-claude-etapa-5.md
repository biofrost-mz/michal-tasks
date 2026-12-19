# Zadání pro Claude · integrace a ověření etapy 5

Převezmi **integraci a regresní kontrolu etapy 5**. Codex souběžně implementuje Plán ve větvi `codex/zentero-etapa6` založené z `710d5c7`. Svoji práci proveď v samostatné integrační větvi. Nepřebírej rozpracovanou etapu 6.

## 1. Sestav kandidáta

- Zkontroluj stav, remote, rozpracované změny a aktuální `origin/main`. Při předání byl lokální ukazatel main na `1c71cb4`. Pracuj v čistém worktree ze současného main. V tomtéž repozitáři je lokální větev `codex/zentero-etapa5`. Ověř `git rev-parse codex/zentero-etapa5` a že obsahuje `710d5c7`. Při práci z jiného klonu si přenes přesně tuto větev z lokálního repozitáře, nespoléhej na její existenci na GitHubu.
- Porovnej historii přes `git log --left-right --cherry-pick --oneline origin/main...710d5c7`. Pokud chybí, začleň celou větev po `710d5c7`, nikoli pouze poslední commit. Součástí je detail úkolu `34464e4`, pravidla pro projekty `98ddaa2` a navazující testy, seznam úkolů `3b59935`, Projekty `3f3ff16` a AI chat `710d5c7`. Zachovej i změny etap 7 a 9, skripty obou stran v package.json a historii ROADMAP.
- Přečti v docs/design-system dokumenty etapa-5-detail, etapa-5-ukoly, etapa-5-projekty a etapa-5-projektovy-chat. Přepínače pro lokální sestavení jsou `VITE_NAV_PILOT=true VITE_TASK_DETAIL_PILOT=true VITE_TASKS_PILOT=true VITE_PROJECTS_PILOT=true`. Neměň produkční hodnoty.

## 2. Zkontroluj integraci

- Použij izolovaná data. Ověř `npm run lint`, `npm test`, `npm run build` a skripty test:shell, test:tasks, test:task-detail, test:projects, test:project-chat. Přidej relevantní kontroly nových hlášek, aktualizace PWA a úklidu z main. Uveď přesný příkaz, výsledek a selhání.
- Zkontroluj otevření detailu z hledání a upozornění, návrat, filtr štítku i osoby, přidání přes mobilní plus, zkratky a modální okna při šířce 320 px a s `?nav=0`. Chat je záložka projektu bez nového hashe. V Kanbanu otestuj přesun, vrácení a zamítnutí zápisu. Ověř, že změna prostoru během ukládání či čekání na AI nepoškodí druhý prostor.
- Zkontroluj migrace 20261219140000 až 20261219170000 podle skutečné historie. Neopakuj už nasazené změny. U chatové migrace ověř v izolovaném Postgresu tabulku project_chats, staré záznamy s NULL, správné pořadí dvojice po reloadu, oddělení vláken a přístup rolí ve dvou prostorech. Ověř, že smazání vybraného vlákna nesmaže jiné a že selhání zápisu nevede k duplicitě. Prověř návrat na původní panel, který nerozlišuje vlákna a umí smazat celou historii projektu. Případné riziko oprav samostatným commitem před doporučením vydání.
- U projektů ověř rozdíl mezi archivací a košem pro člena, správce, vlastníka a pozorovatele. V AI chatu zkontroluj vyloučené podklady a potvrzení všech akcí. Simulaci nezaměňuj za kontrolu živé služby. Skutečné volání AI a test Safari na fyzickém iPhonu eviduj zvlášť.

## 3. Hranice a předání

- Nezasahuj do TimelinePage, src/pages/plan, plánovací služby, test:plan ani migrace Plánu. Přehled neimplementuj. Pokud potřebuješ změnit společné kontrakty mutací, domluv se předem. Zachovej `setTaskDetail`, `openProject`, `openNote` a `timelineOffsetDays`.
- Bez Michalova výslovného souhlasu neměň živá data, neaplikuj migrace, nepublikuj Edge funkce ani změny produkčních přepínačů a neslučuj do main. Opravy v integrační větvi odděl od samotného merge.
- Vrať název větve, SHA integračního commitu pro Codex, seznam oprav, výsledky kontrol, konkrétní překážky vydání a pořadí nasazení s návratem. Zvlášť vypiš, co stále potřebuje autorizaci nebo fyzické zařízení.
