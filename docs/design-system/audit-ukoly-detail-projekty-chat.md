# Vizuální audit · Úkoly, detail úkolu, Projekty a projektový AI chat

Větev `codex/zentero-audit-5` vychází z `d1f12a7`. Referencí byly schválené návrhy a předchozí obrazovky etapy 5. Změny jsou omezené na piloty a jejich kontroly. Navigace, ukládání dat, oprávnění a volání AI zůstávají beze změny.

| Oblast | Nález a změna |
| --- | --- |
| Úkoly | Na telefonu část názvu zabíral i prázdný prostor za datem. Datum teď využívá šířku podle obsahu, název v seznamu má až tři řádky. Na kartách má dva, výška karet zůstává stejná. Odhad se nezalomí mezi číslem a jednotkou. Starší textová čekání u rozpracovaných úkolů zůstávají platná a mají popisek. |
| Detail | Jednořádkové pole ořezávalo název i v režimu čtení. Editovatelný nadpis má výšku podle textu, včetně zalomení dlouhých slov. Vložené konce řádků se převádějí na mezeru. Enter potvrzuje změnu přes stávající ukládání při odchodu z pole. |
| Projekty | V mřížce se zobrazí dva řádky názvu projektu. V mobilním Kanbanu je menší záhlaví, čtyři dostupné přeskoky s počty a širší sloupec s viditelným okrajem dalšího. Dlouhé názvy karet mají limit tří řádků, celé jsou v detailu. |
| AI chat | Návrhy dotazů se zalamují na konci konverzace. Prostor pro psaní tak zůstává dostupný i u dlouhé odpovědi. Při výšce do 660 px na mobilu sdílí vstup, podklady a odeslání jeden řádek. Plný souhrn projektu je v záložce Úkoly. |

## Ověření

- `npm run test:visual-5` pořídí do `scratch/audit5/after` osm snímků na každém rozlišení 320 × 568, 390 × 760 v tmavém režimu, 768 × 900, 1024 × 768 a 1440 × 900. Kontroluje přetečení, rozměry nadpisu, uložení po vložení více řádků, dosažitelnost posledního sloupce a pozici odesílání vůči spodní liště. Snímky slouží k ručnímu porovnání.
- `npm run test:tasks`, `npm run test:task-detail`, `npm run test:projects` a `npm run test:project-chat` prošly včetně režimu čtení a původního obalu. `npm run test:shell` prošel ve 109 kontrolách.
- Lokální Vite, lint, 420 testů Vitest a produkční sestavení s piloty prošly. Vite hlásí upozornění na velikost balíčku.
- Playwright používá Chromium a simulovaná data včetně odpovědí asistenta. Živý backend, skutečná klávesnice iOS ani fyzické zařízení nebyly součástí ověření.
