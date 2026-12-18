# Etapa 1 · Nastavení → Vzhled

18. 12. 2026 · lokální pilot na větvi `codex/zentero-system-0`

## Kde editor otevřít

Po `npm run dev` otevři v přihlášené aplikaci **Nastavení → Vzhled**. Výchozí stránka a informace o značce prostoru zůstávají v záložce Aplikace. Ověření bez účtu umožňuje `/?appearance-demo=1`. Zobrazuje stejný editor s odděleným klíčem `zentero.dev.appearance`. Obě cesty používají místní uložení v prohlížeči.

[Editor](../../src/pages/AppearanceSettings.jsx) ukazuje jeden vzorový úkol i seznam. Úprava ukázkových podúkolů, dokončení a hvězdička neovlivní skutečný projekt. Na výběr jsou tři režimy, deset akcentů a vlastní barva, tři lokálně dodávaná písma a dosavadní Satoshi, dvě hustoty a omezení animací a průhlednosti. Významové barvy stavu a priority se nemění s akcentem.

**Uložit** aplikuje vzhled po potvrzeném zápisu. **Zrušit** načte poslední uložené hodnoty. **Výchozí vzhled** vloží do editoru předvolbu Forest a čeká na potvrzení. Při chybě zápisu návrh zůstane otevřený. Při přechodu mezi záložkami Nastavení a při použití jeho tlačítka Zpět se editor před zahozením úprav zeptá. Obnovení stránky využívá upozornění prohlížeče. Neuložený návrh se trvale neukládá.

## Galerie motivů

Sedm ilustrovaných předvoleb tvoří Forest, Solar, Ocean, Midnight, Paper, Peach a Mono. Kliknutí změní návrh. Přepnutí předvolby zachovává velikost textu, rozestupy a volby přístupnosti.

- **Barvy** nabízejí vlastní odstín přes kapátko nebo šestimístný zápis HEX a pět pozadí. Příliš světlý nebo tmavý akcent se při vykreslení upraví podle režimu. Původní kód zůstane uložený.
- **Písmo** upravuje také rozestupy a velikost názvů a popisů v kartách úkolů od 90 do 125 %. Na malých obrazovkách se škáluje původní mobilní velikost.
- **Povrch** nastaví plný, matný nebo skleněný povrch horní lišty a ukázky. Záhlaví Přehledu může mít jeden z pěti vzorů s nastavitelnou intenzitou nebo zůstat bez vzoru. Omezení průhlednosti má přednost.

**Nový motiv** uloží návrh do galerie pod jedinečným názvem. Nabídka se třemi tečkami umožní motiv přejmenovat, upravit, duplikovat nebo smazat. Uložení do galerie ani smazání položky samo nezmění vzhled aplikace. Ten se změní až tlačítkem **Uložit** pod editorem. Pojmenovaný motiv zahrnuje i rozestupy a měřítko textu. Omezení animací a průhlednosti platí nezávisle na motivu.

Akce **Vrátit** je dostupná pro poslední změnu galerie během práce v editoru. Při novější změně galerie v jiné kartě se zápis odmítne. Kontrola verzí galerie je oddělená od aktivního vzhledu. Při otevření dialogu na mobilu se spodní navigace dočasně skryje, aby nepřekryla potvrzení.

## Kompatibilita

- [Převod a zápis](../../src/context/appearance.js) používají jeden záznam `mt3:settings`. Společné předvolby prohlížeče mají původní formát. Rozšíření `zentero.ui.v1` uvnitř tohoto záznamu uchovává písmo, omezení průhlednosti, nové akcenty, hodnoty povrchů a galerii `themes` podle ID uživatele. Jeden zápis předchází částečnému uložení dvou klíčů. Neznámá pole a ostatní profily zůstávají zachované.
- Forest se nabídne přihlášenému uživateli v pilotu při chybějícím záznamu. Staré `dk`, jantarová barva a původní vzhled se při načtení nepřepisují. Bez pilotu se zelená zobrazí jako emerald a žlutá jako amber. Vlastní barva má záložní emerald, meruňková rose a černobílá slate. Nové volby se po opětovném zapnutí vrátí, pokud uživatel mezitím nezměnil odpovídající akcent.
- [Napojení na aplikaci](../../src/context/useUiPreferences.js) reaguje na volby systému a události úložiště. Zápisy se řadí za sebe. Tam, kde je dostupné Web Locks API, probíhá kontrola a zápis pod společným zámkem napříč kartami. Jinde zbývá malé časové okno pro souběžný zápis. Při zjištěném konfliktu lze načíst novější hodnoty nebo výslovně přepsat vzhled.
- Při vypnutém pilotu zůstává původní editor v Aplikaci. Ve vývoji bez explicitní konfigurace ho otevře `/?appearance=0#workspace-settings`. Do sestavení pro pilot přidej `VITE_APPEARANCE_PILOT=true`. Pro návrat sestav bez přepínače nebo s hodnotou `false`. Úložiště nemaž. Přepínač ovládá celé sestavení, individuální oprávnění účtu nemění.

## Ověření

- `npm test` prošlo ve 33 souborech, celkem 224 testů. `npm run lint` skončilo bez chyb. Původní upozornění na nevyužité výjimky v TaskDrawer a WeeklyCleanup zůstala.
- [Prohlížečový test](../../scripts/check-appearance.mjs) se spouští přes `npm run test:appearance` s Chromiem jako v [etapě 0](etapa-0.md). Používá skutečnou stránku Nastavení a AppProvider. Supabase nahrazuje pouze uvnitř testovacího prohlížeče a síťové požadavky mimo místní server blokuje. Snímky v `scratch/etapa1` zůstávají mimo Git.
- Šířky 320, 390, 767, 768, 1024 a 1440 px. Ověřeno uložení a nové načtení, zrušení, výchozí volby, klávesnice, systémový režim, čtenář, odmítnutý zápis a opakování, dvě karty i vypnutí pilotu. Na 320, 390 a 1440 px test navíc ověřuje předvolby, neplatný HEX, změny povrchu, správu motivů a vrácení smazání po opětovném načtení editoru. Na 768 px se záložky přesunuly nad editor. Na telefonu se aktivní záložka posune do viditelné části lišty. Kontrola `npm run test:design` pokrývá dalších sedm kombinací rozměrů a nastavení.
- Srovnání velikostí souborů v assets po `npm run build` a `VITE_APPEARANCE_PILOT=true npm run build -- --outDir scratch/etapa1/pilot` je uvedeno před kompresí.

| Sestavení | JS | CSS | Lokální písma | Mezipaměť PWA |
|---|---:|---:|---:|---:|
| Výchozí | 1 230 666 B | 84 068 B | 0 B | 29 souborů, 3,7 MiB |
| S pilotem | 1 365 406 B | 116 812 B | 221 860 B | 40 souborů, 4,1 MiB |

Před rozšířením ověřit účet v testovacím prostředí, čtečku obrazovky, Safari a samostatnou PWA na iPhonu, Android a aktualizaci mezipaměti na zařízení. Změny nebyly nasazeny. Synchronizace mezi zařízeními a převod dat ze samostatné HTML ukázky nejsou součástí tohoto pilotu.
