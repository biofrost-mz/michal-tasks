# Etapa 9 · Přechod na nový vzhled (příprava)

Stav k 18. 12. 2026. Zatím jen inventura a plán, nic se nemaže ani nezapíná. Zapnutí každé skupiny v produkci je samostatný krok a potřebuje Michalův souhlas.

## 1. Co dnes běží v produkci

Ověřeno porovnáním produkčního balíčku s místním buildem bez pilotních proměnných. Části `NotesPage`, `QuickTodosPage`, `TagsPage`, `AdminPage` a `WorkspaceSettingsPage` mají na produkci **stejný hash i velikost** jako build, ve kterém je každý `VITE_*_PILOT` vypnutý. Produkce tedy žádnou pilotní proměnnou nastavenou nemá. Pilotní kód se při buildu vyřadí.

| Oblast | Přepínač | V produkci | Kontrola | Kdo |
|---|---|---|---|---|
| Obal, navigace, hledání (etapa 3) | `VITE_NAV_PILOT` (zapnutý, vypnutí `=false` nebo `?nav=0`) | **nový** | `test:shell` | Claude |
| Start, přihlášení, první spuštění (etapa 7) | bez přepínače | **nový** | `test:boot`, `test:auth`, `test:onboarding` | Claude |
| Administrace, statistiky a uživatelé (etapa 8) | bez přepínače | **nový** | `test:admin`, `test:admin-users` | Claude |
| Koš v administraci | `VITE_TRASH_PILOT` | starý | `test:trash` | Codex |
| Nastavení → Vzhled, galerie | `VITE_APPEARANCE_PILOT` | starý → zapnuto v kódu (3c) | `test:appearance` | Claude |
| Můj profil | `VITE_PROFILE_PILOT` | starý → zapnuto v kódu (3c) | `test:profile` | Claude |
| Pracovní prostor | `VITE_WORKSPACE_PILOT` (i výchozí hodnoty v QuickAdd a detailu) | starý | `test:workspace` | Claude |
| Doručování upozornění | `VITE_DELIVERY_PILOT` | starý → zapnuto v kódu (3c) | `test:delivery` | Claude |
| Členové týmu | `VITE_TEAM_PILOT` | starý → zapnuto v kódu (3c) | `test:team` | Claude |
| Štítky | `VITE_TAGS_PILOT` | starý („Tagy“) | `test:tags`, `test:tags-advanced` | Codex |
| Rychlý seznam | `VITE_QUICK_PILOT` | starý | `test:quick` | Codex |
| Poznámky a šablony | `VITE_NOTES_PILOT` | starý | `test:notes` | Codex |
| Detail úkolu (etapa 5) | zatím na větvi `codex/zentero-etapa5` | — | `check-task-detail.mjs` | Codex |

Velká část hotové práce tak uživatel zatím nevidí. Hlavním obsahem etapy 9 je postupné zapnutí skupin, ne jen mazání starých stylů.

## 2. Postup zapínání

Postupuje se stejně jako u navigace, kterou Michal schválil 18. 12.:
- přepínač se v kódu přepne na „zapnuto, pokud není `=false`“;
- zůstane nouzové vypnutí proměnnou ve Vercelu a parametrem v adrese pro jedno okno.

Na rozdíl od nastavení proměnné ve Vercelu je tak stav vidět v Gitu.

Navržené pořadí, od nejmenšího rizika:

1. **Nastavení účtu:** Vzhled, Profil, Doručování, Tým a Prostor. Mají vlastní stránky a nemění data úkolů. Prostor mění i výchozí hodnoty v QuickAdd a detailu úkolu, proto jde v této skupině poslední.
2. **Štítky a Koš.** Až po Codexově začlenění `main` a s jeho souhlasem.
3. **Rychlý seznam a Poznámky.** Mají vysoký provoz, proto až po stabilizaci 1 a 2.
4. **Detail úkolu (etapa 5).** Až po kontrole Codexových migrací (`20261219140000`, `20261219150000`) podle `supabase/tests/RLS_CHECKLIST.md` a po jejich schváleném nasazení.
5. **Plánování a Přehled (etapa 6).** Až po etapě 5, protože stojí na stejném modelu úkolů.

