# Etapa 3 – Navigace a globální hledání · výsledek (Claude, 18. 12. 2026)

Větev `claude/zentero-izolace`. Plán a rozhodnutí: [etapa-3-plan.md](etapa-3-plan.md). Předloha: `scratch/zentero-navigace/`.

Nový obal je od 18. 12. 2026 **výchozí ve vývoji i v produkci** (schváleno Michalem). Nouzově jde vypnout buildem s `VITE_NAV_PILOT=false`, v jednom okně přes `?nav=0`. Starý obal (`AtlasSidebar`, `AtlasTopBar`, `MobileNav`, `CommandPalette`, `NotificationBell`) zůstává v kódu jako záloha.

Klávesové zkratky jsou vypsané jen v přehledu, který otevírá položka **Zkratky** dole v levém panelu. Hledání, horní lišta, nabídka účtu ani zvonek je neukazují (úprava `c5df975`).

## Commity

| Commit | Část |
|---|---|
| `9c8a5e3` | Plán a navigační model (`src/navigation/model.js`) |
| `89ff5cc` | Obal: panel, horní lišta, přepínač prostoru, účet, mobilní záhlaví a lišta |
| `d5ad473` | Hledání (⌘K, `/`), rozsahy, prefixy, nedávné a uložené, serverový rozsah přes RLS |
| `fd60bef` | Centrum upozornění: zvonek s náhledem a stránka `#notifications` |
| (poslední) | Ověření PWA, dokumentace, ROADMAP, README |

## Co je hotové

**Navigační model** (`src/navigation/model.js`). Jedna definice cílů pro panel, mobil, hledání i zkratky. Zkratky `g` + klávesa drží dosavadní písmena: `h` Přehled, `q` Rychlý seznam, `j` Projekty, `t` Úkoly, `p` Plán, `s` Štítky, `n` Poznámky. Nově `i` Upozornění a `m` Tým. **Oprava staré chyby:** jednopísmenné zkratky `n` a `t` se zpracovaly dřív než sekvence, takže `g n` a `g t` nikdy nefungovaly.

**Obal** (`src/shell/`):
- Postranní panel 232 px, sbalitelný na 76 px, na tabletu (768–1023 px) úzký automaticky. Obsahuje počty, aktivní projekty, Tým a Zkratky.
- Horní lišta: přepínač prostoru (pevné sloupce dlaždice · název · role · ✓, nový prostor, Tým, nastavení jen pro vlastníka a správce), pole hledání, motiv, zvonek, nabídka účtu.
- Mobil (< 768 px): záhlaví s prostorem, návratem, hledáním a zvonkem. Spodní lišta Přehled · Úkoly · + · Plán · Více. Nabídka Více obsahuje hledání, ostatní sekce, prostory, motiv a odhlášení.
- Nové stránky jen v pilotu: `#team` (Nastavení → Členové) a `#notifications`.

**Návrat.** Po skoku z hledání nebo z upozornění nabídne lišta „← Zpět na …“. Bod návratu patří jen jednomu účtu a prostoru (`returnPointFor`) a běžná navigace ho ruší.

**Hledání** (`SearchPalette.jsx`, `search.js`, `searchMemory.js`, `services/searchQuery.js`):
- Otevírá se `⌘K` / `Ctrl+K` (dřív byla zkratka jen napsaná v rozhraní, ale nefungovala) nebo `/`. Ovládá se šipkami, Enterem a Escapem; pole je combobox s `aria-activedescendant`.
- Rozsahy Vše, Úkoly, Projekty, Poznámky, Lidé, Štítky, Rychlý seznam, Příkazy. Prefixy `>` příkazy, `@` lidé, `#` projekty.
- Hledá bez diakritiky, i ve štítcích a spolupracovnících úkolu. Smazané (Koš) se nehledá, hotové se řadí níž.
- Nedávno otevřené a uložená hledání se ukládají pod klíčem `zentero-navigation-v1:<účet>:<prostor>`. Nedávná položka zmizí, jakmile položka v datech přestane existovat.
- Přepínač **Všechny prostory** hledá na serveru v ostatních členských prostorech (úkoly, projekty, poznámky přes `ILIKE`). Odpověď nese token, takže pozdní odpověď staršího dotazu nebo jiného prostoru se zahodí. Výsledek z jiného prostoru nejdřív transakčně přepne prostor a pak otevře položku.

**Upozornění** (`notifications.js`, `useNotifications.js`, `Bell.jsx`, `NotificationsPage.jsx`):
- Odvozují se z dat prostoru, bez nového backendu: připomínky (`remind_at` už nastal), termíny po / dnes / zítra, úkol přiřazený mně jiným členem (`created_by` ≠ já; `normalizeTask` nově nese `createdBy`) a Rychlý seznam k roztřídění.
- Stav přečteno, odloženo (3 h / zítra 8:00) a vyřízeno je lokální pro účet a prostor. Zvonek a stránka ho sdílejí a záznamy starší 30 dní se mažou. Změna termínu vytvoří nové upozornění.
- Na desktopu zvonek otevře náhled 5 položek, na mobilu rovnou stránku. Stránka nabízí filtry Vše / Nepřečtené / Termíny / Přiřazené mně / Rychlý seznam a hromadné přečtení.

## Ověření

