# Zentero 3.29.1 · Audit rozhraní

Ověřeno na sestavení z c39adb1 s testovacími daty, včetně dlouhých názvů. Celkem 16 obrazovek v pěti šířkách. WebKit 320 × 640, 390 × 844 a 768 × 1 024. Chromium 1 024 × 768 a 1 440 × 900. Šířky 320 a 1 024 používaly tmavé schéma prohlížeče, ostatní světlé. Přihlášení má vlastní vzhled.

Kontrola zahrnovala snímky, rozměry prvků a u překryvů také cíle ukazatele přes elementFromPoint. Nezahrnovala fyzický iPhone, systémovou klávesnici, správu administrátora ani všechny stavy chyb. P3 jsou návrhy k doladění. Audit nemění aplikaci.

**Rozsah** — Přehled, Moje úkoly, Detail úkolu, Nový úkol, Projekty, Rychlý seznam, Plán, Štítky, Poznámky, Asistent, Hledání, Upozornění, Přihlášení, Detail projektu, Profil, Nastavení prostoru.

## 1. P1 · Postranní panel překrývá detail

Při 1 024 px leží Nový úkol přes název otevřeného úkolu. Na 768 i 1 024 px patřilo všech pět vzorků 35 px od levé hrany dialogu navigaci. Na 1 440 px patřily všechny dialogu.

Přenést vrstvu dialogu nad celý obal aplikace a po dobu otevření znepřístupnit pozadí. Vlevo musí jít upravit název bez aktivace navigace.

`src/shell/shell.css · .main-column a .zs-rail` · 1024 px

## 2. P1 · Navigace zachytává kliknutí v hledání

Otevři hledání pomocí ⌘K na šířce 1 024 px. Levý okraj překrývá panel s tlačítkem Nový úkol. V pěti měřených bodech má přednost navigace.

Opravit společně s detailem. Ověřit kliknutí do pole i na první výsledek, průchod tabulátorem a návrat fokusu po zavření.

`src/shell/shell.css · .zs-palette-backdrop` · 1024 px

## 3. P1 · Přepínač zobrazení je prázdný

V Projektech mají Karty a Seznam na 320 px šířku pouze 14 px a jejich ikony 0 px. Na 390 px mají ikony 17 px. Výjimka v CSS očekává záložky hned za nadpisem, mezi nimi je ale vyhledávání.

Rozlišit přepínač s ikonami vlastní třídou a na úzkém displeji jej přesunout k vyhledávání. Obě ikony musí zůstat viditelné a samostatně stisknutelné.

`src/pages/projects/projects.css · @container (max-width:355px)` · 320 px

## 4. P2 · Pod formulářem prosvítají jiné úkoly

WebKit zobrazuje v polích formuláře text ze seznamu na pozadí. Dopad se může podle zařízení lišit.

Použít stejný čitelný podklad jako u výběru osoby. Zkontrolovat s klávesnicí, bez rozostření a v obou režimech.

`src/design/windows.css · .zt-dialog` · 390 px

## 5. P2 · Dlouhý projekt vytlačí čas upozornění

U položky Zkontrolovat faktury končí název projektu na hraně karty. Čas není vidět. Zástupný text hledání je také useknutý.

Vyhradit místo pro čas, zkrátit jen název projektu s výpustkou. Na úzkém telefonu použít Hledat…

`src/shell/NotificationsPage.jsx · .zn-row-meta` · 320 px

## 6. P2 · Štítek končí bez výpustky

U Zkontrolovat faktury je z názvu Uživatelské testování a připomínky vidět jen Uživatelské. Obsah štítku přesahuje dostupnou šířku o 145 px.

Oddělit ikonu od textu, text zkrátit výpustkou a zachovat celý název v detailu. Ověřit i více štítků.

`src/pages/tasks/TaskItem.jsx · .mu-sub > .mu-tag` · 390 px

## 7. P2 · Týdenní plán láme slova na slabiky

Při 768 a 1 024 px je týden rozdělen do velmi úzkých sloupců. První dlouhý úkol zabere většinu dostupné výšky. Stav má na PC plochu 19 × 20 px, v denním zobrazení na telefonu 28 × 28 px.

Podle šířky obsahu nabídnout méně dní, zvětšit plochu pro změnu stavu a po třech řádcích umožnit rozbalení názvu.

`src/pages/plan/plan-v2.css · .pv-status a .pv-title` · 1024 px

## 8. P3 · Další části nastavení se obtížně hledají

Řada záložek končí uprostřed názvu další části. Vodorovný posun funguje jako způsob navigace, ale na snímku nemá jasnou nápovědu.

Doplnit tlačítko pro výběr sekce a udržet aktivní záložku celou ve výřezu.

`Nastavení · .ws-tab` · 390 px

## 9. P3 · Přehled je na menším notebooku stísněný

Pozdrav se láme do tří řádků a mezi šesti ukazateli v jednom řádku zbývá málo prostoru. Na 768 px jsou ukazatele přehlednější.

Přepínat rozložení podle skutečné šířky panelu. Ověřit variantu se dvěma řádky po třech kartách a delším jménem.

`Přehled · záhlaví a statistiky` · 1024 px

## 10. P3 · Malé zavírací tlačítko

Zavření vyhledávání měří 30 × 30 px. Na telefonu je menší než okolní ovládání.

Ponechat velikost ikony a zvětšit dotykovou plochu na 44 × 44 px. Zkontrolovat, že nezasahuje do textového pole.

`Vyhledávání · .zs-icon-btn` · 390 px
