# Zentero · společná pravidla rozhraní

[Zpět na plán](README.md) · [Pracovní CSS](tokens.css)

Návrh pro první pilot, 17. 12. 2026. Vychází z varianty B detailu, Vzhledu, poslední verze Úkolů, Navigace, systémových stavů a hlášek. Rozměry níže jsou sjednocený výchozí návrh. Před nasazením je ověříme na skutečných datech. Ukázková stránka ve vzorníku slouží ke kontrole vztahů mezi prvky.

## 1. Vizuální hierarchie

- **Hlavní akce.** Na jednom místě jedna hlavní akce. U formuláře vpravo Uložit, vlevo Zrušit. Při chybě jediný viditelný pokus Zkusit znovu u konkrétního vstupu. Destruktivní tlačítko má vlastní červenou variantu s přesným slovesem.
- **Barvy.** Z mnoha zelených odstínů volím pro text a tlačítka dvojici `#00783D` a `#49E68A` podle pozdějších prototypů. Pozadí stránky `#F4F7F5` a `#101614`, karta `#FFFFFF` a `#1B2521`. Značka, akcent a významové barvy jsou samostatné role. Žlutý či modrý motiv nesmí přebarvit chybu nebo všechny stavy. Pro vlastní HEX uchovat volbu a odvodit čitelný odstín zvlášť pro každý režim.
- **Písmo.** Výchozí Space Grotesk, alternativně Inter a Outfit. Na celé stránce stejná rodina. Lokálně dodávat řezy s českou diakritikou, načíst jen nutné soubory. Čísla statistik a data použijí tabulární číslice, technické kódy systémové neproporcionální písmo. Ověřit Ř, ů, ď, dlouhé názvy a všechny řezy při změně fontu.
- **Ikony.** Základ Lucide. Importovat pojmenované ikony. Zachovat logo, ilustrace projektů a přesnou geometrii stavových koleček. Výchozí velikost 18 px, doprovodná 16 px, hlavní 20–24 px, tah 1,75. Samostatné ovládací prvky mají přístupný název a tooltip na desktopu.
- **Materiál.** Sklo pouze na plovoucí navigaci, krátké zprávě nebo překryvu. Textové karty a editor mají klidnou plochu. Průsvitnost omezit podle systému i preference. Vzor z projektového záhlaví patří za obsah a musí mít čitelnou náhradní barvu. Nepodbarvovat při najetí celý řádek podúkolu ani textovou akci.
- **Pohyb.** 140 ms pro drobné interakce, 220 ms pro otevření panelu. Při změně tématu přepnout text i pozadí ve stejném snímku. Při omezení pohybu vypnout posuny, třpyt a dekorativní animace.

| Použití | Doporučená velikost | Odstupy a tvar |
|---|---|---|
| Název obrazovky | 28–36 px, váha 700 | Na mobilu může přejít na dva řádky. Priorita patří názvu. |
| Sekce, dialog | 17–20 px, 650–700 | Stejná osa ikony a nadpisu, oddělená hlavička a obsah. |
| Obsah, detail | 14–16 px, 450–550 | Řádkování 1,45–1,6. Mobilní vstup alespoň 16 px. |
| Metadata, štítky | 12–13 px, 500–650 | Zachovat kontrast, zásadní informaci neukrývat do tooltipu. |
| Tlačítko, pole | 40 px, kompaktně 36 px | Rádius 10/12 px. Na dotyk cílit na 44 × 44 px i u malé ikony. |
| Karta, dialog | 20 a 24 px rádius | Vnitřní mezera 20 px, kompaktně 16 px, na telefonu 15–16 px. |
| Mřížka | Základ 4 px | Mezi skupinami 16–24 px, položkami 8–12 px. Vnořené rádiusy zmenšovat s odsazením. |

## 2. Stejná věc se ovládá stejně