| Kontrola | Výsledek |
|---|---|
| `npm run lint` | 0 chyb (2 starší varování v `TaskDrawer.jsx`, `WeeklyCleanup.jsx`) |
| `npm test` | 43 souborů / 325 testů. Nové: model 7, hledání + paměť + serverový dotaz 16, upozornění 7 |
| `npm run build` | OK |
| `npm run test:shell` (Playwright, falešná Supabase) | **109/109** při 1440, 1240, 900, 768, 767, 390 a 320 px |
| `scripts/rls-live/check-search.mjs` (živá DB, testovací účty, po sobě uklízí) | **10/10** |
| Stávající prohlížečové kontroly (`test:design`, `tags`, `tags-advanced`, `trash`, `team`, `delivery`, `workspace`, `profile`, `appearance`) | všechny OK s pilotem; `design`, `workspace`, `team` OK i bez pilota |

Co `test:shell` pokrývá na každé šířce:
- vykreslení bez přetečení (obal, nabídky, paleta, upozornění);
- aktivní položka a zkratka `g n`; mobilní lišta, nabídka Více a lišta celá v okně;
- iOS PWA (`html.pwa-standalone`): neprůhledná lišta, `--nav-system-overdraw` 0px, spodek 0px;
- přepnutí prostoru uloží volbu a ukáže jen data nového prostoru; Escape zavře nabídku a vrátí fokus;
- ⌘K a `/`, hledání bez diakritiky, `#projekt` → Enter → „Zpět na Přehled“ vrátí zpět;
- Všechny prostory (s názvem prostoru), zahození pozdní odpovědi (zpožděná odpověď 1,5 s), otevření výsledku z jiného prostoru;
- po přepnutí prostoru se neukáží nedávné ani výsledky původního prostoru;
- zvonek s počtem, náhled, vše přečteno, stránka, vyřízení přežije obnovení stránky, návrat z upozornění.

Co `check-search.mjs` ověřuje živě. Účet C je členem sdíleného prostoru, účet A má navíc dočasný soukromý prostor:
- C nenajde úkol, projekt ani poznámku z cizího prostoru, ani když jeho ID podstrčí do dotazu. Vyřazuje je RLS, ne klient.
- Koš se nehledá a `%_` nevrátí všechno.
- Po odebrání z prostoru C nenajde nic.
- A najde vše ve svých prostorech a seznam prostorů výsledky omezuje.

**Živá kontrola obalu** (`scripts/rls-live/check-shell-live.mjs`, 18. 12. 2026, **28/28**). Lokální aplikace běží proti živé DB jako testovací účet C. Účet je členem sdíleného prostoru a vlastní dočasný druhý prostor. Na 1440 a 390 px kontrola ověřuje:
- upozornění „Termín dnes“ a „Přiřazeno tobě“ ze skutečných úkolů;
- lokální hledání jen v aktivním prostoru a *Všechny prostory* přes RLS s názvem prostoru;
- přepnutí prostoru z výsledku, které vydrží i obnovení stránky;
- izolaci úkolů i hledání po přepnutí a návrat přepínačem;
- konzoli bez chyb.

Po běhu nezůstala v DB žádná data. Opravena zkratka dlaždice prostoru („Zentero – test“ ukazovalo „Z–“).

Snímky jsou ve `scratch/etapa3-shell/` (mimo Git).

## Známá omezení a co dál

- **Serverové hledání nepracuje bez diakritiky.** `ILIKE` rozlišuje „mleko“ a „mléko“; lokální hledání v aktivním prostoru diakritiku ignoruje. Odstranění by chtělo migraci s `unaccent` a indexem, což je změna DB ke schválení.
- Serverové hledání pokrývá úkoly, projekty a poznámky (jen název poznámky). Štítky, lidi a Rychlý seznam hledá jen v aktivním prostoru.
- Upozornění jsou v rámci aktivního prostoru. Počet nepřečtených v ostatních prostorech přepínač zatím neukazuje; vyžadovalo by to načítat data všech prostorů.
- Zmínky a komentáře v upozorněních nejsou, protože ta data zatím neexistují.
- Upozornění „Přiřazeno tobě“ potřebuje `created_by` u úkolu. Starší úkoly bez něj spadnou na `owner`.
- Stav upozornění je jen v tomto prohlížeči, nesynchronizuje se mezi zařízeními.
- Odkazy `#tasks?f=…` na uložený filtr model umí (`buildRoute`, `parseRoute`), ale `AppContext` je zatím nepoužívá. Návrat na filtr pro Úkoly funguje jen v rámci jednoho okna.
- Tokeny `src/design` jsou omezené na `[data-zt]` (stránky), proto obal používá `--zt-*` s náhradou na proměnné starého motivu. Barvy tak sledují současný přepínač motivu aplikace.

## Aktualizace vzhledu 2.10.0 (22. 12. 2026)

Schválená varianta C používá v desktopovém panelu jemně prosvětlenou aktivní položku s barevným piktogramem. Mobilní varianta A je plovoucí ikonová lišta vysoká 46 px. Tlačítka mají alespoň 44px dotykovou plochu, aktivní položka tečku a plus sytý kruh. Počty položek zůstávají dostupné čtečkám obrazovky. Nastavení omezené průsvitnosti vrací plný povrch.

V PWA zůstává kořen neprůhledný a `--nav-system-overdraw` nulový. Bezpečné odsazení je u plovoucí lišty vně povrchu přes `--nav-bottom-gap`; starý obal `?nav=0` ponechává původní geometrii. Prohlížečový test simuluje i hodnotu bezpečného okraje 34 px. Chování skutečné nainstalované aplikace na iPhonu je třeba ověřit na zařízení.
