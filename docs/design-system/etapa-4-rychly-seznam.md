# Etapa 4 · Rychlý seznam

Pilot se otevírá ve skutečné sekci `#quick-todos`. Produkční sestavení jej aktivuje `VITE_QUICK_PILOT=true`, v dev jej lze vypnout pomocí `?quick=0`. Převod na úkol používá stávající `quickTodoPromoteService` včetně ochrany proti duplicitě a dokončení částečné archivace.

- Rychlé zadání po řádcích, rozpoznání českého termínu a prioritních značek, možnost ponechat původní text, výběr existujících názvů štítků a přímý textový zápis. Při chybě zůstávají neuložené řádky v poli.
- Aktivní, Dnes včetně zpoždění a Archiv, hledání bez diakritiky, řazení, priority a kompaktní kontextové akce. Archivované případy lze obnovit i na mobilu.
- Oblíbené, historie a vlastní sady jsou osobní preference v prohlížeči podle účtu a prostoru. Kopie nenese ID, původní datum ani stav. Sady nepřidají již aktivní názvy.
- Tah doleva má původní práh 35 px, doprava výchozí vypnutí a volitelnou nabídku/termín zítra od 65 px. Svislý a přerušený pohyb položku nemění. Prvních a posledních 30 px zůstává pro navigaci. Převzetí implicitního dotyku z dětského prvku nesmí gesto zrušit.
- Rychlé zápisy používají aktivní workspace; aktualizace a mazání jsou explicitně filtrované také podle workspace_id. Po změně kontextu se nesmí vrátit starý snapshot do nového prostoru; rollback zasahuje jen dotčenou položku. Potvrzení zápisu předchází úspěšné hlášce u nového zápisu a dokončení.

Ověření `test:quick`: 1440 a 390 px, včetně selhání vložení a zachování původního textu, chytrého zápisu, oblíbených, historie, sad, dotykového tahu, přerušení a volitelného gesta doprava. Na 320 px ověřena role viewer. Testy používají izolovanou náhradu Supabase; testy mutation hooku ověřují změnu prostoru během odmítnutého zápisu a souběžné přidání. Živý frontend následně ověřen v odděleném testovacím prostoru (souhrn 5/5 kontrol v [Poznámky a Šablony](etapa-4-poznamky-sablony.md)). Fyzický telefon ještě není ověřen. Navigační plovoucí akce a globální klávesové zkratky jsou součástí Claudovy etapy 3. Žádná nová migrace.
