# Zentero · plán sjednocení rozhraní

**17. 12. 2026 · pracovní návrh k implementaci.** Připraveny jsou podklady, referenční vzorník a pořadí prací. Produkční rozhraní a data se tímto dokumentem nemění.

**Stav realizace** · [Etapa 0 v Reactu a výsledky kontrol](etapa-0.md) · [Etapa 1 a ověření Vzhledu](etapa-1.md) · [Etapa 2 a Můj profil](etapa-2-profil.md) · [Etapa 2 a Pracovní prostor](etapa-2-prostor.md) · [Etapa 2 a Doručování upozornění](etapa-2-dorucovani.md) · [Etapa 2 a Členové týmu](etapa-2-tym.md) · [Etapa 2 a Štítky](etapa-2-stitky.md) · [Etapa 2 a Koš](etapa-2-kos.md). Zjištění v první části zachycují stav před implementací.

První implementovanou sekcí je **Vzhled** se zachováním dnešních voleb uživatele. Po ověření přeneseme stejné prvky do ostatních částí. Přehled přijde na řadu po úkolech a plánu, protože jejich řádky, filtry a výpočty přímo používá.

- [Vizuální a interakční pravidla](pravidla.md) · [Návrh proměnných CSS](tokens.css) · [Etapy a podklady pro vzorník](etapy.json)
- [Výchozí roadmapa](../../ROADMAP.md) · [Pokyny projektu](../../AGENTS.md)
- Lokální HTML otevři v `scratch/zentero-system/preview.html`. Záložka **Návrhy** odkazuje na původní samostatné ukázky. Složka `scratch` je mimo Git. Přenosná kopie má stejnou adresářovou strukturu. Při práci pouze z Gitu slouží jako reference tato specifikace a tabulka níže.

## 1. Co je potřeba sjednotit

| Zjištění ve výchozí revizi `f27d4d2` | Praktický dopad a rozhodnutí |
|---|---|
| `src/main.jsx` načítá `index.css`, `tokens.css` a `ui.css`. Přes `App.jsx` vstupuje také `atlas-shell.css` s vlastními globálními barvami a fonty. Další palety jsou v `theme.js` a `AppContext.jsx`. | Samotná výměna barev v jednom souboru by změnila některé obrazovky a jiné ponechala původní. Nová vrstva má vlastní názvy a jeden převod nastavení. Každou starou proměnnou odstranit až po ověření posledního použití. |
| `src/components/ui` obsahuje Button, Input, Badge, Panel a SectionLabel. Vedle nich existují lokální tlačítka, vlastní SVG v Icon, vložené styly i vlastní dialogy. | Zachovat veřejná rozhraní existujících prvků, přidávat varianty a testy. Statické HTML ani jeho ukázková data nekopírovat do stránek. |
| `AppContext` čte `mt3:settings`, normalizuje staré `dk`, nastavuje akcent, hustotu a omezený pohyb. Dnešní výchozí volby jsou tmavý režim a amber. | Nový Forest navrhuji pro nové profily. Stávající volby zachovat včetně explicitního amber. Nedovozovat z hodnoty, že uživatel nic nevybral. |
| `AttachmentsMiniList.jsx` uvádí 25 MB, `attachmentService.js` odmítá soubor nad 10 MB. | Než nasadíme nové pole přílohy, použít `MAX_ATTACHMENT_BYTES` a `validateAttachmentFile` i pro text a kontrolu ve formuláři. Test na hranici a o bajt výš. |
| `Toast.jsx` odstraňuje zprávy po 2,8 nebo 5,5 s. `Confirm.jsx` přijímá text a barvu akce. Návrhy ukazují opakování, historii i návrat změny. | Nejdřív provést převod starých volání. Akci Vrátit nabízet jen pro operaci se skutečnou inverzí a ověřit, že nepoškodí novější úpravu. |
| Některé návrhy ukládají data jen do paměti nebo vlastního úložiště. | Pro každou akci zaznamenat původ dat, oprávnění, zápis, selhání a dostupnost po obnovení. Demonstrace úspěchu nesmí přejít do skutečného klienta. |

