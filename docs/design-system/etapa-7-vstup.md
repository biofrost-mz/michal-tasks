# Etapa 7 · Vstup do aplikace (18. 12. 2026)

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

## Přístup k účtu

### Nálezy

- Přihlášení bylo celé ve starém stylu: jantarová „aurora“, sklo, emoji v nadpisech a falešná interaktivní karta úkolů. Chyby se ukazovaly jen v krátkých zprávách, nikdy u pole.
- Odkaz e-mailem zakládal účet pro jakoukoli adresu (`shouldCreateUser` byl výchozí). Překlep tak vytvořil prázdný účet bez jména.
- Registrace existujícího e-mailu hlásila „Potvrď e-mail“, i když žádný e-mail nepřišel (Supabase vrací prázdné `identities`).
- Vypršelý nebo už použitý odkaz z e-mailu (`#error_code=otp_expired`) se nijak nevysvětlil a uživatel jen skončil na přihlášení.
- Starý odkaz pro obnovu hesla zobrazil formulář, který pak skončil anglickou chybou „Auth session missing“. Chyby odkazu e-mailem se taky ukazovaly anglicky.
- Po přihlášení z e-mailu se ztratila stránka, ze které uživatel přišel (např. `#project-detail?id=…`).
- Když pozvánka selhala (vypršela, byla zrušená nebo použitá), skončilo to jen v konzoli. Token zůstal v adrese a přijetí se zkoušelo znovu. Po úspěchu se navíc smazal hash stránky.
- Starý `ui.css` má u `:hover` tlačítek vyšší specifitu než nový `controls.css`. Na všech stránkách v novém stylu se proto pod myší objevil starý přechod se stínem.

### Řešení

- **`src/auth/authLogic.js`** (čisté funkce, 6 testů):
  - české hlášky pro všechny chyby Auth;
  - `safeNext` povolí návrat jen na stránku aplikace;
  - `parseAuthUrl` rozpozná obnovu hesla, pozvánku, chybu odkazu a `next`;
  - `authRedirectUrl` zachová pozvánku i stránku v odkazu z e-mailu;
  - `cleanedAfterLogin` po přihlášení uklidí adresu.
- **`src/auth/AuthScreen.jsx` a `auth.css`** v novém stylu (`DesignRoot`, tokeny `--zt-*`, Lucide):
  - **Pohledy:** Přihlášení (heslem, nebo odkazem e-mailem), Vytvořit účet, Zapomenuté heslo, Zkontroluj e-mail (odpočet pro nové odeslání, jiný e-mail) a Nastav nové heslo (platný i vypršelý odkaz).
  - **Chyby a fokus:** chyby u pole s `aria-describedby`, fokus na první chybu, chyba serveru pod tlačítkem. Po změně pohledu jde fokus na nadpis.
  - **Rozvržení:** na desktopu panel značky a karta, na telefonu jen karta. Pole mají písmo 16 px, ovládací prvky na dotyk 44 px.
  - **Akční barva** se řídí uloženým akcentem uživatele, stejně jako zbytek aplikace.
- **Odkaz e-mailem** jen pro existující účty (`shouldCreateUser: false`). U neznámé adresy nabídne „Vytvořit účet s tímto e-mailem“.
- **Registrace** pozná existující účet a pošle jméno do profilu.
- **`AuthGate.jsx`** je tenká vrstva: relace, startovací obrazovka, obnova hesla a po přihlášení otevření stránky z `next`.
- **Pozvánky** (`AppContext`) se zpracují jednou po načtení prostoru:
  - neplatná: hláška „Pozvánka už neplatí…“ a token zmizí z adresy;
  - výpadek sítě: hláška a token zůstane pro další pokus;
  - ve všech případech zůstane hash stránky.
- **`src/design/controls.css`** přebíjí starší styly `:hover` u všech variant tlačítek. Ikonová tlačítka si ponechají šedé podbarvení pod myší.

### Ověření

- `npm run test:auth` prošel **27 kontrolami** s falešnou Supabase Auth na desktopu 1440 a iPhonu 390. Ověřuje:
  - prázdný formulář a neplatný e-mail;
  - špatné heslo česky, zobrazení hesla a přihlášení s návratem na `#tasks`;
  - odkaz na neznámý účet a odeslaný odkaz s `next=project-detail?id=p1`;
  - pozvánku, pravidla hesla, existující účet a registraci se jménem a pozvánkou;
  - zapomenuté heslo s `reset=1`, nové heslo platné i vypršelé a chybu odkazu;
  - světlý motiv, úklid `?next=` a hover tlačítka bez starého přechodu.
