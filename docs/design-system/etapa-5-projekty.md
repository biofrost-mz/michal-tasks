# Etapa 5 · Projekty

Ve vývoji otevři `#projects`. Původní verze je dostupná přes `?projects=0#projects` při nenastaveném přepínači. V produkčním sestavení se pilot zapíná pomocí `VITE_PROJECTS_PILOT=true`. Pro návrat stačí sestavit aplikaci bez této hodnoty. Databáze ani navigační model se nemění.

## Přehled a detail

- Karty a seznam používají šest motivů z náhledu `zentero-projekty`. Výběr se zapisuje přes původní značku barvy v popisu. Starší projekt si při běžné editaci zachová svoji barvu. Pokud barva neodpovídá motivu, ilustraci určí ID.
- Oblíbené a volba karet nebo seznamu se ukládají do prohlížeče podle účtu a pracovního prostoru. Nepřenášejí se mezi zařízeními. Vše a Oblíbené umožňují seskupení podle stavu.
- Průběh počítá dokončené ze všech úkolů projektu. Další krok je první otevřený úkol podle termínu a pozice. Filtr Po termínu zahrnuje aktivní projekty s otevřeným úkolem před dneškem.
- Detail používá `openProject(id)`. Název úkolu volá `setTaskDetail(id)`. Stávající projektový chat i generátor zůstávají dostupné. Nový hash nevznikl.
- Poznámky respektují hlavní i další vazby na projekt. Volba Celý prostor rozšíří hledání v rámci aktivního prostoru. Editor se otevírá přes `openNote(id)`.
- Úpravy vyžadují `canEditContent`, přesun projektu do koše navíc `canDeleteProject`. Archivace je volbou stavu v editoru.

## Kanban

Myší lze přetahovat kartu, na telefonu se táhne za úchyt. Šipky na úchytu mění pořadí nebo sloupec. Kolečko otevírá výběr stavu. Vrácení posledního přesunu se nabízí u neopakovaných úkolů.

Uvnitř sloupce se pozice řadí podle čísla a ID. Změnu pořadí potvrzuje stávající `reorder_tasks`. Do místního stavu se promítnou pouze pozice po úspěchu ve stejném kontextu. Přesun mezi sloupci posílá stav a pozici společně přes `updateTask`. Když mezi pozicemi není volné celé číslo, nejprve se přepočtou rozestupy cílového sloupce. Tyto dva požadavky netvoří jednu transakci. Při selhání druhého zůstane pořadí cíle zachované s novými rozestupy.

## Kontrola

`npm run test:projects` spouští izolovaný Chromium s náhradou Supabase. Kontroluje 1440, 1024, 768, 390 a 320 px a původní obal na desktopu. Snímky jsou v `scratch/etapa5-projects`. Testuje založení projektu a úkolu, vyhledávání, seskupení, přetažení, vrácení, šipky, odmítnutí změny pořadí, dotyk, pozorovatele a rozsah poznámek.

Před vydáním ověřit na skutečném účtu uložení po obnovení, souběžnou práci na dvou zařízeních a oprávnění v dalším prostoru. Ověřit i Safari na iPhonu. Lokální simulace zápisu nepotvrzuje živé RLS.
