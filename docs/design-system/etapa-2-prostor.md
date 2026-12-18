# Etapa 2 · Nastavení → Prostor

18. 12. 2026 · lokální pilot v Reactu

## Jak ho otevřít

Po `npm run dev` otevři `/#workspace-settings` s přihlášeným účtem nebo `/?workspace-demo=1` s ukázkovými daty. Demo používá stejný editor, jméno a vlastní předvolby ukládá odděleně v prohlížeči. Ukázkové úkoly a nefunkční tokeny zmizí po obnovení stránky.

V místním vývoji lze původní zobrazení porovnat přes `/?workspace=0#workspace-settings`, pokud prostředí přepínač nevynucuje. Produkční sestavení ponechá původní stránku. Pro zapnutí pilotu nastav před sestavením `VITE_WORKSPACE_PILOT=true`. Pro společnou kontrolu Profilu a Vzhledu přidej `VITE_PROFILE_PILOT=true` a `VITE_APPEARANCE_PILOT=true`. Po vypnutí pilotu a novém sestavení uložené místní volby zůstanou v prohlížeči, aplikace je přestane používat.

## Co ovlivní ostatní členy

- Vlastník může změnit sdílený název prostoru. Volba symbolu, barvy, vzoru a popis záhlaví jsou místní.
- Nový úkol i úkol ze šablony procházejí existujícím `addTask`. Editor čeká na výsledek zápisu. Uložený úkol je běžnou součástí prostoru.
- Přechod do správy členů a potvrzené opuštění prostoru používají stávající akce. Pozorovatel nemá úpravy prostoru, zakládání úkolů ani správu tokenů.
- Osobní token pro Inbox Webhook a Zkratky se vytváří přes stávající RPC. Seznam zahrnuje jen aktivní tokeny daného účtu a prostoru. Po vytvoření je hodnota vidět jednou. Vypnutí zobrazení integrací žádný token nezruší.

## Místní předvolby

`src/context/workspacePreferences.js` ukládá nastavení do `localStorage` pod `zentero.space.v1:<uživatel>:<prostor>`. Při zápisu se porovnává výchozí stav s poslední uloženou hodnotou. Kde je to možné, zápisy koordinuje Web Locks API. Nečitelné záznamy se automaticky nepřepisují. Šablony obsahují text podúkolů a po odhlášení zůstávají na zařízení. Synchronizace mezi zařízeními není součástí pilotu.

- **Úkoly.** Předvolby začínají prázdné. Rychlé zadání, jeho detail a formuláře prostoru přebírají projekt, řešitele, prioritu, termín a připomínku. Výslovné zadání a projekt otevřený v kontextu mají přednost. Neaktivní projekt a chybějící člen se vynechají. Existující úkoly se nemění.
- **Pracovní kalendář.** Pracovní dny, české svátky a nepřítomnost ovlivňují automatické termíny. Připomínka se odvozuje od konce práce ve zvoleném časovém pásmu a vynechá se v minulosti. Kapacita slouží k týdennímu součtu. K automatickému přeplánování již zadaných termínů nedochází.
- **AI.** Délka se týká návrhu při rozdělení zadání. Tykání a vykání se promítá do follow-upu v detailu úkolu. Čtyři přepínače a vyloučení projektů se vztahují na rozdělení zadání, návrh podúkolů při zadávání, follow-up a analýzu e-mailu v úkolu. Vyloučené projekty a jejich úkoly se při rozdělování vynechávají z automaticky předaných seznamů. Ručně vložený text, projektový chat a ostatní AI funkce mají vlastní pravidla.
- **Šablony.** Nová šablona přebere aktuální předvolby. Ukládá relativní termín, který se při použití znovu vypočítá. Lze ji upravit, duplikovat a smazat bez změny dříve založených úkolů.
- **Export.** JSON celého prostoru zahrnuje projekty, úkoly, poznámky, štítky a rychlé úkoly. Markdown obsahuje první tři kategorie. Výběr projektu filtruje úkoly podle projektu a poznámky podle hlavního projektu. Náhled a stažení používají stejný obsah. Historie uchovává jen názvy a čas posledních šesti exportů.

## Kontroly a další práce

- `npm run lint`, `npm test` (241 testů ve 35 souborech), `npm run build` a sestavení se všemi třemi piloty. Lint hlásí dvě dřívější nadbytečné direktivy v TaskDrawer a WeeklyCleanup.
- `npm run test:workspace` spustí samostatný Vite server a Chromium s testovací náhradou Supabase. Snímky ukládá do `scratch/etapa2-space/`. Šířky jsou 320, 390, 767, 768, 1024 a 1440 px. Ověřuje mj. role vlastníka, člena a pozorovatele, úpravu záhlaví, uložení po obnovení, kalendář, AI, šablony, rychlé i podrobné zadání, náhled exportu, vydání a zrušení vzorového tokenu a návrat k původnímu zobrazení.
- Regresní kontroly `npm run test:profile` a `npm run test:appearance` prošly na stejných šesti šířkách.
- V původní verzi tlačítka pro opuštění prostoru se událost kliknutí mohla vyhodnotit jako souhlas. Oprava zachovává potvrzení i při vypnutém pilotu.
- Před uvolněním ověřit role a zápisy na testovacím účtu, doručení připomínek, skutečnou odpověď AI, Safari a fyzický telefon. Produkční data ani databázové schéma se během ověřování nemění.
- Další návrhy vyžadují rozhodnutí o sdílení a datovém modelu. Patří sem synchronizované šablony, nahrávání loga, odhad práce, automatická archivace a vlastní pokyny pro AI. V etapě 2 dále navazují Doručování upozornění a Členové týmu.
