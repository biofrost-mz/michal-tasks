# Etapa 2 · Štítky

Pilot Reactu na /#tags a místní ukázka na /?tags-demo=1. Produkční přepínač VITE_TAGS_PILOT=true. Referenční návrh scratch/zentero-stitky-studio/preview.html.

## Rozsah a rozdíly

- Sdílené vytvoření, přejmenování, barva, smazání a přímé přiřazení k úkolu používají současný model Supabase. Kaskádové odstranění vazeb task_tags ověřeno v databázových metadatech. Poznámky uchovávají názvy a při změně štítku se automaticky nepřepisují.
- Vyhledávání, skupiny, oblíbené, ruční řazení šipkami, archiv, ikona, styl, popis, kombinace a vzhled rozbalených karet jsou osobní volby pro uživatele a prostor v místním úložišti. Osm sad vytváří skutečné štítky. Platnost skrývá štítek v místním archivu. Pravidla rozšiřují výsledky zde a přiřazení je možné potvrdit ručně.
- Proti schválené ukázce chybí slučování a návrat po smazání, přetahování, výlučné skupiny, hromadná správa mimo archiv, skutečné akce při přiřazení, odebrání při expiraci/dokončení, přímé vazby na další entity, úprava/vytvoření úkolu uvnitř detailu, rozšířené AI návrhy a globální vzhled štítků na kartách úkolů. Odhady a poslední použití se nezobrazují. Odloženo na produktové rozšíření a etapy 4–5 podle datového kontraktu.

## Ověření a závada

Test scripts/check-tags.mjs pokrývá šest šířek, čtyři role, CRUD, přiřazení, odmítnutý zápis, archiv, kombinace, sady a původní zobrazení s náhradou Supabase. Ve výchozí revizi všech šest šířek prošlo. Opraveno čtení globalThis.location?.search pro testy běžící v Node.

Při úspěšném přepnutí dvou pracovních prostorů na simulovaných datech seznam zobrazí správné položky na desktopu 1440 px i mobilu 390 px přes běžné navigační ovládání. Při simulovaném odmítnutí načtení tags druhého prostoru AppContext.switchWorkspace v catch ponechá stará data, finally nastaví loaded=true a TagStudio vykreslí původní štítky pod novým názvem prostoru. Reprodukce scratch/etapa2-tags/check-switch.mjs, výpis switch.log a snímky switch-failure1440.png a switch-failure390.png. Blokuje vydání. Závada je ve společném načítání prostoru a předcházela novému panelu. Pro tento audit ponechána k samostatné opravě. Živé zápisy, fyzické iOS a Android a přepnutí v samostatném mobilním PWA nejsou ověřené.


## Kontroly po začlenění main

Návratový kód 0 pro npm run lint (dvě původní upozornění), npm test (274 testů, 39 souborů), npm run build, test:tags, test:team, test:workspace, test:delivery, test:profile, test:appearance a test:design. Sestavení se všemi šesti piloty také prošlo. Samostatně sestaveny předchozí etapy 0, 1, profil, prostor, doručování a tým. Výpisy jsou v scratch/etapa2-tags/final-checks a stage-builds. Závada z cíleného testu přepnutí zůstává otevřená, standardní testy ji nepokrývají.

## Dokončení rozšířených funkcí

Doplněno transakční sloučení bez duplicit, obnova smazaných štítků s přímými vazbami v rámci otevřené relace, přesun tažením v ručním řazení, výlučné skupiny, hromadná změna skupiny/barvy/oblíbených, osobní vazby k projektům, poznámkám, rychlým položkám a členům, vytvoření úkolu s přímým štítkem, přehled podobných a nepoužitých štítků a nastavení vzhledu na kartách úkolů i v seznamu a Přehledu. Automatizace priority, řešitele, připomínky a podúkolů se potvrzuje při přiřazení ve Štítcích. Zpracování platnosti a dokončených úkolů je explicitní dávková akce. Místní preference jsou oddělené podle účtu a prostoru. Výlučnost a potvrzení akcí platí i při ručním přiřazení v detailu úkolu a při rychlém přidání, včetně výběru AI návrhů. Ostatní vstupy budou sjednoceny v etapě 5. Skutečné odhady práce nejsou součástí nynějšího sdíleného modelu.

Migrace 20261219120000_tag_studio_transactions.sql přidává SECURITY INVOKER RPC pro sloučení a snapshot/obnovu. Žádné původní RLS politiky nemění. Test proti izolovanému PostgreSQL (PGlite) ověřil deduplikaci, zachování vazeb i na úkol v koši, obnovu, odmítnutí duplicity, odmítnutí sloučení do jiného prostoru a pozorovatele. Rollback odstraňuje pouze novou funkci. Původní nevratné smazání zůstává dostupné. Nové návrhy jsou místní heuristiky s potvrzením, žádné externí AI volání.

Koš a Štítky byly ověřeny v samostatném worktree. Prohlížečový test check-tags-advanced.mjs používá náhradu Supabase pro sloučení, obnovu, výlučné skupiny, akce a hromadný výběr na šířkách 1440 a 390 px.

Oprava izolace pracovních prostorů byla začleněna z commitu 7368bf5. Migrace 20261219120000_tag_studio_transactions.sql byla aplikována po RLS migraci 20261218180000. Integrační test v izolovaném PostgreSQL a 50 živých kontrol nad dočasnými testovacími prostory prošly; prostory byly následně odstraněny.

Závěrečné ověření po začlenění izolace: 293/293 testů (41 souborů), lint bez chyb (dvě původní upozornění), produkční build a test:workspace, test:appearance, test:tags-advanced a test:trash prošly opakovaně sekvenčně. test:tags, test:team, test:delivery, test:profile a test:design prošly ve spojené větvi před posledním doplněním akcí štítků. Fyzické iOS a Android nejsou ověřeny.