Kontrola pracovala s lokálním repozitářem. Lokální ukazatel `origin/main` byl o jeden commit napřed (import Icon v TasksPage). Před první změnou aplikace ověřit aktuální větev, začlenit aktuální základ a pořídit výchozí snímky z téže revize. Plán nepředpokládá, že lokální revize je totožná s aktuálním nasazením.

## 2. Pořadí práce a odhad

Etapa je kontrolní bod, nemusí odpovídat jednomu sprintu. Odhady jsou orientační člověkodny pro jednoho zkušeného vývojáře včetně kontroly rozhraní. Předpokládají zachování dnešního datového modelu, existující služby a dostupný testovací prostor. Nové služby, řešení dřívějších incidentů a čekání na zařízení do nich nezapočítávám. Po pilotu a znovu po Úkolech odhad zpřesnit podle skutečnosti.

| Etapa | Rozsah | Odhad | Podmínka pro další krok |
|---|---|---:|---|
| 0 | **Základy a kontrolní snímky**. Nejdřív změřit současné chování a oddělit styly. Náhledy se smějí lišit daty, nemají se lišit významem ovládání. | 3–5 | Stejný úkol ve dvou motivech. S vypnutým redesignem se vzhled a chování aplikace nezmění. |
| 1 | **Pilot v nastavení vzhledu**. Oddělit nové komponenty v jediné sekci a ověřit zachování nastavení. První verze pracuje jen s lokálními preferencemi. | 3–5 | Po obnovení zůstane volba motivu. Návrat ke starému vzhledu zachová uložená data i původní volby. |
| 2 | **Nastavení a správa dat**. Ověřit formuláře, výběry, vyhledávání a potvrzování na různých typech položek. Zachovat oprávnění a validace. | 5–8 | Čtenář nemůže měnit data. Obnova z koše, pozvánky i správa štítků odpovídají současným pravidlům. |
| 3 | **Navigace a hledání**. Sjednotit obal aplikace, hledání, centrum upozornění a otevírání odkazů. Udržet staré stránky funkční uvnitř nového obalu. | 4–7 | Přepnutí prostoru odstraní výsledky předchozího. Funguje návrat, klávesnice i bezpečná oblast na iOS. |
| 4 | **Rychlý seznam a poznámky**. Ověřit gesta, práci s koncepty, dlouhé texty a přílohy. Neměnit pořadí zápisů ani podobu uloženého obsahu. | 5–9 | Převod vytvoří jediný úkol. Chybný zápis nepřepíše novější poznámku. Koncept zůstane obnovitelný. |
| 5 | **Úkoly a projekty**. Nejdřív sjednotit stav, prioritu, termín a výběr lidí. Potom detail, seznam, karty a Kanban nad jedním datovým modelem. | 9–15 | Změna se projeví ve všech zobrazeních. Selhání přesunu vrátí příslušný krok. Detail zachová neuložené úpravy. |
| 6 | **Plánování a Přehled**. Sestavit hlavní obrazovku ze stejných položek jako v seznamech. Porovnat výpočty a odkazy mezi pohledy. | 6–10 | Datum, stav, zpoždění i počty souhlasí pro stejný filtr a den. Zařazení do Top nemění termín. |
| 7 | **Vstup do aplikace**. Ověřit přihlášení i nové účty přes celý průchod do hotového pracovního prostoru. | 3–5 | Přihlášení, obnova hesla, pozvánka i návrat na původní odkaz fungují na telefonu a počítači. |
| 8 | **Administrace**. Připojit skutečná data, odlišit globální účty od členů prostoru a zkontrolovat rozsah exportů. | 4–7 | Oprávnění platí i při přímém otevření. Grafy přesně odpovídají detailu a export neobsahuje obsah AI zadání. |
| 9 | **Přechod na nový vzhled**. Projít všechny cesty v jednom sestavení, ověřit aktualizaci PWA a vyzkoušet návrat. Staré styly odstraňovat po jednotlivých skupinách. | 3–5 | Žádné blokující regrese. Kontrolní seznam, výsledky a postup návratu jsou u konkrétní verze. Staré rozhraní lze vypnout až po stabilizaci. |

