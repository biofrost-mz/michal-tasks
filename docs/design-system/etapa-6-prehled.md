# Etapa 6 · Přehled

Implementace podle `zentero-prehled` používá stávající trasu `/#dashboard`. `DashboardPage.jsx` načte pilot v místním vývoji a v produkci jen při sestavení s `VITE_DASHBOARD_PILOT=true`. Pro porovnání otevři `/?dashboard=0#dashboard`. Návrat pro všechny znamená sestavení s `VITE_DASHBOARD_PILOT=false`. Původní Přehled zůstává k dispozici.

## Práce s Přehledem

- Rozložení Dnes ukazuje vedle pozdravu Můj den. Klasické uvolní celou šířku záhlaví. V obou lze vybrat a seřadit panely, upravit oslovení, skrýt doporučení, statistiky i týdenní výhled a zvolit kompaktní seznam.
- Stavové kolečko otevírá volbu stavu. Název vede do detailu úkolu. Nabídka Více zpřístupňuje rychlou úpravu, přesun a smazání. Filtry, řazení, seskupení, vyhledávání a výběr podle volného času zůstávají uvnitř stránky.
- Hlavní úkol nabízí podúkoly a časovač. Projekty a nedávné poznámky používají stejné motivy a vstupy do detailu jako příslušné stránky. Změny procházejí stávajícím kontextem aplikace. Pozorovatel nemůže zapisovat.
- Rozdělit zadání zpracovává text místně. Návrhy lze upravit před uložením jako více úkolů nebo jeden s podúkoly. U duplicit se uživatel rozhoduje o sloučení. Zápisy jsou postupné, takže část dávky může být uložena i při chybě dalšího úkolu.
- Doporučení podle termínu, priority, rozpracování a označení Top se počítají místně. Předvýběr přidá jen práci, která se vejde do zbývající kapacity. Čekající úkoly, položky bez odhadu a přesuny z jiných dnů ponechá na uživateli. Samostatný AI denní plán se spouští na vyžádání. Stávající služba přijímá pouze ID prostoru. Pokud nastavení vylučuje projekty, pilot proto AI plán nenabízí.

## Výpočty a úložiště

`usePlan` čte osobní rozvrh i kapacitu včetně výjimek. Pro společné nasazení s Plánem zapni i `VITE_PLAN_PILOT=true` a ověř již připravenou migraci `20261219180000_personal_work_plans.sql`. Přehled nepřidává migraci. Při chybě načtení umožní opakování. Přesun zamčeného úkolu vyžaduje odemčení v Plánu.

Můj den zahrnuje otevřené úkoly naplánované na dnes. Bez explicitního plánu se nabídnou i dnešní termíny, pokud je uživatel pro dnešek nevyřadil. Změna osobního plánu nemění termín. Kalendář a týdenní výhled ukazují termíny. Do odpracované kapacity se počítají odhady všech dnes dokončených úkolů. Jde o odhady, skutečný čas z časovače se nezapisuje.

Dokončení a série používají `taskStatsService` s pražským kalendářem. Rozdělení do nepřekrývajících se stavových skupin zajišťuje `dashboardService`. Místní volby rozložení, časovač a vyřazení dnešního termínu se ukládají do `zt:dashboard:v1:` s dvojicí uživatel a prostor. Při změně této dvojice se zahodí rozepsaný formulář a výběry předchozího prostoru.

## Ověření

- `npm test` zahrnuje převody dat, opravy jen změněných polí, izolaci, zachování metadat podúkolů a zamčené dny.
- `npm run test:dashboard` spouští skutečnou aplikaci proti izolovaným datům v Chromiu. Pokrývá šířky 320, 375, 390, 768, 1024 a 1440 px, obě rozložení, tmavý režim, původní navigaci, pozorovatele, chybovou odpověď, změnu prostoru, vytvoření projektu z editoru, výběr štítku, hledání, řazení, aktivitu, návrh dávky, otevření rychlého přidání z obalu, založení a přejmenování úkolu, změnu stavu a uložení dne. Snímky jsou v `scratch/etapa6-dashboard/`.
- Před vydáním ověř na zařízení se Safari ovládání spodních panelů s klávesnicí. V přihlášeném prostoru ověř shodu dat po obnovení Plánu a Přehledu, AI a načítání počasí. Prohlížečový test blokuje odchozí síť mimo lokální server.
