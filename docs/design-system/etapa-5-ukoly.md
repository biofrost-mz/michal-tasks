# Etapa 5 · Moje úkoly

Stránka používá stávající adresu `#tasks`. V režimu Vite dev se otevře automaticky, `?tasks=0#tasks` vrátí původní stránku. Pro zapnutí v produkčním buildu slouží `VITE_TASKS_PILOT=true`, pro detail samostatně `VITE_TASK_DETAIL_PILOT=true`. Návrat je možný vypnutím příslušného přepínače a novým sestavením. Tato část nevyžaduje další migraci ani Edge funkci.

## Ovládání

- Kolečko mění stav, název otevře detail přes `setTaskDetail(id)`. F2 při zaměření názvu otevře přímou editaci. Podúkoly se rozbalí kliknutím na počet. Na dotykovém seznamu a kartách se používá stávající SwipeTaskCard.
- V tabulce kliknutí na záhlaví zpřístupní řazení a podle sloupce i filtrování nebo seskupení. Na úzké obrazovce se tabulka posouvá vodorovně uvnitř stránky. Ve filtrech lze změnit pořadí sloupců a nastavit jeden údaj vedle názvu na telefonu.
- Karty mají stejnou základní výšku. Ukazují důvod čekání, připnutý krok, další nedokončený podúkol nebo popis. Po termínu se zvýrazní celá položka, skutečný stav je stále vidět na kolečku.
- Kalendář na širších obrazovkách počítá všechny úkoly dne, v součtu zbývající práce používá jen známé odhady. Vybraný den se použije i při přidávání. Přednost má datum zadané přímo v textu. Časovač soustředění ukládá čas konce do sessionStorage pro konkrétní úkol.
- Rozložení, hlavní úkol a pojmenované pohledy se ukládají do localStorage podle uživatele a prostoru. Původní kompatibilní pohledy lze převzít v nabídce Filtry → Uložené pohledy. Při vstupu na stránku zůstávají dostupné klávesové zkratky navigace. Rychlé přidání otevře malé plus nebo událost `focusQuickAdd`.
- Přesun do koše a jeho vrácení ověřují kontext a zápis podle workspace_id. Vrácení obnovuje původní stav. Hromadné operace čekají na výsledky jednotlivých úkolů a při částečném selhání ponechají neúspěšné položky ve výběru.

## Kontroly

`npm run test:tasks` používá Playwright s izolovanými daty na 1440, 1024, 768, 390 a 320 px a s `?nav=0` na desktopu. Ověřuje přetečení, změnu stavu, rozbalení podúkolů, výšku karet, řazení, dialog filtrů, čtení v roli viewer, rychlé přidání, uložení pohledu po obnovení a hromadnou změnu priority. Snímky jsou v `scratch/etapa5-tasks`. Navazují `test:task-detail`, `test:shell` a jednotkové testy. Fyzický iPhone, VoiceOver a živé zápisy vyžadují samostatné ověření.