**Celkem 45–76 člověkodnů.** První kontrola po 6–10 dnech pokrývá základy a pilot. Rozpočet předpokládá vizuální sjednocení a zachování funkcí. Po etapě 1 rozhodnout o případném rozšíření produktových funkcí zvlášť. Neodhadovat offline synchronizaci nebo editor podle času potřebného na jejich vizuální ukázku.

## 3. První změny v repozitáři

Každá položka je samostatně kontrolovatelná změna na pracovní větvi. Návrh členění může následovat skutečné hranice komponent.

1. **DS-01 · Výchozí stav.** Připravit pevná ukázková data bez osobních údajů, dnešní testy, výpis velikostí výsledných souborů a snímky vybraných cest. Zahrnout starý uložený profil, nového uživatele, dva prostory a roli pouze pro čtení. Evidovat stránku, stav, šířku, motiv, datum a revizi. Vypsat místa, kde se liší vizuální vzor a funkce. Doplnit kontrolu známého nesouladu u příloh.
2. **DS-02 · Izolované tokeny.** Přenést ověřené hodnoty z [tokens.css](tokens.css) do nového souboru pod `src/styles`. Přidat kontejner `[data-zt]` jen do interního náhledu. Jedna čistá funkce převádí normalizované preference na atributy. Dialogy a nabídky vykreslovat ve stejném tematickém kořeni, včetně portálů. Testovat starou a novou plochu současně. Žádné nové globální přepsání `:root`, `button` či `body`.
3. **DS-03 · Základní prvky.** Rozšířit Button, Input, Badge, Panel a SectionLabel. Doplnit IconButton, Field, Switch, SegmentedControl, Select a Dialog. Zachovat stávající volání Icon, mapovat pojmenované ikony na Lucide postupně. Přidat dostupné popisky, předávání ref, chybovou vazbu, stavy načítání a testy klávesnice. Pro každý prvek uložit běžnou, dlouhou a chybovou variantu.
4. **DS-04 · Zpětná vazba.** Zachovat volání `toast(msg, type)` a odpověď `await confirm(...)`. Podporovat strukturované zprávy, opakování, frontu bez duplicit a bezpečné zaměření. První skutečný test bude selhání uložení nastavení. Pouhé volání `save` v AppContext nemusí potvrdit zápis, protože zachytává chybu. Zajistit rozlišitelný výsledek pro pilot bez změny chování ostatních volajících.
5. **DS-05 · Pilot Vzhled.** Vyjmout sekci z WorkspaceSettingsPage. Přidat pracovní kopii, okamžitou ukázku, Zrušit, Uložit a návrat k výchozímu nastavení. Začít s režimem, akcentem, písmem, hustotou a omezením efektů. Při neúspěchu zůstat v editoru. Testovat nový účet, existující amber, staré `dk`, neplatný motiv, odmítnutý zápis a opakovaný přechod mezi režimy.
6. **DS-06 · Rozhodnutí po pilotu.** Porovnat snímky, srozumitelnost voleb, počet kroků a nárůst balíčku. Ověřit vypnutí nové sekce bez ztráty nastavení. Teprve podle výsledku rozšiřovat pokrytí. Pak přidat správu pojmenovaných motivů, duplicity, přejmenování, smazání aktivního motivu s bezpečným návratem a kontrolu kontrastu vlastní barvy.

### Jak přenést preference

- Předvolby číst až po dokončení načtení. Zachovat dnešní `themeMode`, `accent`, `density`, `reducedMotion`, `defaultPage` a neznámé položky. Rozlišit chybějící hodnotu, selhání úložiště a poškozený JSON. Žádný zápis výchozích hodnot během načítání.
- Nová pole pilotu uložit odděleně do verzovaného rozšíření, například `zentero.ui.v1`, přes stejnou abstrakci úložiště. Omezit je na příslušného uživatele, po odhlášení vyčistit aktivní stav. U nových odstínů ponechat platný záložní akcent pro původní klient. Pro společná pole určit jediný zdroj v `mt3:settings`. Data z klíčů `zentero.preview.*` nikdy automaticky nepřebírat.
- Ukládat změny v pořadí, chránit se před starší asynchronní odpovědí a ošetřit částečný zápis obou částí. Ověřit obnovení po chybě, souběh otevřených panelů a návrat na předchozí verzi. Synchronizace vlastních motivů mezi zařízeními vyžaduje samostatnou produktovou dohodu.