U každé skupiny:
1. Spustit její prohlížečovou kontrolu, `test:shell`, lint, testy a build.
2. Vydat jednu verzi.
3. Den sledovat `client-error-log` v Administraci.
4. Teprve potom pokračovat další skupinou.

## 3. Aktualizace PWA (opraveno 18. 12.)

**Nález ověřený v prohlížeči** dvěma produkčními buildy za sebou:
- Nový service worker se aktivoval hned při instalaci a všem oknům poslal `FORCE_RELOAD`. Otevřená aplikace se po každém nasazení sama načetla znovu, takže rozepsaný text zmizel. Lišta „Je dostupná nová verze“ se nikdy neukázala.
- Stránka se sama znovu načetla i při úplně prvním otevření.

**Oprava:**
- `src/sw.js`: nová verze čeká na zprávu `SKIP_WAITING`. Okna už nedostávají `FORCE_RELOAD`.
- `src/main.jsx`:
  - stránka se znovu načte jen při výměně verze, ne při první instalaci;
  - nová verze, která čeká už při startu, se použije hned, protože ještě nic není rozepsané;
  - aplikace kontroluje novou verzi i při návratu do popředí, což se hodí hlavně pro iPhone PWA.
- `src/boot/AppUpdatePrompt.jsx`: lišta v novém stylu s tlačítky *Později* a *Aktualizovat*. Ukáže se i na přihlašovací obrazovce, protože leží mimo `AuthGate`. Na telefonu je nad spodní lištou.
- Když verzi potvrdí jiné okno, ostatní okna se načtou znovu. U jednoho uživatele je to vzácné a chrání to před starými soubory, které už nová verze nemá.
- `?reset-sw` zůstává jako nouzová cesta.

**Kontrola:** `npm run test:pwa-update` prošel **6/6** na desktopu 1280 a iPhonu 390:
- první instalace nenačte stránku znovu;
- nová verze ukáže lištu a rozepsaný text zůstane;
- po potvrzení běží nová verze.

Dva buildy a snímky jsou v `scratch/pwa-update/`.

**Přechod:** okna se starým service workerem dostanou jednou ještě staré chování. Teprve od další verze platí nové.

## 3b. Oznámení, potvrzení a úklid stylů (18. 12.)

- **Oznámení** (`src/components/Toast.jsx`) a **potvrzení** (`src/components/Confirm.jsx`) jsou v novém stylu:
  - `Notice` a `Dialog` v `DesignRoot`, ikony Lucide, chyba jako `alert`;
  - mazání má červené tlačítko, ostatní akce hlavní;
  - Escape zruší a fokus se vrátí na tlačítko, které potvrzení otevřelo.
- **API se nemění** (`useToast()(zpráva, typ)`, `useConfirm()(zpráva, {confirmLabel, confirmColor, title})`), takže se změnily všechny obrazovky naráz, i Codexovy, bez zásahu do jejich souborů.
- Oba prvky leží nad `AppProvider`, proto vzhled (motiv a akcent) čtou přímo z `mt3:settings` (`src/feedback/settings.js`).
- **Kontrola:** `npm run test:feedback` prošel **6/6** na desktopu v tmavém motivu a na iPhonu ve světlém. Prošly i kontroly obrazovek, které potvrzení a oznámení používají: quick, notes, tags, tags-advanced, trash, workspace, appearance, profile, delivery a team.
- **Úklid `atlas-shell.css`:** odstraněno 42 pravidel s nikde nepoužitými třídami a ze 3 seznamů selektorů jen nepoužitá část, celkem −249 řádků. Třídy `l1`–`l4` zůstávají, skládají se dynamicky v přehledu (`streak-cell`).

## 3p. Verze 2.3.1: obrazovky na telefonu proti návrhům (19. 12.)

Plán, Projekty, Poznámky a Nastavení jsem nafotil na 390 px ve světlém i tmavém motivu a porovnal s návrhy. Plán a Poznámky odpovídají. U Poznámek jde v testovacích datech posoudit jen záhlaví, karty bez dat porovnat nešly. Opraveno:

- Projekty: záložky jako segmentové pilulky (stejné jako Úkoly a Přehled), obálka karty v mřížce 86 px.
- Nastavení: `.sp-layout` na telefonu bez podkladu a rámečku, nadpis 26 px.

