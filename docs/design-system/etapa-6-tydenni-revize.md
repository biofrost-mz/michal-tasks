# Etapa 6 · Týdenní revize

Pilot navazuje na schválený náhled `zentero-revize`. V hledání spusť akci **Týdenní úklid**. Původní navigace ji nazývá **Týdenní čistka**. Oba obaly otevírají stejnou revizi přes `openWeeklyCleanup`. Nepřibyla další stránka ani hash. Zůstává možnost návratu na místo, odkud uživatel revizi spustil.

## Co se mění

- Revize vybírá otevřené úkoly bez aktivity déle než 14 dní. Fronta se při otevření ustálí, aby nepotvrzená změna nepřeskočila na další položku. Výběr lze zúžit na úkoly po termínu, bez termínu nebo ve stavu Čekám. Řazení Závazky dává přednost termínům, poté čekání.
- Na velké obrazovce je detail vedle fronty. Na mobilu se otevírá ve spodním panelu. Projít postupně pracuje i nad filtrem. Přeskočit posune úkol na konec.
- Dokončení, odložení, přidání podúkolů a přesun do koše používají stávající mutace. Odložení mění sdílený termín odevzdání a zachovává osobní den práce. Při rozdělení přibudou alespoň dva jedinečné kroky. Původní podúkoly a jejich zaškrtnutí zůstávají.
- Ponechat je osobní rozhodnutí. Po dobu 14 dní se úkol v tomto prohlížeči nenabízí znovu. Historie se ukládá do localStorage odděleně podle uživatele a prostoru. Obsahuje identifikátory, předchozí stav a termín a u rozdělení také text nových kroků. Při čtení se ignorují rozhodnutí starší 14 dní, při dalším zápisu se vynechají. Data historie se mezi zařízeními nesynchronizují.
- Vrácení rozdělení zachová cizí kroky a odmítne odebrat mezitím upravené, připnuté nebo dokončené podúkoly. U opakovaných úkolů nelze přes historii vrátit dokončení, protože může vzniknout nový výskyt. Koš při návratu z revize obnoví původní stav. Ostatní vstupy do obnovy nadále používají To do.
- AI se spustí výhradně na vyžádání přes stávající `ai-task-assist` s akcí `cleanup_review`. Do požadavku jde nejvýše 15 položek z výběru včetně právě otevřené. Zohlední se vypnutí AI, nastavení návrhů kroků a vyloučené projekty. Rada sama nic neukládá.

## Plán a souhrn

Výhled je od pondělí do pátku příštího týdne. Zahrnuje aktivní projekty a úkoly bez projektu. Práce s osobním rozvrhem má přednost, u otevřených úkolů bez dne práce se použije termín. Úkol se započte jednou, bez odhadu nezabírá čas. Svátky mají nulovou kapacitu, pokud jim uživatel nenastavil výjimku. Rezervace se od kapacity odečítají. Posuvník zkouší alternativní kapacitu jen pro tuto revizi.

Výběr až tří priorit využívá Top, termíny a prioritu. Nabízí připnutý nebo první otevřený krok a u čekání připomenutí. Výběr se přidá i do kopírovaného souhrnu. Neprovádí žádné změny v Top ani v osobním rozvrhu.

## Aktivace a kontrola

- Vývojový server má pilot zapnutý ve výchozím stavu. Při nenastaveném přepínači otevře `?review=0` původní verzi.
- V produkčním buildu je potřeba `VITE_REVIEW_PILOT=true`. Pro návrat přepínač vypni a sestav aplikaci znovu. Pilot nemění databázové schéma. K načtení osobního rozvrhu slouží migrace Plánu `20261219180000`. Pokud čtení selže, souhrn vysvětlí náhradní výpočet podle termínů.
- `npm run test:review` používá Chromium a izolovaná data včetně simulované odpovědi AI. Snímky jsou ve `scratch/etapa6-review/`. `npm test` zahrnuje hranici 14 dní, izolaci, svátky, rezervace, priority a ochranu změněných kroků. Související kontroly jsou `test:plan`, `test:trash` a `test:shell`.
- Před vydáním ověřit na skutečném zařízení Safari, datové zápisy přes Supabase, odpověď nasazené AI a soulad výhledu s osobním rozvrhem po migraci.