## 4. Mapa návrhů

Ve složce `scratch` bylo před vznikem vzorníku 32 souborů `zentero-*/preview.html`. Pro jednotlivá rozhodnutí používáme těchto 25. Názvy vpravo ukazují výchozí místo integrace, nikoli příslib, že každá ukázková akce už má podporu. Při rozporu má přednost poslední schválené chování dané funkce, potom společná pravidla. Datové a přístupové podmínky ověřujeme v aplikaci.

| Etapa | Obrazovka | Adresář v scratch | Rozhoduje o | Místo integrace |
|---|---|---|---|---|
| 0 | Systémové stavy | `zentero-stavy` | Načítání, prázdno, oprávnění a chyby stránky | App.jsx · ErrorBoundary · Skeleton · EmptyState |
| 0 | Hlášky a zpětná vazba | `zentero-hlasky` | Chyba u položky, vrácení akce a potvrzení | Toast · Confirm · formuláře |
| 1 | Vzhled | `zentero-vzhled` | Motivy, typografie, hustota a přístupnost | WorkspaceSettingsPage · AppContext · theme.js |
| 2 | Můj profil | `zentero-profil` | Identita a preference účtu | WorkspaceSettingsPage |
| 2 | Pracovní prostor | `zentero-prostor` | Výchozí hodnoty úkolů, kalendář a personalizace | WorkspaceSettingsPage |
| 2 | Doručování upozornění | `zentero-upozorneni` | Kanály a oprávnění zařízení | WorkspaceSettingsPage · usePushNotifications |
| 2 | Členové týmu | `zentero-tym-final` | Role, pozvání a profil člena | WorkspaceSettingsPage |
| 2 | Štítky | `zentero-stitky-studio` | Barva, ikona, nabídka a úprava štítku | TagsPage · useTagMutations |
| 2 | Koš | `zentero-kos` | Obnova, kontext položky a potvrzení smazání | AdminPage · TrashSection |
| 3 | Navigace a hledání | `zentero-navigace` | Postranní panel, mobilní lišta, hledání a příchozí zprávy | AtlasSidebar · AtlasTopBar · MobileNav · CommandPalette · NotificationBell |
| 4 | Rychlý seznam | `zentero-rychle` | Gesta a rychlé zadání | QuickTodosPage · quickTodoPromoteService |
| 4 | Poznámky | `zentero-poznamky` | Editor, seznam a obnova konceptu | NotesPage · NoteBlockEditor |
| 4 | Šablony | `zentero-sablony` | Výběr a předvyplnění položky | QuickAdd · NoteBlockEditor · ověřit rozsah dat |
| 5 | Detail úkolu · B | `zentero-03-1-green` | Čekání, lidé, přílohy, komunikace a AI | TaskDrawer · TaskContextSheet |
| 5 | Úkoly | `zentero-ukoly` | Stavové kolečko, pořadí sloupců a karty | TasksPage · AtlasTaskCard · SwipeTaskCard |
| 5 | [Projekty](etapa-5-projekty.md) | `zentero-projekty` | Pilot přehledu, detailu, poznámek a Kanbanu | ProjectStudio · ProjectContent · `test:projects` |
| 5 | [Projektový AI chat](etapa-5-projektovy-chat.md) | `zentero-chat` | Konverzace, výběr podkladů, úkoly a poznámky po potvrzení | ProjectAssistant · ChatTools · `test:project-chat` |
| 6 | [Plán](etapa-6-plan.md) | `zentero-plan` | Pilot časové osy, agendy, přesunů a kapacity | TimelinePage · WorkPlan |
| 6 | [Týdenní revize](etapa-6-tydenni-revize.md) | `zentero-revize` | Pilot fronty, historie, kapacity a priorit | WeeklyCleanup · Review |
| 6 | [Přehled](etapa-6-prehled.md) | `zentero-prehled` | Pilot Dnes a Klasické, Můj den, statistiky a doporučení | DashboardPage · AIDailyPlan |
| 7 | Přístup k účtu | `zentero-prihlaseni` | Přihlášení, registrace a obnova hesla | AuthGate |
| 7 | První spuštění | `zentero-start` | První kroky a přeskočení průvodce | OnboardingWizard · GettingStartedCard |
| 8 | Administrace a statistiky | `zentero-admin` | Filtry, porovnání, rizika a grafy | AdminPage |
| 8 | Správa uživatelů | `zentero-ucty` | Globální účty a přístupy | AdminUsersPage |
| 8 | Technická administrace | `zentero-technika` | Diagnostika, testy, záznamy a hlášení | SystemHealthPanel · AiTestConsolePanel · RemoteErrorLogsPanel |