## 3o. Verze 2.3.0: telefon – filtry v jednom řádku, menší hero (19. 12.)

- Záložky stavů na telefonu (Úkoly i Přehled) tvoří segmentovaný ovladač: pilulky v podkladové liště, vodorovně posuvné s doznívajícím okrajem. Aktivní pilulka má barvu panelu a počet v barvě akce. Vybrat a Filtry jsou ikony 40 × 40 px ve stejném řádku, text zůstává pro čtečky. Rychlé přidání (+) se na telefonu skrývá, protože je ve spodní liště.
- Hero Hlavního úkolu: menší odsazení a nadpis, Soustředit se jako malá pilulka vpravo dole.
- Hero Přehledu: datum s hodinami v horní řadě, pozdrav 27 px (nejvýš dva řádky), počasí a svátek jako štítek.

## 3n. Verze 2.2.2: stavová lišta „default“ a karty (19. 12.)

- Kryt z verze 2.2.1 na iPhonu nestačil. iOS 26 kreslí rozmazání u `black-translucent` a stránka se zamčeným dokumentem (vnitřní posouvání) ho podle dostupných hlášení neodstraní. `apple-mobile-web-app-status-bar-style` je proto `default`: web view začíná pod neprůhlednou stavovou lištou a `env(safe-area-inset-top)` je 0. Nastavení si iOS čte při přidání na plochu, takže je potřeba ikonu odebrat a přidat znovu. Zdroje: github.com/rexdotsh/ios-pwa-top-blur, quran-app.online/en/blog/ios-status-bar-blur.
- Karty: projekt zarovnaný vlevo. Priorita, řešitel, termín a štítky jsou vždy vidět, prázdné tlumeně jako v návrhu. Výška karty je 226 px.

## 3m. Verze 2.2.1: horní lišta, štítky a načítání (19. 12.)

- **Rozmazaný pruh pod stavovou lištou iOS.** CSS aplikace v horní liště žádný blur nemá. Pruh nejspíš kreslí iOS 26 v PWA přes obsah pod stavovou lištou. Přidal jsem pevný neprůhledný kryt `.zs-statusbar` přes oblast `safe-area-inset-top`. Záhlaví `.zs-mtop` je sticky a záhlaví detailu je neprůhledné bez `backdrop-filter`. Ověřit lze jen na fyzickém iPhonu.
- **Štítky v detailu:** nabídka všech štítků se ukáže až po klepnutí do pole „Přidat štítek…“ nebo při psaní. Vybrané štítky zůstávají vidět.
- **Načítání:** `PageLoading` (`src/components/states/PageLoading.jsx`) se znakem Zentera a běžící linkou nahrazuje textové „Načítám…“ u stránek, nastavení a `LoadingState`.

## 3l. Seznam a karty úkolů, verze 2.2.0 (19. 12.)

- **Mobilní řádek seznamu** má nové výchozí zobrazení „Automaticky“. Pod názvem je termín (po termínu červeně) a projekt, vpravo vlajka priority. Původní volbu jednoho sloupce lze dál nastavit ve Filtrech › Sloupce a mobilní seznam.
- **Karty** podle návrhu: projekt, odhad a na koho čekám pod názvem, další krok s šipkou, stav jako barevný štítek. Podúkoly, priorita a řešitel se ukážou, jen když jsou vyplněné. Termín a štítky jsou dole jen tehdy, když existují.
- **Verze 2.2.0 a okno „Co je nového“.** Novinky jsou v `src/releaseNotes.js`. Okno se po aktualizaci ukáže jednou (`localStorage` `zentero:seen-version`) a znovu je otevře Nastavení › Aplikace › O aplikaci. V testovacím prostředí (bez adresy Supabase nebo s doménou `.invalid`) se samo neotevírá. Pravidlo pro další verze je v `AGENTS.md`.

## 3k. Srovnání s návrhy a doladění (19. 12.)

Návrhy ze `scratch/zentero-*` jsem nafotil vedle produkčního kódu: 16 obrazovek, desktop 1360 px a mobil 390 px. Většina obrazovek odpovídá. Podle dopadu jsem dorovnal tři rozdíly:

