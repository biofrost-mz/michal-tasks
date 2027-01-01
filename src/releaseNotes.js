// Přehled novinek, který aplikace ukáže po aktualizaci (okno „Co je nového“).
// Při každé větší změně: zvyš verzi (package.json, public/manifest.json, src/appMeta.js)
// a přidej sem nový záznam navrch. Texty piš česky, z pohledu uživatele, krátce.
export const RELEASES = [
  {
    version: "3.42.2", date: "2027-01-01", title: "Muse API vynechává smazané úkoly a poznámky",
    items: ["Muse API už nevrací ani nezapočítává smazané úkoly a poznámky v přehledu, seznamech, hledání ani při práci podle ID.", "Zápis na smazaný úkol vrátí 404 a filtr status: deleted vrací 400."],
  },
  {
    version: "3.42.1", date: "2027-01-01", title: "Viditelné zaškrtávací volby u Muse API tokenu",
    items: ["Ve formuláři „Nový API token (Muse)“ jsou nově viditelné checkboxy s celou klepnutelnou plochou řádku i na iPhonu.", "Při otevření formuláře se předvyberou všechny workspace, kde máš roli owner/admin/member, a oprávnění pro čtení i zápis."],
  },
  {
    version: "3.42.0", date: "2027-01-01", title: "API tokeny pro asistenty (Muse)",
    items: ["V Nastavení → Pracovní prostor → Integrace lze vytvořit API token pro více workspace s oprávněními a volitelnou expirací.", "Token se zobrazí jen jednou po vytvoření, ukládá se pouze jeho hash a kdykoli ho lze zrušit.", "Stávající Apple Shortcuts webhook funguje dál beze změny a nový API endpoint neumožňuje mazání."],
  },
  {
    version: "3.41.0", date: "2026-12-31", title: "Co můžeš řešit dál",
    items: ["Přehled ukazuje uvolněnou práci, doručené odpovědi a závazky. V Komunikaci si zapiš vlastní slib a termín.", "Před dokončením zkontroluj otevřené kroky a čekání. Potom můžeš rovnou přejít na další úkol i s podklady.", "V Soustředění potvrď návaznost mezi projekty nebo při osobním učení přidej opakovaný postup jedním klepnutím."],
  },
  {
    version: "3.40.0", date: "2026-12-31", title: "Navázat na rozdělanou práci",
    items: ["Na Přehledu můžeš pokračovat od posledního zápisu a projít dlouho odložené úkoly.", "V soustředění máš po ruce poznámky, soubory i komunikaci. Vyber si navržené kroky a podívej se, proč je úkol důležitý.", "Při čekání ti Zentero navrhne osobu nebo firmu, důvod a den pro ověření odpovědi."],
  },
  {
    version: "3.39.0", date: "2026-12-30", title: "Jak ti doporučení pomáhají",
    items: ["Se zapnutým osobním učením Přehled a Asistent zohlední reakce na zobrazené tipy podle projektů a typů úkolů.", "Tipy bez odezvy dostanou na pár dní menší váhu. Termíny a ruční plán mají přednost.", "V Nastavení → Aplikace uvidíš výsledky, porovnání dvou období a možnost vymazat zpětnou vazbu."],
  },
  {
    version: "3.38.1", date: "2026-12-30", title: "Priorita mimo Plán",
    items: ["Pokud často dokončuješ úkoly mimo Plán a máš zapnuté osobní učení, pod trojicí doporučení si můžeš rozbalit další důležitý úkol bez termínu."],
  },
  {
    version: "3.38.0", date: "2026-12-30", title: "Osobní pořadí na Přehledu",
    items: ["Pokud máš v Asistentovi zapnuté osobní učení, Přehled při stejné důležitosti úkolů zohlední tvoji historii.", "V části Osobní pořadí uvidíš důvod změny a můžeš si obě pořadí porovnat. Plán zůstane beze změn."],
  },
  {
    version: "3.37.0", date: "2026-12-30", title: "Inteligentní Přehled",
    items: ["Na kartě Dnes uvidíš až tři doporučené kroky a důvod, proč se jim věnovat právě teď.", "Z Přehledu můžeš rovnou zkontrolovat odpověď, otevřít projekt bez pohybu nebo přesunout méně naléhavý úkol v Plánu.", "Od druhé návštěvy uvidíš, co se změnilo od posledního otevření karty Dnes v tomto prohlížeči."],
  },
  {
    version: "3.36.0", date: "2026-12-30", title: "Inteligentní komunikace",
    items: ["Vlož odpověď do Asistenta, projektu, kontaktu nebo úkolu. Zentero navrhne, co už dorazilo a na co ještě čekáš.", "Uprav návrhy a ulož je najednou. Zápisy najdeš v průběhu úkolu i v historii komunikace.", "Slíbené datum a den kontroly jsou oddělené od termínu úkolu. Před kontrolou ti Asistent nebude navrhovat urgenci."],
  },
  {
    version: "3.35.0", date: "2026-12-30", title: "Podněty podle tvých rozhodnutí",
    items: ["Se zapnutým osobním učením dostanou přednost typy podnětů, které využíváš. Odklad na zítřek pořadí neovlivní.", "V Paměti uvidíš přijetí a odmítnutí za posledních 60 dní. Hodnocení podnětů můžeš vymazat odděleně od denních návrhů."],
  },
  {
    version: "3.34.0", date: "2026-12-30", title: "Proaktivní Asistent",
    items: ["V Personalizaci AI můžeš zapnout hodinovou kontrolu čekajících úkolů, dokončených návazností a projektů bez dalšího kroku.", "V Asistentovi můžeš připravit společný e-mail pro více úkolů jednoho kontaktu, odložit podnět na zítřek nebo ho skrýt do změny úkolu."],
  },
  {
    version: "3.33.0", date: "2026-12-30", title: "Souvislosti v podkladech Asistenta",
    items: ["V Souvislostech k revizi porovnáš možné duplicity, potvrdíš návaznost úkolů a propojíš kontakt s poznámkou. U projektu uvidíš podklady ke spolupráci.", "U vybraných podkladů můžeš najít další úkoly a poznámky podle společné firmy, kontaktu, projektu a štítků.", "Asistent vysvětlí, co mají společného. Podklad přidáš zaškrtnutím."],
  },
  {
    version: "3.32.0", date: "2026-12-29", title: "Spolehlivější ukládání úkolů",
    items: ["Při souběžné úpravě stejného pole tě Zentero upozorní na střet změn.", "U úprav úkolů rozlišíš potvrzený zápis a čekání na odeslání. Dočasné výpadky fronta zkusí znovu.", "Připomínky a denní souhrny mají ochranu proti dvojímu odeslání."],
  },
  {
    version: "3.31.0", date: "2026-12-29", title: "Chytřejší zadávání úkolů",
    items: ["Napiš třeba „Zavolat Petrovi zítra dopoledne“. Uvidíš termín, návrh připomínky a odpovídající lidi z adresáře.", "Prioritu můžeš převzít z podobných úkolů nebo ji naznačit slovem „urgentně“. Návrhy potvrdíš klepnutím."]
  },
  {
    version: "3.30.1", date: "2026-12-29", title: "Sytější žlutá a čistší Nastavení",
    items: ["Žlutý akcent je ve světlém režimu skutečně žlutý a tlačítka používají čitelný tmavý text.", "Nastavení už nemá druhou drobečkovou lištu. Záložky jsou v jedné zaoblené řadě, která se na telefonu posouvá vodorovně."]
  },
  {
    version: "3.30.0", date: "2026-12-29", title: "Přehlednější Zentero na mobilu i počítači",
    items: ["Detail úkolu a hledání se otevírají nad postranním panelem. Nový úkol má čitelnější pozadí.", "Na telefonu vidíš všechny části Nastavení i obě volby zobrazení projektů. V upozorněních zůstává čas viditelný i u dlouhého názvu projektu.", "Přehled se přizpůsobí šířce okna a v Plánu mají úkoly i jejich ovládání víc místa."]
  },
  {
    version: "3.29.1", date: "2026-12-29", title: "Snazší práce s lidmi a firmami",
    items: ["Chybějící firmu založíš přímo při úpravě osoby. Rozepsané údaje zůstanou vyplněné.", "V detailu úkolu jsou kontakty a spolupracovníci přehledněji oddělení. Výběry na telefonu mají víc místa po stranách."]
  },
  {
    version: "3.29.0", date: "2026-12-29", title: "Souvislosti a tipy u úkolů",
    items: ["V detailu úkolu najdeš možné duplicity, zmíněné kontakty i upozornění na dlouhé čekání nebo opakované odklady.", "Se zapnutým osobním učením v soukromém prostoru můžeš z podobných hotových úkolů převzít projekt nebo jednotlivé kroky. U každého tipu rozhoduješ ty."]
  },
  {
    version: "3.28.1", date: "2026-12-29", title: "Spolehlivější denní tipy",
    items: ["Jeden rušný den už sám o sobě nezmění pořadí tipů. V Paměti uvidíš, kdy ještě chybí dost příkladů.", "Se zapnutým učením v prostoru, kde jsi jediným členem, rozpoznám opakované fráze i z tvých dokončených úkolů mimo Plán."]
  },
  {
    version: "3.28.0", date: "2026-12-29", title: "Osobní učení Asistenta",
    items: ["V Paměti Asistenta si můžeš zapnout osobní řazení denních tipů. Zohlední podobné dokončené úkoly z Plánu, přijaté návrhy a odklady.", "V paměti uvidíš přehled za 60 dní. Učení můžeš pozastavit nebo zapomenout přijaté návrhy."]
  },
  {
    version: "3.27.0", date: "2026-12-29", title: "Doporučení podle volného místa v Plánu",
    items: ["Asistent respektuje volné dny i zaplněný Plán. Naléhavé úkoly, které se nevejdou, najdeš v části Pohlídat.", "Uvidíš, kolik navazujících úkolů můžeš odblokovat a kde zbývají další překážky."]
  },
  {
    version: "3.26.0", date: "2026-12-29", title: "Dnešní priority v Asistentovi",
    items: ["V kontextu Celý prostor uvidíš, čím začít a proč. Rozbal Celý den pro další úkoly, čekající odpovědi a překážky napříč projekty.", "Vybrané priority můžeš poslat do náhledu Plánu. Přesun potvrdíš až po kontrole."]
  },
  {
    version: "3.25.0", date: "2026-12-29", title: "Týden v projektu",
    items: ["Porovnej posledních sedm dní s předchozím týdnem a podívej se, kolik práce přibylo.", "V souhrnu najdeš ohrožené termíny a tipy, u koho ověřit odpověď. Každý tip otevře konkrétní úkol."]
  },
  {
    version: "3.24.0", date: "2026-12-29", title: "Chytré projekty",
    items: ["Filtr K řešení ukáže projekty, které potřebují pozornost. U každého uvidíš konkrétní důvod.", "Souhrn v detailu projektu ukáže hotovou práci, blížící se termíny a doporučený krok. Rozklikni počty pro seznam úkolů nebo zkopíruj souhrn do schránky."]
  },
  {
    version: "3.23.0", date: "2026-12-29", title: "Vyhledávání a související práce",
    items: ["Hlavní hledání nově doplňuje shody podle významu a rozpozná i překlepy. Volitelný MiniLM využije dříve vypočtené vektory na tomto zařízení.", "Při zadávání úkolu uvidíš návrhy podle podobné práce a opakovaných oprav. V detailu najdeš související otevřené i hotové úkoly a poznámky."]
  },
  {
    version: "3.22.0", date: "2026-12-29", title: "Hlubší hledání v Asistentovi",
    items: ["Zapni MiniLM pro hledání podle významu i při jiné formulaci. Model se poprvé stáhne do zařízení (asi 147 MB).", "Přepínej mezi původními výsledky a řazením s MiniLM. Vybrané podklady zůstanou v košíku."]
  },
  {
    version: "3.21.0", date: "2026-12-28", title: "Vyhledávání podle významu",
    items: ["V Asistentovi zvol Hledat. Kromě přesné shody najdeš příbuzné výrazy a souvislosti z vybraného prostoru.", "Výsledky můžeš otevřít nebo přidat do chatu. Hledání probíhá na zařízení bez odeslání dat AI."]
  },
  {
    version: "3.20.0", date: "2026-12-28", title: "Asistent v souvislostech",
    items: ["Vyber kontext projektu, kontaktu, úkolu nebo poznámky. V podkladech najdeš i související záznamy.", "Do soukromé paměti si ulož vlastní informace. Palci ovlivníš pořadí doporučení.", "Ze zápisů připrav nové úkoly, vyber projekty a zkopíruj návrh zprávy."]
  },
  {
    version: "3.19.0", date: "2026-12-28", title: "Asistent a Plán",
    items: ["Napiš třeba „Rozlož všechny úkoly po termínu na příští týden“. Zkontroluj výběr, uprav dny a potvrď přesun.", "Zkopíruj odpověď bez čísel zdrojů nebo si ulož soukromou kopii chatu pro další zařízení."]
  },
  {
    version: "3.18.0", date: "2026-12-28", title: "Zentero Asistent",
    items: ["Přes jiskry v horní liště se zeptej na úkoly, projekty, kontakty nebo poznámky. Před odesláním zkontroluj výběr podkladů. Čísla v odpovědi otevřou zdroj.", "V konverzaci můžeš pokračovat další otázkou. Nový chat smaže předchozí otázky z paměti Asistenta."]
  },
  {
    version: "3.17.0", date: "2026-12-28", title: "Podklady pro AI",
    items: ["V detailu úkolu, projektu a kontaktu i v Asistentovi poznámky najdeš související podklady. Vyber řádky pro shrnutí a výsledek si zkopíruj."]
  },
  {
    version: "3.16.0", date: "2026-12-28", title: "Co můžeš řešit a na co čekáš",
    items: [
      "Doporučení najdeš pod Dnes, Pozornost a Plán. V detailu úkolu nastav, co musí být hotové jako první.",
      "Pro více čekajících bodů si připrav společnou zprávu. V Asistentovi poznámky zpracuj zápis po jednotlivých krocích.",
      "Zkus hledat třeba „Na co čekám?“ a využij návrhy podle předchozích voleb i při převodu z Rychlého seznamu."
    ]
  },
  {
    version: "3.15.0",
    date: "2026-12-28",
    title: "Kontakty a zdraví projektů",
    items: [
      "Při vytváření úkolu můžeš potvrdit kontakt i návrhy podle historie spolupráce.",
      "V Doporučeních uvidíš čekající úkoly a projekty, které potřebují pozornost.",
      "Podklady na schůzku zahrnují otázky, poznámky a historii. Ve Štítcích najdeš možné duplicity."
    ],
  },
  {
    version: "3.14.1",
    date: "2026-12-28",
    title: "Přehlednější projekty",
    items: ["V detailu projektu najdeš průběh, kompaktní řazení a sbalitelné kontakty pod úkoly.", "Projekty s úkoly po termínu jsou zvýrazněné. Rychlý seznam ukazuje piktogramy štítků."],
  },
  {
    version: "3.14.0",
    title: "Piktogramy a propojení",
    items: ["Vlastní piktogramy a obrázky projektů, kontaktů, štítků, poznámek a prostorů.", "Přehlednější adresář a propojení lidí a firem s projekty a úkoly.", "Přehledně oddělené kategorie doporučení."],
  },
  {
    version: "3.13.0",
    date: "2026-12-27",
    title: "Lidé a firmy napříč projekty",
    items: [
      "Ve Štítcích otevři adresář, vyber štítek a potvrď, které úkoly a poznámky patří ke kontaktu.",
      "V detailu úkolu propoj osobu, firmu nebo tým přes sekci Lidé.",
      "Na schůzku si zkopíruj přehled otevřených bodů, čekání a podkladů.",
    ],
  },
  {
    version: "3.12.0",
    date: "2026-12-27",
    title: "Našeptávání lépe rozumí češtině",
    items: [
      "Doporučení při psaní zohledňují různé tvary českých slov.",
      "Opakující se fráze z otevřených i hotových úkolů pomáhají najít vhodný projekt, štítky a kroky.",
    ],
  },
  {
    version: "3.11.0",
    date: "2026-12-27",
    title: "Chytřejší zadávání úkolů",
    items: [
      "Při psaní názvu vyber doporučený projekt, štítky a kroky. Podobný otevřený úkol můžeš rovnou otevřít.",
      "Opakovaný postup ulož jako šablonu. V nastavení prostoru můžeš upravit vlastní pravidla podle klíčových slov.",
      "V nastavení AI můžeš povolit příklady z dokončených úkolů vybraného projektu.",
    ],
  },
  {
    version: "3.10.0",
    date: "2026-12-27",
    title: "Doporučení přímo na Přehledu",
    items: [
      "Začni den třemi prioritami. Vytížení ukáže volný čas a nabídne přesun, když se práce do dne nevejde.",
      "V části K revizi najdeš odkládané úkoly, rozpracovanou práci i čekání na odpověď.",
      "V pátek si připrav příští týden. Zkontroluj termíny a ulož jen vybrané úkoly.",
    ],
  },
  {
    version: "3.9.0",
    date: "2026-12-27",
    title: "Historie osobního plánu",
    items: [
      "V nabídce detailu úkolu najdeš změny stavu, priority, termínu a odhadu.",
      "Přes ikonu hodin se šipkou v Plánu najdeš posledních 50 změn úkolů a kapacity.",
      "Když na telefonu a počítači přesuneš různé úkoly, oba přesuny se uloží. Při rozdílné úpravě stejné položky tě Zentero upozorní.",
    ],
  },
  {
    version: "3.8.0",
    date: "2026-12-27",
    title: "Přesun úkolů přímo z Přehledu",
    items: [
      "Nedokončené úkoly z minulých dnů najdeš pohromadě. Přesuň je na dnes, na nejbližší volný den nebo zpět do zásobníku.",
      "Při hledání volného dne Zentero započítá už naplánovanou práci a rezervace. Termín odevzdání úkolu zůstává stejný.",
    ],
  },
  {
    version: "3.7.0",
    date: "2026-12-27",
    title: "Z Rychlého seznamu rovnou do Plánu",
    items: [
      "Při převodu položky na úkol vyber den práce a hned uvidíš, kolik času v něm zbude.",
      "Termín odevzdání může zůstat jiný než den, kdy na úkolu budeš pracovat.",
    ],
  },
  {
    version: "3.6.0",
    date: "2026-12-26",
    title: "Nový vzhled e-mailů",
    items: [
      "Každý úkol v připomínce má vlastní tlačítko. U e-mailů k účtu najdeš informace o platnosti odkazu v patičce.",
      "V záhlaví hned vidíš, kolik úkolů je po termínu, kolik máš na dnes a kolik na zítra.",
      "Pod názvem úkolu najdeš popis, projekt a prioritu. Klepnutím na název otevřeš detail.",
    ],
  },
  {
    version: "3.5.0",
    date: "2026-12-24",
    title: "Nové Moje úkoly",
    items: [
      "Nahoře vidíš, kolik máš dnes hotovo, kolik času zbývá a co je na řadě. Odtud spustíš i 25 minut soustředění.",
      "Úkoly jsou seřazené podle toho, co teď: nedokončené, dnes, zítra a další dny. Den se bere z Plánu.",
      "Vyber si seznam, karty, nástěnku nebo tabulku. Kartu na nástěnce přetáhneš myší i prstem.",
      "Den práce změníš přímo u úkolu. Nedokončené přesuneš na dnes jedním klepnutím a přeplněný den vyrovnáš.",
      "Klepnutí na úkol ukáže to hlavní. Celý detail má záložky Úkol, Poznámky a Více.",
      "Úkoly s vysokou prioritou řadí Plán před termíny, stejně jako Moje úkoly.",
    ],
  },
  {
    version: "3.4.0",
    date: "2026-12-23",
    title: "Nový Plán s časovou osou",
    items: [
      "Den v Plánu má časovou osu: z pořadí a odhadů vidíš, kdy na co přijde řada a kdy budeš hotový.",
      "Nedokončené úkoly z minulých dní už nezmizí. Přesuneš je na dnes, nebo je Plán rozloží do volných dní.",
      "Úkoly během dne seřadíš přetažením, důležitým dáš pevný začátek.",
      "Na telefonu přejdeš na další den přejetím prstu. Na počítači je celý týden vidět najednou.",
    ],
  },
  {
    version: "3.3.0",
    date: "2026-12-23",
    title: "Jeden kalendář a stejná upozornění všude",
    items: [
      "Kalendář z projektu se otevírá všude, kde vybíráš datum: u úkolů, poznámek, štítků, v plánu i revizi.",
      "Přečtená, odložená a vyřízená upozornění jsou stejná na telefonu i počítači.",
      "V upozornění posuneš termín na libovolný den a odložit ho jde i na vlastní den.",
      "Po dokončení, posunutí, odložení i vyřízení jde klepnout na Vrátit.",
    ],
  },
  {
    version: "3.2.0",
    date: "2026-12-23",
    title: "Přehlednější Upozornění a nabídka Více",
    items: [
      "Piktogram projektu se ukládá k projektu, takže je stejný na telefonu i počítači. Ty dřív vybrané se přenesou samy.",
      "Piktogramy projektů jsou i v Upozornění, v poznámce, ve filtrech a při přesunu úkolu.",
      "Detail upozornění má jednu hlavní akci a pod ní stejně velká tlačítka Posunout, Odložit a Vyřízeno.",
      "Nabídka Více je rozdělená na obsah, prostor a účet.",
      "Ozubené kolečko v Upozornění otevře rovnou nastavení upozornění.",
    ],
  },
  {
    version: "3.1.0",
    date: "2026-12-23",
    title: "Přílohy a přesnější připomínky",
    items: [
      "Přílohu u úkolu zase otevřeš a smazaný soubor po sobě nic nenechá.",
      "Když se příloha nenačte, aplikace to řekne a nabídne nový pokus.",
      "Tlačítka u příloh jsou na telefonu větší.",
      "Připomínka přijde do pěti minut od nastaveného času, ne až v celou hodinu.",
    ],
  },
  {
    version: "3.0.0",
    date: "2026-12-23",
    title: "Stejné nastavení všude",
    items: [
      "Vzhled, uložené pohledy, šablony, zkratky a oblíbené projekty jsou na telefonu i počítači stejné.",
      "Nový telefon nebo počítač převezme nastavení hned po přihlášení.",
      "V Upozornění si vybereš, v kolik hodin má přijít denní souhrn.",
      "Připomínka, která kvůli výpadku nepřišla včas, dorazí dodatečně.",
      "Úkol opakovaný každý měsíc 31. se po únoru zase vrátí na 31.",
    ],
  },
  {
    version: "2.21.0",
    date: "2026-12-23",
    title: "Rychlejší otevření a lepší ochrana",
    items: [
      "Přihlášení i běžné obrazovky už nečekají na písma z cizích serverů.",
      "Aplikace odmítne spustit cizí kód nebo poslat data jinam.",
      "Písmo Satoshi zůstává v nabídce Vzhledu a stáhne se, jen když ho používáš.",
    ],
  },
  {
    version: "2.20.0",
    date: "2026-12-23",
    title: "Úklid uvnitř aplikace",
    items: [
      "Zmizely staré verze obrazovek, které už se nepoužívaly. Vzhled ani ovládání se nemění.",
      "Aplikace je o něco menší, takže se aktualizace stáhnou rychleji.",
    ],
  },
  {
    version: "2.19.0",
    date: "2026-12-23",
    title: "Funguje i bez signálu",
    items: [
      "Úkoly a Rychlý seznam můžeš přidávat, upravovat, dokončovat i mazat bez internetu. Odešlou se samy.",
      "Lišta ukáže, kolik změn čeká. Klepnutím na Zobrazit uvidíš které.",
      "Klepnutí na upozornění otevře daný úkol, i když už Zentero běží.",
      "Opakovaný úkol dokončený po termínu dostane další datum až v budoucnu.",
      "Týdenní revize zahrne i úkoly po termínu, bez termínu a čekající, u každého řekne proč.",
      "Asistent v Poznámkách používá skutečnou AI: shrnutí, odrážky, opravu textu, pokračování a úkoly.",
      "Dlouhé seznamy se načtou celé a posouvají se plynuleji.",
    ],
  },
  {
    version: "2.18.0",
    date: "2026-12-22",
    title: "Rychlejší start a jednotné hlášky",
    items: [
      "Zentero se otevře hned s posledními daty a čerstvá si doplní samo.",
      "Bez internetu uvidíš poslední načtený stav i s časem. Po odhlášení se ze zařízení smaže.",
      "Po smazání nebo dokončení můžeš v hlášce rovnou klepnout na Vrátit.",
      "Hlášky mají jeden vzhled, jdou zavřít a chyby jsou srozumitelně česky.",
      "Nastavení je přehlednější: stejné záhlaví všude, na telefonu přepínače nahoře.",
      "V Nastavení › Aplikace zvolíš, kterou stránkou má Zentero začít, a zkontroluješ aktualizaci.",
      "AI asistent v detailu úkolu ukáže možnosti rovnou, bez dalšího rozbalování.",
    ],
  },
  {
    version: "2.17.0",
    date: "2026-12-22",
    title: "Nový editor poznámek",
    items: [
      "Lišta ukazuje, co je zapnuté. Na telefonu ji máš při psaní dole pod textem.",
      "Napiš / a vlož nadpis, úkolový seznam, tabulku, obrázek, odkaz, kód nebo zvýrazněný blok.",
      "Enter v úkolovém seznamu založí další bod. Funguje i ## pro nadpis a - pro odrážky.",
      "Text vložený z webu nebo Wordu se vyčistí od cizích barev a písem.",
      "Klepnutím na odkaz ho otevřeš, upravíš nebo odebereš.",
      "Poznámku upravíš i jako HTML kód a stáhneš ji jako HTML nebo Markdown.",
      "Starší poznámky se samy nemění. Podoba před první úpravou zůstane v historii verzí.",
    ],
  },
  {
    version: "2.16.0",
    date: "2026-12-22",
    title: "Rychlý seznam a Poznámky",
    items: [
      "Rychlý seznam má nové záhlaví a pod ním výrazné pole pro zápis. Termín, priorita a štítky se rozsvítí, jakmile je z textu poznáme.",
      "Položky jsou rozdělené na Po termínu, Dnes, Naplánované a Bez termínu.",
      "Barevná plocha při posunutí lícuje s kartou a položka se dokončí až po delším tažení, ne omylem.",
      "Karty poznámek mají barevné záhlaví, stav, projekt i postup checklistu. Připnuté, K revizi a Archiv jsou na záložkách.",
      "Detail poznámky je zarovnaný jako ostatní stránky. Na počítači jsou vlastnosti a souvislosti v panelu vpravo, na telefonu pod názvem.",
    ],
  },
  {
    version: "2.15.0",
    date: "2026-12-22",
    title: "Jednotné stránky",
    items: [
      "Okno na telefonu zavřeš tažením dolů. Posouvání obsahu má přednost a rozepsaný úkol se neztratí.",
      "Okna Přehledu a týdenní revize mají stejný tvar, záhlaví, tlačítka i materiál jako zbytek aplikace.",
      "Upravit úkol a Převést na úkol mají stejnou mřížku jako Nový úkol. Při převodu z Rychlého seznamu jde nastavit i připomínka, opakování, štítky a na koho čekáš.",
      "Písmo a zaoblení jsou na všech stránkách ze stejné krátké řady, drobné popisky jsou o trochu větší.",
    ],
  },
  {
    version: "2.14.0",
    date: "2026-12-22",
    title: "Jednotná okna",
    items: [
      "Všechna okna mají stejný tvar, okraje i záhlaví, jsou vycentrovaná a řídí se materiálem ze Vzhledu: Liquid Glass, Matný nebo Plný.",
      "Nový úkol je menší a přehlednější. Projekt, termín, priorita a štítky jsou zarovnané v mřížce, ostatní včetně nového odhadu a opakování najdeš pod „Další možnosti“.",
      "Napiš do názvu třeba „zítra v 9:00 !vysoka“ a termín, připomínka i priorita se vyplní samy. Tlačítko „Založit a další“ nechá okno otevřené pro další úkol.",
      "U stavu Čekám rovnou napíšeš, na koho čekáš, a úkol jde odložit na libovolné datum.",
      "Hvězdičky u názvu nového úkolu nechají AI doplnit projekt, termín, prioritu a štítky. Mění jen prázdná pole a návrh jde jedním klepnutím zrušit.",
      "Výběry ukazují piktogramy a barvy: vlajky priorit, stavy, projekty i štítky.",
      "Okna se už neotvírají přes sebe. Výběr se ukáže ve stejném okně a šipka tě vrátí zpět.",
    ],
  },
  {
    version: "2.13.0",
    date: "2026-12-22",
    title: "Jednotný vzhled a nová spodní lišta",
    items: [
      "Spodní lišta na telefonu je nižší a skleněná, její materiál i číslovky si nastavíš ve Vzhledu. Otevřenou sekci ukazuje plynule posuvná kapsle a při psaní na klávesnici se lišta schová.",
      "Mobilní navigace a nabídka Více mají nové, měkčí piktogramy.",
      "Karty mají na telefonu na všech stránkách stejnou šířku jako na Přehledu. Úkoly a Projekty jsou širší, Upozornění už nejdou od kraje ke kraji.",
      "Barva zvolená ve Vzhledu se propíše všude: do Hlavního úkolu, Rychlého seznamu, Upozornění, záložek, statistik i hledání.",
      "Tmavý režim má na všech stránkách stejný grafitový podklad a hledání už v něm nesvítí bíle.",
      "Drobné popisky a text na tlačítkách jsou lépe čitelné ve světlém i tmavém režimu.",
    ],
  },
  {
    version: "2.12.0",
    date: "2026-12-22",
    title: "Nic se neztratí",
    items: [
      "Úkol zapsaný bez signálu zůstane v telefonu a odešle se sám, jakmile bude spojení. Čekající úkoly ukazuje lišta dole.",
      "Po návratu do aplikace se data potichu obnoví, takže vidíš i změny z druhého zařízení.",
      "Když poznámku upravíš na dvou zařízeních zároveň, nic se nepřepíše. Změny se sloučí, nebo si vybereš, co má zůstat.",
      "Chyby spojení jsou česky a aplikace ohlásí, když se nevytvoří další opakování úkolu.",
    ],
  },
  {
    version: "2.11.0",
    date: "2026-12-22",
    title: "Nový Plán",
    items: [
      "Na telefonu začínáš jedním dnem: vidíš volnou kapacitu a dny přepínáš v horním pásu. Rozvrh a úkoly bez plánu mají vlastní záložky.",
      "„Přidat ze zásobníku“ nabídne úkoly, které se do dne ještě vejdou, a průběžně počítá zbývající čas.",
      "V zásobníku můžeš hledat, vybrat víc úkolů najednou a společně jim nastavit odhad nebo den práce.",
      "V nastavení Plánu si zvolíš pracovní dny. Navržený rozvrh bere v úvahu i prioritu.",
    ],
  },
  {
    version: "2.10.0",
    date: "2026-12-22",
    title: "Lehčí navigace",
    items: [
      "Aktivní stránku v postranním panelu označuje jemná glass plocha s barevným piktogramem.",
      "Na telefonu navigace plave nad obsahem v kompaktní 46px liště s ikonami a kulatým tlačítkem plus.",
    ],
  },
  {
    version: "2.9.0",
    date: "2026-12-21",
    title: "Rychlý seznam s více možnostmi",
    items: [
      "Rychlé přidání nabízí termín, prioritu, štítky a popis i přímo v modálu, spolu s náhledem chytrého zápisu.",
      "Při převodu položky na úkol lze určit projekt, řešitele, stav a odhad práce.",
      "Seznam má přehlednější metadata, barevné štítky a sjednocená modální okna.",
    ],
  },
  {
    version: "2.8.1",
    date: "2026-12-21",
    title: "Čistší ovládání Přehledu",
    items: [
      "Rychlé přidání úkolu má jeden obrys a přehlednější tlačítka.",
      "Modály Nový úkol, Rozdělit zadání a Plán dne mají jednotné plochy, čitelnější pole a zaoblené okraje bez přetékání.",
      "Kruh kapacity zobrazuje správnou velikost a výběr termínu a štítků zůstává dostupný i na úzkém telefonu.",
    ],
  },
  {
    version: "2.8.0",
    date: "2026-12-21",
    title: "Propojený rám a vlastní piktogramy",
    items: [
      "Aplikace má nové rozvržení Propojeného rámu s plnou šířkou stránek, jednotným okrajem a horizontálními záložkami v Nastavení i Administraci.",
      "Pracovní prostory i jednotlivé projekty nově nabízejí 18 vlastních piktogramů se synchronizací přes Supabase napříč zařízeními.",
      "Okno „Co je nového“ má přepracovanou hlavičku, karty novinek a přehlednou časovou osu starších verzí. Tmavý režim i tlačítka v modálech jsou barevně sjednocené.",
    ],
  },
  {
    version: "2.7.0",
    date: "2026-12-21",
    title: "Nový vzhled poznámek",
    items: [
      "Galerie má sjednocené karty, barevné obálky připnutých poznámek a náhledy kontrolních seznamů.",
      "Editor nabízí soustředění, kompaktní vlastnosti, souvislosti a samostatný přístup k historii a AI asistentovi.",
      "Filtry, přehled poznámek a výběr štítků mají upravené modály pro telefon i desktop.",
    ],
  },
  {
    version: "2.6.0",
    date: "2026-12-20",
    title: "Přehlednější Moje úkoly",
    items: [
      "Filtry v Přehledu mají sjednocený panel, plynulý přechod aktivní záložky a kompaktní počty úkolů.",
      "Na telefonu jsou hledání, Mám chvíli, řazení a filtry vedle nadpisu. Záložky lze posouvat prstem.",
      "Názvy projektů, termíny, odhady a podúkoly na kartách se správně zarovnávají i při delším textu a zůstávají interaktivní.",
    ],
  },
  {
    version: "2.5.2",
    date: "2026-12-20",
    title: "Plynulejší návrat do projektu",
    items: ["Po zavření detailu úkolu nebo obnovení stránky zůstane otevřená poslední záložka projektu, například Kanban."],
  },
  {
    version: "2.5.1",
    date: "2026-12-20",
    title: "Interaktivnější projektové úkoly",
    items: [
      "Karty Kanbanu mají čitelnější štítky a samostatné ovládání priority, odhadu a termínu.",
      "Kliknutí na štítky, termín nebo odhad otevře příslušnou část detailu úkolu také z projektového seznamu a Přehledu.",
      "Kalendář reaguje na kliknutí na celé datum a vybrané štítky mají oddělené obrysy.",
    ],
  },
  {
    version: "2.5.0",
    date: "2026-12-20",
    title: "Projekty podle schváleného návrhu",
    items: [
      "Přehled projektů má kompaktnější vyhledávání a řazení.",
      "Detail, seznam úkolů a Kanban mají stejné rozložení na počítači i telefonu jako ve schváleném návrhu, včetně průběhu projektu a rychlého přechodu mezi sloupci.",
      "Poznámku lze rychle pojmenovat přímo v projektu a přepínat mezi poznámkami projektu a prostoru.",
    ],
  },
  {
    version: "2.4.0",
    date: "2026-12-20",
    title: "Přehled příjemnější na telefonu",
    items: [
      "Přizpůsobení najdeš přímo v záhlaví Přehledu, hledání úkolů u seznamu. Nový jemný vzor pozadí lze vypnout.",
      "Můj den má přehlednější výběr úkolů a dokáže doplnit práci do volné kapacity podle priority a odhadu.",
      "Při úpravě úkolu lze rychle vybrat dnešek, zítřek, termín za týden nebo termín odstranit.",
      "Aktivní projekty v postranním panelu mají stejné piktogramy jako jejich projektové karty.",
    ],
  },
  {
    version: "2.3.3",
    date: "2026-12-20",
    title: "Spodní lišta o kousek výš",
    items: ["Spodní lišta i s tlačítky je v aplikaci na ploše o kousek výš nad čárou pro návrat na plochu."],
  },
  {
    version: "2.3.2",
    date: "2026-12-20",
    title: "Projekty a nastavení podle návrhu",
    items: [
      "Záložky v Projektech vypadají stejně jako v Úkolech a obálky karet jsou nižší, takže se na obrazovku vejde víc projektů.",
      "Nastavení na telefonu už nemá obsah ve vnořeném rámečku a nadpis je větší, jako v návrhu.",
    ],
  },
  {
    version: "2.3.1",
    date: "2026-12-19",
    title: "Správné popisky termínů při rychlém zadání",
    items: [
      "Štítek s termínem v okně Nový úkol už není posunutý o den: dnešek ukazuje „dnes“, zítřek „zítra“ a pozítří „pozítří“.",
    ],
  },
  {
    version: "2.3.0",
    date: "2026-12-19",
    title: "Úspornější telefon: filtry v jednom řádku a menší hero",
    items: [
      "Záložky Aktivní, Dnes, Čekám a Hotovo jsou na telefonu posuvné pilulky v jednom řádku. Vybrat a Filtry jsou vedle nich jako ikony a tečka na Filtrech ukazuje, že je nějaký filtr zapnutý.",
      "Hlavní úkol v Úkolech je nižší a tlačítko Soustředit se je menší a vpravo dole.",
      "Úvodní karta na Přehledu je kompaktnější: datum a čas jsou nahoře v jedné řadě, pozdrav na dva řádky a počasí se svátkem jako štítek.",
    ],
  },
  {
    version: "2.2.3",
    date: "2026-12-19",
    title: "Spodní lišta na svém místě",
    items: [
      "Spodní lišta v aplikaci na ploše je kousek nad čárou pro návrat na plochu, takže jsou ikony i popisky dobře vidět a dole zůstává malá mezera.",
    ],
  },
  {
    version: "2.2.2",
    date: "2026-12-19",
    title: "Konec rozmazané horní lišty",
    items: [
      "Stavová lišta iPhonu je teď neprůhledná, takže iOS přes horní část aplikace nekreslí rozmazaný pruh. Projeví se po odebrání ikony z plochy a novém přidání.",
      "Karty úkolů mají projekt zarovnaný k levému okraji a dole vždy termín, prioritu, řešitele a štítky. Prázdná pole jsou tlumená a jedním klepnutím se vyplní.",
    ],
  },
  {
    version: "2.2.1",
    date: "2026-12-19",
    title: "Ostřejší horní lišta a hezčí načítání",
    items: [
      "Horní lišta pod hodinami už na iPhonu nemá být rozmazaná. Záhlaví aplikace i detailu úkolu je neprůhledné.",
      "Štítky v detailu úkolu jsou úspornější: nabídka všech štítků se ukáže až po klepnutí do pole Přidat štítek.",
      "Místo textu „Načítám…“ se ukazuje znak Zentera s běžící linkou.",
    ],
  },
  {
    version: "2.2.0",
    date: "2026-12-19",
    title: "Nový vzhled celé aplikace",
    items: [
      "Detail úkolu je přehlednější: podúkoly nahoře, Kontext a Organizace ve skupinách, méně častá pole sbalená do řádků se shrnutím a dole tlačítko Dokončit.",
      "Seznam úkolů na telefonu ukazuje pod názvem termín a projekt, vpravo prioritu. Karty skrývají prázdná pole a stav mají jako barevný štítek.",
      "Okno Nový úkol, AI plán dne a nabídky po podržení úkolu jsou v novém stylu.",
      "Termíny se všude zobrazují česky, i v projektu a v připomínce.",
      "Nastavení začíná rovnou obsahem, nahoře je jen krátká navigace.",
      "Nové logo, ikony a spodní lišta s počty uvnitř.",
    ],
  },
];