**Historické varianty ponechat pro dohledání.** `03-1` a `03-1-glass` nahrazuje pro detail `03-1-green` ve variantě B. `03-2` a `03-3` nahrazuje `ukoly` pro přehled úkolů. `shell` nahrazuje `navigace`, `tym` nahrazuje `tym-final`, `stitky` nahrazuje `stitky-studio`. Tento výběr je pracovní rozhodnutí pro integraci. Před odstraněním starého chování projít rozdíly a zaznamenat případné unikátní funkce.

## 5. Co dopracovat a co oddělit

| Priorita | Rozhodnutí | Jak ověřit výsledek |
|---|---|---|
| P0 · zachování funkcí | Oprávnění, data, navigace, validace, čekání, gesta a návrat po chybě mají přednost před novými efekty. | U každé migrované stránky porovnat původní akce s cestou v novém UI. Nic nevyřadit bez zaznamenaného rozhodnutí. |
| P1 · zlepšení v rámci UI | Dlouhé názvy a štítky, správné počty, viditelný fokus, jednotné prvky, opakování bezpečných akcí, neblokující formuláře, zachování filtrů po návratu. | Při testu přepnout motiv, zvětšit text, otevřít detail a vrátit se k původní položce se stejným filtrem. |
| P1 · sjednocené výpočty | Jeden výpočet termínu, dokončení, čekání, série a kapacity pro Přehled, Plán, revizi i statistiky. Určit definice metrik a zahrnutí archivů. | Každé číslo se rozklikne na odpovídající výběr. Kontrola hranic dne, změny času a prázdného projektu. |
| P2 · nové datové funkce | Fronta offline změn, řešení konfliktů po polích, pokračování přenosu, sdílené motivy, trvalá historie, rozšířené role, plánování kapacity a nové AI akce. | Samostatně popsat datový kontrakt, oprávnění, chybové stavy, migraci, náklady a návrat. Do té doby skrýt nedostupné akce nebo vysvětlit skutečné omezení. |
| P2 · editor a šablony | Znovu použít NoteBlockEditor. Před rozšířením rozhodnout reprezentaci bloků, import Markdownu, čištění vloženého HTML, zachování obsahu a zpětnou kompatibilitu. | Otevření a opětovné uložení historické poznámky nesmí poškodit text, formátování, štítky ani přílohy. |

### Doplněk B · stav podkladů pro etapy 5 a 6