| Prvek | Chování a hraniční případy |
|---|---|
| StatusControl | Jedno SVG se společným středem obou kružnic. To do je prázdné šedé kolečko, Rozpracováno modrá polovina, Čekám žlutý bod, Hotovo zelená fajfka. Kliknutí otevře volbu. Rychlé dokončení má gesto i dostupnou alternativu v nabídce. Checkbox podúkolu dál přímo přepíná splnění. |
| PriorityField | Bez priority neutrální, nízká zelená, střední jantarová, vysoká červená. Ikona vlajky a text, decentní obrys. V datech zachovat původní hodnoty. Neukládat popisek nebo index ukázky. |
| DueDate | Po termínu červené orámování a jemná červená plocha celé aktivní položky. Stav i priorita se nemění. U dokončeného úkolu zpoždění nepotlačí informaci o dokončení. Rozlišit datum bez času, přesný okamžik a chybějící termín. |
| TaskRow / TaskCard | Společný model, samostatné rozložení pro seznam, tabulku, Kanban a doporučení. V seznamu jeden řádek názvu, projekt ve vlastním poli, priorita, termín, podúkoly, štítky, lidé a další akce. Na telefonu přesunout metadata, název lze zalomit. V kartách zarovnat patičky a zpřístupnit skrytý obsah. |
| TaskDetail | Plná stránka pro samostatný detail a přímý odkaz, lokální panel pro rychlou úpravu. Stejný formulář a zápis. Čekám na má barevnou hlavičku, akci Upravit vpravo a pod dělicí čárou jména a důvod. Výběr osob oddělit od důvodu. |
| Tag / Person / Project | Štítek má ikonu a text bez přidaného #. Přebytek skrýt pod +N s možností zobrazit vše. Řešitel se pozná podle role. Stejné ID projektu určuje stejnou ikonu a vzor na všech stránkách. Ověřit přejmenování, archiv a chybějící účet. |
| Select / Combobox | Šipka 12–14 px od okraje, prostor pro dlouhý název, zaškrtnutí aktivní volby. Nabídka se vejde do okna i při otevřené klávesnici. Šipky, Enter, Escape a návrat fokusu. Vytvořit nový projekt či štítek jen při oprávnění. Zachovat přirozený výběr data tam, kde pomáhá mobilní ovládání. |
| Dialog / Sheet | Jeden titul, viditelné zavření, ohraničený fokus, scroll pouze uvnitř těla. Patička zůstane dosažitelná nad klávesnicí. Escape a klik mimo musí projít stejnou ochranou rozepsané změny jako křížek. Zavření vrací fokus původnímu prvku. |
| Navigace | Jedna definice cílů pro postranní panel, mobil a hledání. Filtry upozornění na telefonu v jedné posuvné řadě. Pole hledání zřetelně oddělené od neutrálního pozadí. Klávesové zkratky v nápovědě. |
| Grafy | Uvést období, definici, jednotku, srovnání, filtr a alternativu v číslech. Nula se liší od nenačtených dat. Detail a export vycházejí ze stejného výběru. |

### PWA a gesta

Hranici navigace v AppContext zachovat na 767/768 px. Uvnitř stránky reagovat na skutečnou šířku panelu. Mobilní lišta může plavat uvnitř bezpečné oblasti. V režimu standalone ponechat `100dvh`, neprůhledné `--nav-bg: var(--surface)` a `--nav-system-overdraw: 0px`. Obsah má dostatečný spodní prostor pro lištu i zprávu. Ověřit poslední položku při otevřené klávesnici.

V Rychlém seznamu dokončení tahem zprava doleva. Směr doprava ve výchozím stavu nic nemění. Z referenčního návrhu převzít jako výchozí hodnotu práh 35 px a volný okraj 30 px pro návrat. Před nasazením přeměřit na skutečném zařízení. Svislý scroll, zrušený dotyk nebo návrat pod práh nesmí změnit data. Při přetahování v Kanbanu vypnout soupeřící gesto. Nabídnout přesun i bez přetažení.

## 3. Kdy ukázat zprávu

| Situace | Místo | Příklad a výsledek |
|---|---|---|
| Úspěch zřejmý z UI | Přímo na prvku | Změní se fajfka a počet. Krátkou zprávu přidat, jen pokud pomůže třeba akcí Vrátit. |
| Vratná změna | Zpráva nad navigací | „Příloha je v koši“ a Obnovit. Ověřit identitu, prostor a aktuální verzi položky. |
| Chybná hodnota | U pole | „Doplň název podúkolu.“ Zaměřit první chybu, svázat popis přes aria-describedby. |
| Neuložený obsah | U editoru nebo řádku | „Poznámku se nepodařilo uložit.“ Zachovat aktuální text a nabídnout opakování. Při selhání lokální zálohy to výslovně říct. |
| Výpadek připojení | Trvalý stav a detail u rozpracované položky | Uvést, co je pouze na obrazovce, co se skutečně uložilo a co může uživatel zopakovat. Neslibovat frontu změn bez podpory. |
| Dlouhá akce | U spouštěče | Známý průběh zobrazí procenta, neznámý pouze aktuální krok. Zrušit musí zabránit použití opožděné odpovědi. |
| Riziková akce | Potvrzení s konkrétním objektem | Uvést rozsah a vratnost. Bezpečná volba dostane výchozí fokus. Potvrzení odeslat nejvýše jednou. |
| Chyba sekce | Uvnitř sekce | Ponechat dostupný zbytek stránky. Celostránkový stav jen při nedostupnosti celé akce nebo aplikace. |

Ve vzorníku hlášek jsou časy 5,2 s bez akce a 9 s s akcí. Pro pilot ověřit s uživateli. Při fokusu či najetí časovač zastavit, umožnit ruční zavření. Důležité zprávy nezmizí automaticky. Historii omezit na aktuální relaci a prostor, odstranit citlivý obsah. Zprávy oznamovat čtečce jednou, bez přebírání fokusu. Úspěch až po potvrzení zápisu.

## 4. Pravidla dalšího rozvoje

1. Každý nový prvek popsat účelem, variantami, datovým vstupem, přístupným názvem, chybou a chováním na dotyk i klávesnici. Druhé použití stejné věci je podnět ke sjednocení.
2. Vlastní barvu, rádius nebo text chyby mimo společný systém zdůvodnit v revizi změny. Výjimky zaznamenat spolu s místem, kde se používají.
3. Sdílet vykreslení a čisté výpočty. Komponenty vzhledu nemají volat Supabase ani rozhodovat o oprávnění. Původní služby, verzování a ochranu přístupu zachovat.
4. Po migraci stránky označit konkrétní verzi kódu a ověřené snímky. Při další změně aktualizovat živou komponentu, její kontrolní případy a specifikaci společně. Starý prototyp zůstane historickou referencí.