- **Detail úkolu podle návrhu 03.1.** Pod podúkoly je skupina **Kontext**: popis, poznámky, přílohy, lidé, průběh a komunikace. Méně častá pole jsou sbalitelné řádky se shrnutím (`DetailFold`, `DetailGroup` v `TaskDetailControls.jsx`). Skupina **Organizace** obsahuje termín, projekt, štítky, řešitele, připomínku a opakování. Dole je pevná lišta se stavem ukládání, duplikováním, smazáním a tlačítkem **Dokončit** / **Vrátit**. Spodní navigace aplikace se nad otevřeným detailem skryje. Logika a zápisy se nezměnily, jen se přeskupilo vykreslení.
- **Termín nového úkolu v projektu** ukazuje český štítek místo prázdného nebo anglického systémového pole. Řazení na mobilu je v řádku „Otevřené“.
- **Nastavení** má místo velké hlavičky (Zpět, nadpis, prostor, role, e-mail) jen drobečkovou navigaci „‹ Nastavení › prostor“. Profil nemá vnější rám a záložky Vzhled a Aplikace mají ikonu.

## 3j. Úniky starého vzhledu do nového (19. 12.)

- **Globální pravidla v `atlas-shell.css` zasahovala do nových stránek.** `.meta, .badge, .tag…` s `!important` dávalo strojopis metadatům úkolů v novém Přehledu a `.due` přidávalo bílý rámeček kolem termínu. Obě pravidla teď platí jen mimo `[data-zt]` a `.zd`.
- **Hlavička Nastavení** (prostor, profil, členové) je bez strojopisu a verzálek. „Zpět“ je tlačítko s ikonou a role má velké počáteční písmeno. Totéž platí pro odznaky rolí a štítek „V přípravě“.
- **Jak to bylo nalezeno:** skript prošel nové stránky a vypsal prvky se strojopisem nebo verzálkami a pravidla starých stylů, která na nich platí. Zbylé shody jsou sdílené `Button` (`ui.css`) a obecné třídy (`.panel`, `.row`), které nové styly přebíjejí. Verzálky zůstávají jen u nadpisu „Aktivní projekty“ v postranním panelu, a to záměrně.
- **Mobilní listy akcí** (`TaskContextSheet` po dlouhém podržení úkolu, `SnoozeSheet` po přejetí doleva) jsou na sdíleném `src/components/sheets/BottomSheet.jsx` (`BottomSheet`, `SheetAction`, styly `sheets.css` se zálohou tokenů). Mají ikony Lucide, tóny z tokenů, zavírají se klávesou Esc a ve vedlejších pohledech mají tlačítko Zpět. Texty sjednocené: „Přidat mezi Top úkoly“, „Vrátit mezi otevřené“.
- **Detail úkolu** (podle snímku z iPhonu): staré třídy `detail-*` braly strojopis z `var(--mono)`, který se objevoval na tlačítku Zpět, u data založení i u štítků ve výběru. `[data-zt]` teď přesměrovává `--mono` a `--font-mono` na `--zt-font`, takže to platí pro všechny nové části. Klávesy v obalu mají pevný strojopis. Termín a Připomínka e-mailem jsou čipy s českým datem (`.td-date`) a pod nimi neviditelný systémový výběr. Prázdné pole na iOS dřív neukazovalo nic, teď „Bez termínu“ a „Vybrat datum a čas“.
- **Audit vyskakovacích oken:** přepínač prostoru, zvonek, hledání, klávesové zkratky, menu účtu, „Více“ na mobilu a „Možnosti úkolu“ už nový styl mají.

## 3i. Okno „Nový úkol“ v novém stylu (19. 12.)