| Bod | Stav a důkaz |
|---|---|
| Termín bez povinného vyplnění | **hotovo a ověřeno** — `taskService.normalizeTask`, `due_date` je nepovinný a mapuje se na `dueDate`; zachováno v testech služeb. |
| Datum další kontroly | **chybí a počká (etapa 5)** — `remind_at` je připomínka, samostatné pole kontroly zatím není. |
| Událost s časem a pásmem | **chybí a počká (etapa 6)** — `dueDate` a `remindAt` nepředstavují kalendářovou událost. |
| AI návrh data s typem a zdrojem | **chybí a počká (etapa 5)** — TaskDrawer při analýze e-mailu umí doplnit chybějící termín, ale nerozlišuje tři druhy data a zdroj. |
| Samostatná připomínka | **hotovo a ověřeno** — `TaskDrawer.jsx`, `remindAt` a `dueDate` jsou různá pole, testy mapování služby. |
| Záhlaví detailu, změna stavu klávesnicí a dotykem | **v práci** — původní TaskDrawer má stav a termín; nový detail B čeká na etapu 5. |
| Další krok | **chybí a počká (etapa 5)** — `normalizeTask` nemá samostatné pole, popis a podúkoly jsou dostupné. |
| Čekám — protistrana, výsledek, datum návratu | **v práci** — `waiting_for`, `collaborators`, `assignee_user_id` existují, očekávaný výsledek a datum kontroly nemají samostatné sloupce. Etapa 5. |
| Stav teď, Další krok, Důkaz a Historie, návrat do filtru | **chybí a počká (etapy 3 a 5)** — TaskDrawer, nový detail a zachování navigačního kontextu. |
| Dnes — závazek, kontrola, vlastní výběr | **chybí a počká (etapa 6)** — DashboardPage a AIDailyPlan mají dnešní úkoly a Top, chybí typ kontroly. |
| Čekám — kontrola a ověřený follow-up | **v práci** — `followupService` a jeho testy oddělují kopírování a evidenci odeslání; řazení podle kontroly čeká na etapu 6. |
| Týdenní revize — závazky, čekání, další krok, tři priority | **v práci** — [pilot revize](etapa-6-tydenni-revize.md) obsahuje řazení Závazky, čekání a tři navržené priority s dalším krokem. Zbývá ověřit živé služby a Safari. |
| Inbox — název, další krok a podobnosti | **v práci** — QuickTodosPage umožňuje zachycení a převod, doplnění dalšího kroku a podobnosti čekají na etapu 4. |
| Konečný projekt a trvalá agenda | **chybí a počká (etapa 5)** — ProjectsPage používá stavy projektů; samostatný typ trvalé agendy není součástí tohoto pilotu. |
| Zachovat čtyři stavy | **hotovo a ověřeno** — `constants.js` STATUSES a testy stavu a mutací. |
| Důkaz výsledku v historii, otázka u mimořádných úkolů | **chybí a počká (etapa 5)** — TaskDrawer zatím nemá tento strukturovaný výsledek. |
| Omezení rozšíření | **hotovo a ověřeno** v etapách 0–2 — žádná migrace dat, povinné termíny, plošné změny stavů, nový AI chat ani gamifikace. Follow-up je připravovaný k potvrzení v existující službě. |

## 6. Kontrola, nasazování a návrat

**Pro každou změnu** přiložit srovnání před a po, seznam dotčených cest a výsledky `npm run lint`, `npm test`, `npm run build`. Nové interakce doplnit o testy komponent a prohlížeče v repozitáři. Testy samostatného HTML používají své závislosti a samy neprokazují funkčnost React aplikace.

