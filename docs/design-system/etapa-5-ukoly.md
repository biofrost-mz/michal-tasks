# Etapa 5 · Moje úkoly

Stránka používá stávající adresu `#tasks`. V režimu Vite dev se otevře automaticky, `?tasks=0#tasks` vrátí původní stránku. Pro zapnutí v produkčním buildu slouží `VITE_TASKS_PILOT=true`, pro detail samostatně `VITE_TASK_DETAIL_PILOT=true`. Návrat je možný vypnutím příslušného přepínače a novým sestavením. Tato část nevyžaduje další migraci ani Edge funkci.

## Ovládání (od 3.5.0)

- Hlavní plocha ukazuje dnešní postup, zbývající čas a úkol na řadě. Soustředění na 25 minut ukládá čas konce do sessionStorage.
- Záložky Vše, Dnes, Čekám a Hotovo platí pro seznam, karty a tabulku. Nástěnka má sloupce i pro hotové.
- Kolečko úkol dokončí nebo vrátí, štítek stavu otevře výběr stavu. Údaj o dni otevře výběr dne práce, který se ukládá do osobního plánu, ne do termínu.
- Název otevře rychlý pohled: na telefonu okno, na širokém seznamu panel vedle. Odtud vede cesta do celého detailu. Přejetí doprava dokončí, doleva plánuje, podržení nebo pravé tlačítko otevře možnosti.
- V tabulce kliknutí na záhlaví řadí. Pořadí sloupců a uložené pohledy jsou ve Filtrech.
- Předvolby se ukládají podle uživatele a prostoru, starší pohledy a pořadí sloupců se převezmou. Rychlé přidání otevře klávesa N nebo událost `focusQuickAdd`.
- Hromadné operace čekají na výsledky jednotlivých úkolů a neúspěšné položky nechají ve výběru.

## Kontroly

`npm run test:tasks` používá Playwright s izolovanými daty na 1440, 1024, 768, 390 a 320 px a s `?nav=0` na desktopu. Ověřuje přetečení, změnu stavu, okno podúkolů, výšku karet, řazení, dialog filtrů, čtení v roli viewer, rychlé přidání, uložení pohledu po obnovení a hromadnou změnu priority. Snímky jsou v `scratch/etapa5-tasks`. `npm run test:moje-ukoly` ověřuje plánování, přetažení myší i prstem, rychlý pohled a celý detail. Navazují `test:task-detail`, `test:shell` a jednotkové testy. Fyzický iPhone, VoiceOver a živé zápisy vyžadují samostatné ověření.
