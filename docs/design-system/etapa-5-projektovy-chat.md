# Etapa 5 · Projektový AI chat

V detailu projektu přibyla čtvrtá záložka **AI chat** podle náhledu `zentero-chat`. Používá přepínač `VITE_PROJECTS_PILOT` a stávající vstup `openProject(id)`. Nevzniká nová stránka ani hash. Záložka se poprvé načte až po otevření. Přepnutí na úkoly nebo poznámky projektu zachová dotaz. Po odchodu z projektu se stav zahodí. Staré Projekty zůstávají dostupné podle pokynů v [popisu pilotu](etapa-5-projekty.md).

## Podklady a akce

- Projektový asistent volá stávající funkci `gemini-project-chat`. Název, stav a popis projektu jsou vždy součástí kontextu. Podklady zahrnují až 100 úkolů a 50 projektových poznámek včetně druhotných vazeb, bez archivu a koše. Text poznámky je omezen na 200 znaků. Výběr se provádí před omezením počtu.
- Výchozí režim přikládá posledních 20 zpráv z otevřené konverzace. Při vlastním výběru se historie neposílá. Změna výběru nemění viditelnost uložených zpráv. Zprávy jsou sdílené s členy prostoru.
- Služba vrací volný text. Odkazy pod odpovědí odpovídají jednoznačným shodám názvů ve vybraných podkladech. Neprokazují, z čeho model čerpal. Detail ověřuje aktuální dostupnost podkladu a otevírá ho přes `setTaskDetail` nebo `openNote`.
- K vytvoření úkolu, série úkolů nebo poznámky je vždy nutné potvrzení. Další kroky nabídnou až šest odrážek z odpovědi. Uživatel může upravit názvy, odhady a společný termín. Duplicity se kontrolují lokálně vůči úkolům projektu a uvnitř výběru. Jednotlivé zápisy se potvrzují samostatně. Pozorovatel nemůže odesílat, zakládat ani mazat.
- Pokud AI neodpoví, zůstane dotaz v editoru. Při chybě zápisu lze dvojici zpráv uložit znovu před opuštěním projektu. Pilot nepřebírá starou lokální historii bez identifikace uživatele a prostoru.

## Nasazení

1. Nejdříve ověřit v cílové DB existenci `public.project_chats` a pravidla pro čtení, vkládání a mazání. Pak aplikovat [migraci](../../supabase/migrations/20261219170000_project_chat_threads.sql). Přidává volitelné sloupce `thread_id` a `chat_context` a index, pravidla RLS se nemění. Zprávy s prázdným ID vlákna tvoří původní historii. Oba řádky nového páru se ukládají jedním insertem.
2. Bez migrace zůstává jedna společná historie. Rozčlenění nových chatů a odkazy u odpovědí v tomto režimu nepřežijí obnovení. Načítá se posledních 50 zpráv projektu, starší lze dočítat po 50 do 950 zpráv. Smazání vyžaduje potvrzení a platí i pro ostatní členy. Starý panel nerozlišuje vlákna a při mazání historie maže celý projektový chat.
3. Před vydáním ověřit v reálném prostředí návrat po obnovení, práva ke sdíleným zprávám, odpověď poskytovatele, chování na iPhonu a cenu volání. Návrat na staré UI je možný vypnutím pilotu Projektů bez odstranění sloupců.

## Testy

`npm run test:project-chat` používá Chromium s izolovanými daty a napodobením odpovědi Edge funkce. Zachycuje snímky v `scratch/etapa5-chat` a ověřuje vlastní výběr, opakované návrhy, vytvoření úkolů a poznámky, limit zpráv, čtení na 320 px a původní obal. `assistant.test.js` kontroluje také oddělení prostoru, názvy, rozsah, staré schéma a mazání. SQL bylo ověřeno lokálně přes PGlite na dočasné tabulce včetně opakovaného použití migrace.