| Oblast | Minimální scénář pro přijetí změny |
|---|---|
| Rozložení | 320, 390, 767, 768, 1024 a 1440 px, světlý a tmavý režim. U přechodu 767/768 kontrola jediného navigačního panelu. Dlouhá čeština, prázdné výsledky, 20 štítků a zvětšení textu. |
| Přístupnost | Klávesnice včetně Escape, návrat fokusu, čtečka, vypnutí animací a průhlednosti, účel ikony bez barvy. Cíle kontrastu 4,5 : 1 pro běžný text a 3 : 1 pro zásadní grafické prvky. Zkontrolovat i překryvy a průsvitné plochy. |
| Mobil a PWA | Skutečný iPhone v Safari a přidaný na plochu, Android v Chrome, otočení a otevřená klávesnice. Test spodní lišty, gest, modálu, připravené aktualizace a návratu z pozadí s konceptem. |
| Zápisy | Zpomalení, přerušení spojení, chyba načtení i uložení, dvojklik, změna prostoru během zápisu, stará odpověď po nové. U poznámek znovu ověřit incident P0-8 z ROADMAP v testovacím prostoru. |
| Gesta a data | Přetahování v Kanbanu včetně návratu při chybě RPC, převod rychlé položky jednou, rozlišení akce Top a termínu, potvrzení follow-upu odděleně od kopírování. |
| Oprávnění | Vlastník, správce, člen, čtenář a systémový správce. Zkusit přímý odkaz i přepnutí prostoru. Žádná data předchozího prostoru v hledání, historii ani AI odpovědi. |
| Výkon | Porovnat produkční sestavení se základní revizí na stejném zařízení. Zaznamenat JS, CSS, fonty, první použitelný obsah, otevírání detailu a odezvu dlouhého seznamu. Prošetřit regresi nad 10 % proti mediánu pěti stejných běhů. |
| Zápisy na dvou zařízeních (A) | **chybí a blokuje vydání** — ověřit úkol i poznámku, rychlé úpravy dvou polí, změnu karty, reload, druhé zařízení, potvrzení serveru a obnovu konceptu. Testy `useNoteMutations.test.jsx` a `NotesPage.reliability.test.jsx` pokrývají obnovu a chyby, incident P0-8 na účtu vyžaduje ruční ověření. |
| Souběh (A) | **chybí a blokuje vydání** — `taskMutationTracker.js` řadí lokální zápisy, `useNoteMutations.test.jsx` ověřuje novější koncept. Dva panely, opakování požadavku, serverový konflikt a výpadek zatím bez koncového ověření. |
| Izolace a odvolání členství (A) | **chybí a blokuje vydání** — migrace P0-12 a test `membership_rls_integration.sql`, webhook P3-4. Úspěšné přepnutí štítků s náhradou Supabase ověřeno, odmítnutí načtení druhého prostoru ponechá staré štítky pod novým názvem. Ověřit i stejně pojmenované objekty, přímé odkazy a odebraného člena přes token. |
| Pracovní tok (A) | **chybí a blokuje vydání** — `TaskDrawer.followup.test.jsx` a `followupService.test.js` pokrývají přípravu zprávy, celý tok od požadavku po Hotovo včetně kontroly termínu čeká na ověření v etapách 4–6. |
| Stará data (A) | **chybí a blokuje vydání** — prověřit termín, chybějící termín, historickou duplicitu, dokončenou kartu a archivovaný projekt. `normalizeTask` zachovává dnešní pole; úplný scénář na historických datech dosud neproběhl. |
| Objem (A) | **chybí a blokuje vydání** — test stovek syntetických karet, návratu do filtru a pozice při etapách 5–6. Snímky pilotů s menší sadou jej nenahrazují. |
| Vydání a návrat (A) | **chybí a blokuje vydání** — sedm etap samostatně commitováno, build a piloty lokální; ověřit vydaný commit, preview a návrat aplikace i databáze v izolovaném prostředí v etapě 9. |
| Měření přínosu (A) | **chybí a počká (etapa 9)** — volitelně změřit kroky a čas na kartě, rychlost revize, čekání s dalším krokem, potvrzené zápisy po obnově na desktopu a iPhonu. |

**Postup vydání.** Změny držet na pracovní větvi a v náhledu s testovacími daty. Navrhuji přepínač na úrovni konkrétní sekce, ve výchozím stavu vypnutý. Po testech povolit internímu účtu, potom malému okruhu uživatelů se souhlasem a až následně všem. Přepínač není kontrola oprávnění. Připojit anonymní počty chyb vykreslení a zápisu, bez obsahu poznámek, dotazů nebo osobních údajů. Při potížích ověřit i verzi cachovanou v PWA.

**Důvod k zastavení.** Ztráta konceptu, přístup do cizího prostoru, duplicitní zápis, nefunkční přihlášení či nedostupná hlavní akce okamžitě zastaví rozšíření. Vypnout dotčenou sekci, vrátit ověřený build, zachovat lokální koncepty i data a znovu projít konkrétní scénář. Žádné plošné mazání úložiště. Starou větev rozhraní a nepoužívaná pravidla odstranit až po úspěšném ověření návratu a stabilním vydání. Zapsat do ROADMAP skutečně dokončené části a nechat otevřené zbývající produktové funkce.