- Okno z tlačítka „Nový úkol“ (postranní panel, mobilní plus, Shift+Enter v rychlém přidání) je nová komponenta `src/components/quickadd/NewTaskDialog.jsx` se styly `newtask.css`. Je postavená na primitivech `Dialog`, `Field`, `SegmentedControl` a `Button` v DesignRoot. Na mobilu se otevírá jako spodní list.
- **Logika se nezměnila.** Stav, ukládání, šablony, AI návrh, AI rozpad na podúkoly, slučování duplicit i předvolby prostoru zůstávají v `QuickAdd.jsx`, který zhubl z 2170 na 877 řádků.
- **Zmizelo:** monospace popisky velkými písmeny, emoji ✨ a 🟢🟡🔴 a fialový gradient.
- **Termín** je čip s českým datem („ne 20. 12.“) a pod ním neviditelný systémový kalendář. Formát už nezávisí na jazyku prohlížeče (dřív se ukazovalo mm/dd/yyyy).
- **Rozepsaný úkol** se při zavření (Esc, křížek, Zrušit) nejdřív potvrdí. Prázdné okno se zavře hned.
- **Kontrola:** test:quick, workspace, tasks, etapa5, dashboard, shell a design (selektor `.nt-root .zt-dialog` místo `.modal-dialog`).
- **AI plán dne** (`AIDailyPlan.jsx`, styly `src/components/dailyplan/dailyplan.css`) má nový vzhled: ikona Lucide místo ✨, bez gradientů a štítku „AI“. Zmíněné úkoly jsou čipy, Top úkoly mají hvězdičku místo ⭐ a chyby mají tón z tokenů. Logika, cache a izolace prostorů se nezměnily. Tokeny mají záložní hodnoty, takže okno funguje v novém i starém Přehledu. Selektory mají předponu `.adp`, aby je nepřebily obecné styly `.zd`.

## 3h. Všechny piloty zapnuté (19. 12.)

V produkčním buildu jsou zapnuté všechny `VITE_*_PILOT`: k dřívějším přibyly Plán, Revize, Přehled (etapa 6), Úkoly, Projekty (etapa 5), Rychlý seznam a Poznámky (etapa 4). Nouzové vypnutí každého zvlášť: `VITE_<X>_PILOT=false` ve Vercelu a nové nasazení. Tabulka v §1 popisuje stav před tímto krokem.

## 3g. Spodní lišta, prázdné stavy a AI přes službu (19. 12.)

- **Mobilní lišta (`src/shell/`):** v PWA má řádek 52 px místo 44 px, ikony 19 px a plus se do lišty vždy vejde (dřív přetékal a iOS ho ořízl). Počty jsou tlumené štítky vpravo nad ikonou, uvnitř lišty. Červený štítek zůstává jen u zvonku.
- **Prázdné stavy a načítání:** `EmptyState` a `Skeleton` mají nový styl v `src/components/states/states.css`. Místo ilustrací ikona Lucide v jemném čtverci, tlačítko s plusem. Barvy z tokenů `--zt-*` s náhradou za původní proměnné, takže fungují i na stránkách mimo DesignRoot. API komponent se nezměnilo. Staré styly v `atlas-shell.css` jsou odstraněné.
- **AI volání:** všechny komponenty volají Edge funkce přes `src/services/aiService.js` (`invokeAiFunction`, `invokeAiDailyPlan` a další). Přímé `supabase.functions.invoke` zůstává jen v `src/supabase.js`.

## 3f. AI pomocník v detailu úkolu (19. 12.)

- `AITaskAssist` je v novém stylu a sedí do nového detailu. Tokeny `--zt-*` mají záložní hodnoty pro starý detail.
- **Logika** je v `src/ai/taskAssist.js` s testy. AI se volá přes `aiService` (`invokeTaskOptimize`, `invokeAiTaskAssist`), ne přímo z komponenty.
- **Návrh se vždy jen ukáže**, úkol se změní až po potvrzení. Platí tato pravidla:
  - existující popis se nepřepíše bez volby, nabízí se *Přidat k popisu* nebo *Nahradit popis*;
  - podúkoly se nezdvojí;
  - projekt i štítky se přiřadí jen existující (smazané projekty AI nevidí);
  - nové štítky z akce *Štítky* jsou předem označené „nový“;
  - odhad z *Vylepšit úkol* se zapíše do `estimate_minutes`, jen když úkol odhad nemá;
  - neznámá priorita nebo prázdná odpověď se odmítne.
- **Přepnutí úkolu během čekání** na AI návrh zahodí. Pozorovatel sekci nevidí. Odstraněna jsou emoji.
- **Kontrola:** `npm run test:task-assist` 11/11 (1440, 390 a 320 px jako pozorovatel, falešná AI).

## 3e. Skupina 2 zapnutá v produkci (19. 12.)

