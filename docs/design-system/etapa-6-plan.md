# Etapa 6 · Plán

Vývojový pilot podle schváleného návrhu `zentero-plan`. Zůstává cesta `#timeline`, stávající vstup z navigace i otevření úplného detailu přes `setTaskDetail(id)`. Návrh nevyžaduje změny obalu. Týdenní revize a Přehled jsou samostatné části etapy 6.

## Jak s plánem pracovat

- Na počítači začínáš na časové ose podle projektů, na mobilu v agendě. Pro obě zobrazení lze zvolit 7, 14 nebo 30 dní. Rozsah se pamatuje zvlášť pro účet a prostor.
- **Den práce** je soukromý. **Termín odevzdání** je sdílený údaj úkolu. Existující termíny se automaticky nekopírují do osobního rozvrhu. Zobrazení uvádí zvlášť termíny mimo den práce a úkoly bez plánu. Při prázdném období je návrh rozvržení dostupný i nad kalendářem.
- Úkol přetáhni myší nebo za úchyt na dotykové obrazovce. Stejnou změnu lze provést z klávesnice přes editor. Přesun mění pouze den, zachová projekt, termín i pořadí v Kanbanu. Při překročení termínu či kapacity nebo chybějícím odhadu se otevře editor k potvrzení.
- Výchozí kapacita je šest hodin v pracovní den a nula o víkendu. V detailu dne lze nastavit výjimku a rezervovat čas s důvodem. Rezervace nemá pevný začátek. Filtr projektu ani skrytí hotových úkolů neuvolní už obsazený čas.
- Rozvržení vybírá úkoly To do s odhadem podle nejbližšího termínu. Vyrovnání přetížených dní zkouší přesuny i výměnu dvojice úkolů. Návrh nepřemisťuje zamčené úkoly, neplánuje do minulosti ani za termín. Uživatel návrh potvrzuje. Výpočet probíhá lokálně bez AI.
- Do deseti sekund lze vrátit poslední změnu osobního rozvrhu. Sdílené změny úkolu včetně vytvoření zůstávají zachované.

## Uložení a zapnutí

1. V izolovaném prázdném PostgreSQL spusť `psql -v ON_ERROR_STOP=1 -f supabase/tests/work_plan_integration.sql`. Test vytváří vlastní role a pomocné funkce v transakci. Nepouštěj jej na živé databázi.
2. Před nasazením ověř dostupnost funkcí `user_workspace_ids()` a `user_editor_workspace_ids()` pro authenticated a pořadí migrací po integraci. Po schválení aplikuj `20261219180000_personal_work_plans.sql` před aktivací pilotu. Na stagingu ověř dva členy, změnu role na pozorovatele, odebrání přístupu a střet dvou karet prohlížeče.
3. Ve vývoji je pilot výchozí. Bez migrace použij `?plan=0#timeline` při nenastaveném přepínači. V produkčním buildu jej zapne až `VITE_PLAN_PILOT=true`. Pro návrat sestav aplikaci s hodnotou false. Data ponech v tabulce.

Tabulka `personal_work_plans` má jeden řádek na účet a prostor. Člen vidí jen svůj rozvrh, zapisuje pouze editor. Záznam obsahuje kapacitu, výjimky a mapu ID úkolů na dny se zámky. Nepřenáší názvy úkolů. Verze UUID chrání před přepsáním novějších změn na jiném zařízení. Po konfliktu je nutné načíst nový stav. Přepnutí prostoru odpojí i rozpracovaný editor.

Sdílený úkol a soukromý rozvrh mají samostatné zápisy. Při selhání druhého zápisu aplikace upozorní, že úkol už je uložený. Po obnovení zkontroluj jeho den práce. Při nedostupnosti úložiště se nezobrazuje falešně prázdný plán.

## Ověření

- `npm test` zahrnuje model termínů, změnu času, kapacitu, výměny úkolů a validaci dat.
- `npm run test:plan` spouští Chromium nad izolovanými daty. Testuje mobilní agendu, časovou osu, přetížení, vrácení, editor, oprávnění, odmítnutí zápisu a přepnutí prostoru. Snímky jsou ve `scratch/etapa6-plan/`.
- Regrese pokrývají `test:shell`, `test:tasks` a `test:projects`. Před vydáním zbývá ověřit skutečné API po migraci a dotykové ovládání v Safari na iPhonu.

> **Od 3.4.0** platí časová osa dne, ruční pořadí, pevný začátek a panel Nedokončené z minula, viz `ROADMAP.md`. Přetažení už neotevírá potvrzení a volba 30 dní je nahrazená 4 týdny.

## Plán v2 · 2.11.0 (22. 12. 2026)

Rozvržení podle schváleného náhledu `zentero-plan-v2`. Úložiště, oprávnění ani zápis úkolů se nemění, nová migrace není potřeba.

- **Počítač:** pohledy Týden, Projekty a Agenda, vedle nich zásobník „Bez plánu“ s hledáním, skupinami, výběrem a společným odhadem či plánováním. Souhrn ukazuje kapacitu, úkoly bez plánu, bez odhadu a po termínu.
- **Mobil:** záložky Rozvrh a Bez plánu, pohledy Den a Agenda, pás dnů, sbalený souhrn týdne a sbalené hotové úkoly. Den práce se mění tlačítkem, přetahování úchytem na mobilu nahradil dialog.
- **Doplnit den:** nabízí úkoly, které se vejdou do volné kapacity, nečekají a nejsou po termínu. Volba „Všechny úkoly“ omezení zruší a dialog upozorní na překročení.
- **Pracovní dny:** pole `weekdays` v osobním plánu (0 = neděle). Starší plány bez něj používají pondělí až pátek. Stejné dny používá kapacita v Přehledu a v Týdenní revizi. Starší verze aplikace pole nezná a při uložení plánu ho odstraní.
- Návrh rozvrhu řadí úkoly podle termínu, potom podle priority.

`npm run test:plan` kontroluje i nové části. `PLAN_STRESS=1` přidá 72 úkolů v 16 projektech, `DETAIL_WIDTH=390` omezí běh na jednu šířku.
