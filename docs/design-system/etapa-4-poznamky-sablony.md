# Etapa 4 · Poznámky a Šablony

Skutečná sekce `#notes` má pilot `VITE_NOTES_PILOT=true` (v dev výchozí; lze vypnout `?notes=0`). Galerie, seznam a šablony používají společné tokeny DesignRoot. Editor zachovává stávající `NoteBlockEditor`, debounce, potvrzení serveru, obnovu lokálního konceptu a existující vztahy k projektům a úkolům. Nové ovládání formátování pracuje přímo s tímto editorem; obsah dál prochází existující sanitizací. Čtenář má titul i text pouze ke čtení.

- Připnuté obálky, kompaktní seznam, filtry projektu, stavu, štítku a data, hledání bez diakritiky, archiv, duplikace a kontextové akce.
- Přehled revizí, otevřené kontrolní body v poznámkách a naposledy otevřené poznámky. Kontrolní bod aktualizuje obsah příslušné poznámky existující mutací a nemění stav propojeného úkolu.
- Obálka a ikona v úrovni názvu, formátovací lišta, datum návratu, automatické souvislosti podle projektu, štítků a úkolů a ruční obousměrné propojení.
- Předchozí potvrzené verze (nejvýše pět na poznámku v prohlížeči), obnova přes potvrzení a původní zápis poznámky. Otevření historie a vytvoření šablony z editoru jsou dostupné po dokončení uložení.
- Existujících 12 šablon poznámek, upravitelný náhled před vytvořením, vlastní šablony z celého obsahu nebo nadpisů. Při použití se resetují kontrolní body a nepřenášejí se databázové vazby na úkoly/projekty ani termín revize. Textový editor podporuje tučné a kurzivní písmo, přeškrtnutí, nadpisy, odrážky, číslování a citace.
- QuickAdd nabízí existující šablony úkolů z nastavení prostoru a předvyplňuje pole přes sdílený `taskPreset`; samotné založení úkolu zůstává standardním zápisem.

Osobní obálky, revize, souvislosti mezi poznámkami, šablony a historie jsou v prohlížeči podle účtu a prostoru. Revize nepředstavují serverové upozornění. Stávající sdílené projektové/úkolové vztahy a text se ukládají do Supabase. Nebyla přidána migrace ani nová navigační stránka.

Ověřeno: `test:notes` 1440 a 390 px (filtry, editor, revize, vazba, vytvoření ze šablony; navíc na desktopu formátování, obnova historie, vlastní šablona, kontrolní bod), 320 px role viewer. Vizuální úprava mobilního záhlaví po první kontrole. 304/304 jednotkových testů, dvě původní lint upozornění, produkční sestavení s piloty. Živý frontend `scripts/rls-live/phase4.mjs` v odděleném syntetickém prostoru pro účet test RLS: 5/5 kontrol (vložení rychlé položky, archivace, obnova, vytvoření poznámky ze šablony a okamžitý odchod během úpravy); vytvořený prostor odstraněn. Fyzické iOS/Android a globální galerie šablon propojená s novou navigací nejsou ověřeny.