- **Prostor**, **Štítky** a **Koš** mají v produkčním buildu výchozí `true` (`vite.config.js`, `on()`).
- Spolu s nimi je v produkci od stejného dne nový detail úkolu z etapy 5.
- **Nouzové vypnutí:** ve Vercelu `VITE_WORKSPACE_PILOT=false`, `VITE_TAGS_PILOT=false` nebo `VITE_TRASH_PILOT=false` a nové nasazení. Build s vypnutými přepínači neobsahuje `SpaceSettings`, `TagStudio` ani `TrashStudio`.
- **Živá DB (jen čtení):** existují funkce `tag_studio_change`, `create_workspace_invite` a `accept_workspace_invite`. Smí je volat `authenticated`, `anon` ne. Migrace se nemění.
- **Kontroly proti `main` s etapou 5:** `test:workspace`, `test:tags`, `test:tags-advanced`, `test:trash`, `test:etapa5`, `test:shell`, `test:pwa-update`, `test:quick`, 414 jednotkových testů, lint a build.
- **Neověřeno:** fyzický iPhone a souběžná práce na dvou zařízeních. Šablony a předvolby AI v Prostoru se ukládají místně v prohlížeči.

## 3d. Chybové obrazovky, zkratky, týdenní úklid a AI třídění (19. 12.)

- **Chybové obrazovky** (`ErrorBoundary`, `src/feedback/ErrorFallback.jsx`) jsou v novém stylu:
  - chyba sekce je `Notice` uvnitř stránky, ostatní části běží dál;
  - chyba aplikace zabere celou obrazovku a podle motivu nabídne *Zkusit znovu* a *Načíst stránku znovu*;
  - technické detaily jsou sbalené.
- **Nově se chyby zapisují do logu** jako `render_error` se sekcí a stackem. Dřív se chyba zachycená Reactem do chybového logu v Administraci nedostala. Redakce tajemství proběhne v `errorLogsService`.
- **Klávesové zkratky** (`ShortcutHelper`) jsou `Dialog` s `kbd` a odstraněno je 121 řádků starého CSS. Opraveno zobrazení klávesy „/“ pro hledání.
- **Týdenní úklid** (`WeeklyCleanup`):
  - výběr úkolů a čtení odpovědi AI jsou v `src/cleanup/cleanup.js` s testy;
  - AI se volá přes `aiService` místo přímého `supabase.functions.invoke`;
  - bez emoji; „Smazat“ je nově „Do koše“, protože úkol jde do koše;
  - *Ponechat vše* ukáže jedno oznámení místo jednoho za každý úkol;
  - čtenář prostoru vidí jen stav bez akcí;
  - AI dostane nejvýš 15 úkolů bez popisu a doporučení přijme jen ke známým úkolům.
- **AI třídění** (`AIInboxTriage`):
  - mapování návrhů je v `src/cleanup/triage.js` s testy;
  - doplňuje jen chybějící údaje a jen existující projekty a štítky; smazané projekty AI nevidí a opakovaný návrh se ignoruje;
  - nový styl, výběr návrhů zaškrtnutím;
  - v hledání je opravený popisek z „AI roztřídit Rychlý seznam“ na „Roztřídit úkoly pomocí AI“.
- **Oznámení na telefonu** se při otevřeném spodním okně zobrazí nahoře, aby nezakryla jeho tlačítka. Dialogy nastavují pevnou šířku jen od 768 px, takže na telefonu zůstávají přes celou šířku.
- **Kontroly:**
  - `npm run test:feedback` 10/10 (oznámení, potvrzení, chyba sekce a aplikace, log bez tajemství);
  - `npm run test:cleanup` 6/6 (úklid a třídění na desktopu i iPhonu, falešná AI);
  - `test:shell` 109 včetně zkratek.

## 3c. Skupina 1 zapnutá v produkci (19. 12.)

