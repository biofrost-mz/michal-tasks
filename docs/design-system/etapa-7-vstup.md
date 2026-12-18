# Etapa 7 · Vstup do aplikace — startovací obrazovka (18. 12. 2026)

Cíl: start aplikace na telefonu i počítači má srozumitelné stavy. Rychlý start nečeká kvůli animaci. Pomalý start a chyba jsou srozumitelné a odliší se čekání na přihlášení od načítání dat. Offline se liší podle toho, jestli jsou načtená data. Logo je zatím současné, výměna přijde později (stačí změnit `/icon-192.png` a `boot-word` v `index.html`).

## Nálezy před úpravou

- Přihlašovací formulář krátce bliknul i přihlášenému uživateli. `AuthGate` začínal se `session = null` ještě před ověřením.
- Start vždy čekal nejméně 1,2 s, i když byla data hotová dřív (`minTimePassed`).
- Logo na úvodní obrazovce mělo 1,1 MB (`icon-zentero.svg`). Před spuštěním JavaScriptu byla obrazovka prázdná.
- Když se data nenačetla, `loadError` se nikde neukázal. Aplikace otevřela prázdný prostor, takže to vypadalo jako ztráta dat.
- Po 10 s se do `loadError` zapsalo „Načítání trvá déle…“, takže se pomalý start nedal odlišit od chyby.
- Offline lišta tvrdila „zobrazují se naposledy načtená data“, i když žádná načtená nebyla. Data se offline neukládají do žádné mezipaměti.

## Řešení

- **Statický start v `index.html`.** Logo a název se ukážou ještě před načtením JavaScriptu. Motiv bere `public/boot-theme.js` z `mt3:settings` (je to samostatný soubor kvůli CSP `script-src 'self'`). Styly jsou společné pro statickou i React verzi, takže předání nebliká.
- **`src/boot/bootState.js`** (čistá funkce `bootView`, testy) rozhoduje stav:

| Stav | Kdy | Co ukáže |
|---|---|---|
| rychlý start | do 0,6 s | jen logo a název |
| ověřuji přihlášení | `AuthGate` čeká na relaci | „Ověřuji přihlášení…“, po 4 s „Ověření přihlášení trvá déle… Zkontroluj připojení.“ |
| načítám prostor | přihlášen, data se načítají | „Načítám tvůj prostor…“, po 4 s „Načítání dat trvá déle než obvykle.“ |
| zaseknuto | po 12 s | tlačítko *Načíst znovu* |
| chyba | data se nenačetla, je připojení | „Data se nepodařilo načíst“ + podrobnost, *Zkusit znovu*, *Odhlásit se*; žádný prázdný prostor |
| offline bez dat | data se nenačetla a zařízení je offline | „Jsi offline — v tomto zařízení zatím nejsou načtená žádná data“, po připojení se načte samo |
| offline s daty | data načtená, spojení spadlo | lišta „Bez připojení · data z 22:10 · změny teď nejde uložit“ |

- **`src/boot/BootScreen.jsx`** se používá v `AuthGate` (fáze přihlášení) i v `App.jsx` (fáze dat). Stará `SplashScreen` je odstraněná i s 1,1MB logem.
- **`AppContext`** už nevydává pomalý start za chybu a ukládá `dataLoadedAt`. Když se nepovede obnova už zobrazených dat, ohlásí „Data se nepodařilo obnovit. Zobrazuji naposledy načtená.“
- **Bez umělé minimální doby.** Obrazovka zmizí, jakmile je prostor načtený (prolnutí 180 ms). Animace respektují `prefers-reduced-motion`.

## Nový styl

Startovací obrazovka a offline lišta používají hodnoty tokenů `--zt-*` podle `pravidla.md`:
- pozadí `#101614`/`#F4F7F5`, karta `#1B2521`/`#FFFFFF` s rádiusem 20 px a vnitřní mezerou 20 px (16 px na telefonu);
- akce `#49E68A`/`#00783D`, tlačítka 40 px (na dotyk 44 px) s rádiusem 10 px;
- písmo Space Grotesk, technická podrobnost neproporcionálním písmem;
- pohyb 140 a 220 ms.

Offline lišta má klidnou plochu, ikonu Lucide `WifiOff` a varovnou barvu jen u slov „Bez připojení“. Statický start nemá tokeny k dispozici, proto hodnoty opakuje jako `--boot-*` v `index.html`.

## Ověření

- `bootState.test.js` (5 testů).
- `npm run test:boot`: **18 kontrol** s falešnou Supabase na desktopu 1440 a iPhonu 390. Ověřuje statický start v tmavém i světlém motivu, rychlý start bez stavového textu a bez bliknutí formuláře, pomalé přihlášení, pomalá data, chybu s novým pokusem, offline bez dat s automatickým načtením po připojení, offline lištu s časem, nabídku *Načíst znovu* po 12 s a formulář pro nepřihlášeného.
- Snímky jsou v `scratch/etapa7-start/` (`prehled.png`).

## Zbývá v etapě 7

- **Přístup k účtu:** přihlášení, registrace, obnova hesla, pozvánka a návrat na původní odkaz.
- **První spuštění:** průvodce a jeho přeskočení.
- **Offline mezipaměť dat (návrh, nedělat bez rozhodnutí):** dnes se data offline neukládají, takže offline studený start vždy skončí stavem „Jsi offline“. Uložení dat do zařízení by bylo potřeba promyslet kvůli soukromí a odhlášení.
- **Zápisy offline:** úpravy se dnes optimisticky ukážou a po chybě vrátí. Lišta upozorňuje, že je nejde uložit. Zablokování úprav offline je otevřená otázka.