- `scripts/rls-live/check-auth-live.mjs` prošel živě **16/16**. Neposlal žádný e-mail: odkazy vytvořil přes generate_link a kontroloval přesměrování. Ověřil:
  - špatné heslo česky a odkaz pro neexistující účet, který účet nezaloží;
  - přesměrování na produkci s `next` i pozvánkou;
  - skutečný formát použitého odkazu, který aplikace přeloží na „vypršel nebo už byl použit“;
  - obnovu hesla a odmítnutí cizí adresy přesměrování;
  - zprávu serveru u neplatné pozvánky.
  
  Dočasné heslo účtu C bylo nahrazeno náhodným.
- Snímky jsou v `scratch/etapa7-prihlaseni/`.

## První spuštění

### Co se změnilo

- **Průvodce** (`src/components/OnboardingWizard.jsx`) je teď `Dialog` nového stylu v `DesignRoot`, bez emoji a vložených stylů. Na iPhonu se otevírá jako spodní okno. Má tři kroky:
  1. **Prostor a vzhled.** Název prostoru se kontroluje a ukládá jen vlastníkovi; člen vidí název bez pole. Vzhled nabízí podle zařízení, světlý nebo tmavý a hned se projeví (dřív jen tmavý/světlý přes `setDk`).
  2. **Upozornění e-mailem.** Mění jen e-mailová upozornění. Push v průvodci nezapínáme, protože vyžaduje povolení prohlížeče. Při chybě uložení zůstane krok otevřený s *Zkusit znovu* a *Nechat na později*; dřív se pokračovalo, jako by se uložilo.
  3. **Hotovo.** Shrnutí odpovídá tomu, co se opravdu uložilo.
- **Kdy se průvodce ukáže** (`src/onboarding/onboarding.js`): jen když je profil načtený a nemá `onboarded_at`. Když se profil nenačte, průvodce se neukáže, aby se nevrátil už nastavenému účtu.
- **Dokončení i přeskočení** (Escape, křížek, *Přeskočit průvodce*, *Začít*) volá `completeOnboarding` v `AppContext`:
  - hned uloží čas do `localStorage` pod klíčem s ID uživatele;
  - pak ho zapíše do `user_profiles.onboarded_at` přes `src/services/onboardingService.js`.
  
  Dřív se zapisovalo jen po dotazu na existenci sloupce a hlavně do sdíleného klíče bez uživatele, takže druhý účet ve stejném prohlížeči průvodce neviděl.
- **Karta První kroky** (`src/components/GettingStartedCard.jsx`) má nový styl a nové kroky: vlastní úkol, projekt, poznámka a plán dne s AI.
  - Ukázková data založená do prázdného prostoru se nepočítají.
  - Karta se ukazuje 14 dní po dokončení průvodce; zavření platí pro konkrétní účet.
  - V úplně prázdném prostoru ji nahrazuje uvítání přehledu, aby nebyla dvě najednou.
- **Spodní mobilní lišta** má nejvyšší `z-index` a překrývala tlačítka spodního okna. Dokud je otevřený dialog nového stylu, lišta se skryje (`src/shell/shell.css`).

### Ověření

- `npm run test:onboarding` prošel **15 kontrolami** s falešnou Supabase na desktopu 1440 a iPhonu 390:
  - celý průvodce s prázdným názvem, uložením názvu a okamžitým vzhledem;
  - chyba uložení upozornění a nový pokus, zápis jen e-mailových polí;
  - zápis `onboarded_at` a žádný návrat po obnovení stránky;
  - přeskočení Escapem, člen bez přejmenování, chyba načtení profilu;
  - karta První kroky: počítání bez ukázkových dat, akce a trvalé zavření.
- Prošly i `test:boot`, `test:auth`, `test:shell`, `test:design`, `test:profile`, `test:appearance` a `test:notes`. Snímky jsou v `scratch/etapa7-prvni-spusteni/`.

## Barva startu podle akcentu

- `public/boot-theme.js` přečte akcent z `mt3:settings` ještě před aplikací a nastaví `data-boot-accent`. Bez nastavení je jantarový (výchozí akcent aplikace).
- Akcent nového stylu (zelená, žlutá, broskvová, mono) se použije, jen když je v rozšíření jediný účet a sedí ke starému klíči. Jinak platí starý klíč.
- Barvy v `index.html` odpovídají `--zt-action` v `src/design/tokens.css`. Shodu hlídá `npm run test:boot`, teď 19 kontrol. Vlastní barvu start nezná a ukáže smaragdovou.

## Otevřené otázky (návrh, nedělat bez rozhodnutí)

- **Offline mezipaměť dat:** doporučení je nezavádět (jediný uživatel, riziko dat v zařízení po odhlášení). Dnes se data offline neukládají, takže offline studený start vždy skončí stavem „Jsi offline“. Uložení dat do zařízení by bylo potřeba promyslet kvůli soukromí a odhlášení.
- **Zápisy offline:** úpravy se dnes optimisticky ukážou a po chybě vrátí. Lišta upozorňuje, že je nejde uložit. Zablokování úprav offline je otevřená otázka.