- Ve `vite.config.js` je pro produkční build výchozí hodnota `true` u `VITE_APPEARANCE_PILOT`, `VITE_PROFILE_PILOT`, `VITE_DELIVERY_PILOT` a `VITE_TEAM_PILOT`.
- `VITE_WORKSPACE_PILOT` zůstává vypnutý, protože mění i výchozí hodnoty v QuickAdd a detailu úkolu, na kterých teď pracuje Codex.
- Build teď obsahuje `AppearanceSettings`, `ProfileSettings`, `DeliverySettings` a `TeamSettings`. `SpaceSettings` v něm není.
- **Nouzové vypnutí:** ve Vercelu `VITE_<SKUPINA>_PILOT=false` a nové nasazení.
- **Před zapnutím ověřit na iPhonu:** Vzhled, Profil, Upozornění a Členy. Hlavně push upozornění, které v testech jde jen simulovat.

## 4. Postup návratu

| Rozsah | Jak |
|---|---|
| Jedno okno | `?nav=0`, případně parametr dané skupiny (`?notes=0`, `?quick=0` …) |
| Jedna skupina | ve Vercelu `VITE_<SKUPINA>_PILOT=false` a nové nasazení |
| Celé vydání | Vercel → Deployments → Instant Rollback na předchozí verzi. Starší `sw.js` se v prohlížečích nainstaluje sám. |
| Zaseklá mezipaměť | `?reset-sw` odregistruje service worker a smaže mezipaměti |

Přepínače mění jen rozhraní. Data i oprávnění zůstávají stejná. Nastavení nového vzhledu se ukládá do rozšíření `zentero.ui.v1` v `mt3:settings` a starý vzhled ho ignoruje.

## 5. Staré styly a komponenty

- `src/styles/atlas-shell.css` má 3604 řádků a 377 tříd, z toho 40 se ve zdrojích nikde nevyskytuje. Jsou to kandidáti na první úklid:
  - `sb-foot*`, `sb-logo`, `sb-nav-icon`, `sb-shortcuts-btn`, `sb-dk-toggle`, `sb-cal-h`;
  - `modal-header/body/footer/title`, `glass-overlay`, `glass-panel`, `splash-overlay`;
  - `dash-task-card`, `filter-chip`, `status-pill`, `sync-status`, `tb-user-menu`, `check-pop`, `check-ripple`, `hl-svatek`, `hl-stat-f`, `kicker`, `serif`, `tabular`, `l1`–`l4` a další.
- `src/styles/ui.css` (175 řádků) má jen zdánlivě nepoužité třídy `btn--*` a `input-wrap--*`. Skládají se dynamicky v `Button.jsx`, takže zůstávají.
- **Jen záložní cesta navigace** (`?nav=0`): `AtlasSidebar`, `AtlasTopBar`, `MobileNav`, `CommandPalette`, `NotificationBell` a `WorkspaceSwitcher`. Smazat je lze, až Michal rozhodne, že návrat ke staré navigaci už není potřeba. S nimi zmizí i většina `sb-*` a `tb-*` ve `atlas-shell.css`.
- **Bez nového návrhu, mimo etapy 5 a 6:** `Toast`, `Confirm`, `ErrorBoundary`, `EmptyState`, `Skeleton`, `AppUpdatePrompt`, AI okna (`AIInboxTriage`, `AITaskAssist`, `WeeklyCleanup`) a `ProjectChatPanel`. Jsou malé a sdílené, podle pravidla „nový styl rovnou“ je převede Claude. Do souborů etapy 5 nezasahují.
- **Patří do etap 5 a 6:**
  - etapa 5: `TasksPage`, `ProjectsPage`, `TaskDrawer`, `QuickAdd`, `SwipeTaskCard`;
  - etapa 6: `DashboardPage`, `TimelinePage`, `AIDailyPlan`.

Mazání postupuje po skupinách, vždy až po stabilizaci zapnuté skupiny. Před mazáním se spustí `test:design` a `test:shell` a v nich kontrola, že se nezměnil vzhled nových obrazovek.

## 6. Kontrolní seznam vydání

- [ ] Zapnutá skupina, její kontrola a čísla výsledků
- [ ] `npm run lint`, `npm test`, `npm run build`
- [ ] `test:shell`, `test:boot`, `test:design`
- [ ] iPhone PWA: spodní lišta a bezpečná oblast (AGENTS.md §4), `test:pwa-update`
- [ ] Den bez nových chyb v `client-error-log`
- [ ] Zapsaný postup návratu pro danou verzi (commit, proměnná)
