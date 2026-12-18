# Etapa 0 · základ design systému v Reactu

17. 12. 2026 · větev `codex/zentero-system-0` · výchozí revize `f087628`

## Jak ukázku otevřít

Spusť `npm run dev` a k místní adrese přidej `/?design-system=1`. Odkaz **Zpět do aplikace** otevře běžný vstup. Ukázka je dostupná jen na vývojovém serveru. Používá dvě sady testovacích dat v paměti. Změny v ukázce se neukládají k účtu ani do `mt3:settings`.

1. V **Komponentách** přepni světlý a tmavý režim nad stejným úkolem. Vyzkoušej tři písma, osm akcentů, dvě hustoty a omezení pohybu i průhlednosti.
2. Vymaž název a zkus uložit. Potom zadej název, zapni simulaci chyby, po chybě uprav text a opakuj uložení. Uloží se poslední verze v paměti.
3. Ve **Zpětné vazbě** změň čas v dialogu a vrať změnu. Zkus potvrzení smazání přes klávesnici. Bezpečná volba dostane fokus jako první.
4. Ve **Stavech stránky** projdi chybu načtení, prázdný výsledek, načítání, režim čtenáře a výpadek připojení. Ukázka čtenáře předvádí rozhraní. Oprávnění na serveru se tím netestují.
5. Přepnutí testovacího prostoru nebo porovnání s původním vzhledem znovu načte ukázkový úkol. Volba vzhledu zůstane do obnovení stránky.

## Co se změnilo

| Oblast | Implementace a hranice |
|---|---|
| DS-01 · výchozí stav | Snímky přihlášení před změnou a po ní, výpis velikostí, kontrola stávajících testů. Rozdíly proti návrhům jsou v [plánu](README.md). V běžném formuláři příloh platí stejný limit 10 MB jako ve službě a dosavadní přísnější výběr typů. |
| DS-02 · vzhled | [DesignBoundary](../../src/design/DesignRoot.jsx) při vypnutí vrátí původní obsah. Při zapnutí vznikne kontejner `[data-zt]` i pro nabídky a dialogy. [Proměnné](../../src/design/tokens.css) sdílí vzorník přes import. [Převod vzhledu](../../src/design/theme.js) umí staré `dk`, původní akcenty i systémový režim. Nevytváří uložené preference. |
| DS-03 · komponenty | Rozšířené prvky z [ui](../../src/components/ui) a [nové ovládací prvky](../../src/design/Controls.jsx) zahrnují popisky, chyby, přepínače, výběr a dialog. Výběr i dialog využívají Radix, nové ikony Lucide. Staré volání Icon zůstává funkční. |
| DS-04 · odezva | [FeedbackProvider](../../src/design/Feedback.jsx) používá stávající kontexty pro `toast` a `confirm`. Podporuje frontu, odstranění duplicit, ruční zavření, akci a potvrzení. [Stavy stránky](../../src/design/States.jsx) lze vkládat po sekcích. |
| Předvolby | [Čtení a zápis](../../src/context/settingsStorage.js) vracejí výsledek s `ok`. Při chybě je k dispozici `error`. AppContext při startu automaticky nepřepisuje profil. Nadále používá původní klíč, formát a odložený zápis při změně. Chybu stávajícího automatického uložení zaznamená do konzole. Uživatelská obnova zápisu patří do pilotu. |

## Kontroly

- Před změnou prošlo 198 testů. Po změně prošlo 211 testů ve 32 souborech. `npm run lint` má dvě původní upozornění na nevyužité výjimky v TaskDrawer a WeeklyCleanup.
- `npm run build` sestaví aplikaci i service worker. V `dist/assets` je 19 souborů JS o celkové velikosti 1 223 644 B oproti původním 1 223 514 B. CSS zůstalo na 83 806 B. Mezipaměť PWA má 29 souborů a 3,7 MiB jako před změnou. Vývojová ukázka ani její soubory písem nejsou součástí tohoto sestavení.
- V Chromiu byly snímky přihlašovací stránky při šířkách 390 a 1360 px před změnou a po ní po bajtech shodné. Toto porovnání pokrývá nepřihlášený stav.
- [Test rozhraní](../../scripts/check-design.mjs) spouští vlastní Vite a Chromium, blokuje vzdálené požadavky a ukládá snímky do lokální složky `scratch/etapa0` mimo Git. Šířky jsou 320, 390, 767, 768, 1024, 1240 a 1360 px. Soubory `system` a `opposite` ukazují stejný úkol se systémovým a opačným režimem. Další zachycují chybu, dialog, čtenáře a kompaktní tmavý režim.
- Test spustíš příkazem `npm run test:design`. Pro první instalaci prohlížeče slouží `npx playwright install chromium --only-shell`. Alternativně lze předat cestu k existujícímu prohlížeči v `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`. Místní ověření využilo druhou možnost.

## Navazující pilot Vzhled

Připojit jednu sekci ve WorkspaceSettingsPage přes `DesignBoundary`. Původní sekci předat jako `fallback`. Ostatní stránky ponechat na původních stylech. Při změně prostoru vyměnit instanci poskytovatele zpětné vazby podle ID prostoru, aby se nepřenášely akce ani dialogy.

Pro uživatelské změny držet pracovní kopii. Uložení potvrdit až po úspěšném zápisu, při chybě zachovat rozepsané hodnoty a nabídnout opakování. Ověřit existující profil, nový účet, čtenáře a přepnutí prostoru na testovacích účtech. Před nasazením zvlášť ověřit Safari, samostatnou iOS PWA a aktualizaci service workeru. Tyto kontroly nejsou součástí lokálního testu Chromia.
