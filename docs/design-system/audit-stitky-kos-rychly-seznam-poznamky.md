# Vizuální audit · Štítky, Koš, Rychlý seznam a Poznámky

Pracovní větev `codex/zentero-audit-2-4` vychází z `e71f167`. Návrhy pro porovnání jsou `zentero-stitky-studio`, `zentero-kos`, `zentero-rychle` a `zentero-poznamky`.

| Oblast | Nález a změna |
| --- | --- |
| Štítky | V kombinacích byl popisek „Připnout nad seznam“ stylovaný jako druhý přepínač. Nové pravidlo v `src/design/controls.css` vybírá jen koncový dekorativní prvek. V seznamu je počet nepoužitých oddělený, archiv má při dostatku místa i text a nabídka řádku má na mobilu větší plochu. |
| Koš | Na telefonu byly poslední volby mimo viditelnou část lišty. Úzký filtr Obnovené používá ikonu historie s přístupným názvem. Detail se otevře přes název, obnova má vlastní tlačítko. Detail ukazuje datum poslední změny pouze jednou a v náhledu poznámky odstraňuje HTML značky. |
| Rychlý seznam | Na 320 px se úvodní výzva zalamovala do oříznutého řádku. Dlouhé položky lze rozbalit bez spuštění editace. Gesta používají původní obsluhu. Nápověda respektuje barvy motivu. |
| Poznámky | Dlouhá galerie zmenšovala připnuté karty až na několik pixelů. Galerie má nyní řádky podle obsahu a kompaktní záhlaví. Nová poznámka otevře prázdný formulář bez okamžitého zápisu. Šablony otevřou výběr. Aktivní filtry lze hromadně zrušit. Editor používá kontrastní ovládání. Tlačítko Sdílet bez obsluhy je v pilotu skryté. |

## Kontroly před integrací

`npm run test:visual-24` používá Chromium, skutečné stránky aplikace a izolovaná data včetně dlouhých názvů a jedenácti štítků. Vnější síť je zablokovaná. Kontroluje přetečení, výšku připnutých poznámek, umístění přepínače kombinace, rozbalení položky, otevření prázdného formuláře a viditelnost filtrů Koše. Snímky ukládá do `scratch/audit24/after/`. Automatické kontroly geometrie doplňuje vizuální porovnání snímků.

Šířky jsou 320, 360, 390, 768, 1024, 1280 a 1440 px. Na 360 a 1280 px se používá kompaktní žlutý motiv s omezením animací a průsvitnosti, Inter a Outfit. Další průchody používají výchozí Space Grotesk ve světlém i tmavém režimu.

Funkční kontroly pokrývají `test:tags`, `test:tags-advanced`, `test:trash`, `test:quick`, `test:notes` a `test:design`. Při integraci zachovat další skripty v `package.json` a změny souběžné větve. Audit nemění výchozí zapnutí pilotů, databázi ani obal aplikace. Před nasazením zbývá kontrola na fyzickém iPhonu se Safari a klávesnicí a ověření proti živému účtu.
