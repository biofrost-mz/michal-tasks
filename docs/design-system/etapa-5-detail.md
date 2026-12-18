# Etapa 5 · Detail úkolu

Základ větve `codex/zentero-etapa5` je společné sloučení `a848362`. Pilot `VITE_TASK_DETAIL_PILOT=true` lze v dev vypnout `?task-detail=0`. Detail se otevírá stávajícím `setTaskDetail(id)`, v pilotu má celoplošnou kompozici a vlastní návrat. Hash, model navigace, App shell a vstup z hledání/upozornění se nemění. Na mobilu respektuje `--mobile-main-bottom-padding` i u vlastních dialogů.

- Barevné stavové kolečko a vlajka priority, vlastní rozbalovací nabídky, projekt v záhlaví, sjednocený obrys, jemný pattern, naléhavost termínu.
- Odhad práce s předvolbami a vlastním počtem minut. Strukturované čekání na jednu nebo více osob, výběr známých osob v prostoru nebo přidání zadaného jména, důvod, ukončení čekání a návrat do rozpracováno. Starší text `waiting_for` je nadále čitelný pro AI a původní frontend. Jestliže starší klient změní samotný text, nový detail zobrazí aktuální text jako důvod, bez nesprávného přiřazení starých osob.
- Velké seznamy podúkolů mají náhled přednostně zbývajících kroků, vyhledávání a výběr hotových/zbývajících. Připnutý další krok v datech podúkolů zachovává původní pořadí. Kontextové úpravy fází, popisu a štítků, skutečné existující služby příloh, poznámek, připomínek, opakování, AI a komunikace.
- Ukládání názvu a popisu hlídá rozepsaná pole; prázdný název při zavírání již nesmaže úkol. Chybný zápis ponechá editor otevřený s možností úprav nebo zahození změn. Běžné `updateTaskDB` zapisuje také podle aktivního workspace_id. Viewer má čtení, nikoli nabídku zápisu.

Migrace `20261219140000_task_detail_metadata.sql` byla aplikována po `20261219130000`. Přidává nullable `estimate_minutes` a `waiting_context`, RLS zůstává stejné. Izolovaná SQL kontrola i živá zkouška `scripts/rls-live/task-detail.mjs` prošly 14/14; samostatný testovací prostor odstraněn. Pro návrat frontendu postačuje vypnutí pilota; přidaná pole obsahují uživatelská data a nemají se při návratu odstraňovat.

Prohlížeč `scripts/check-task-detail.mjs` 1440/390/320 px a desktop s `?nav=0`, změny stavu/priorit, odhad, čekání, editace podúkolů a ochrana prázdného názvu. Při první vizuální kontrole opraven překryv sloupců, zmenšování hero a spodní lišta přes dialog. Fyzický telefon, VoiceOver a funkcionality mimo tento detail budou ověřovány při závěrečné integraci.

## Oprávnění k mazání projektů

Vlastník a správce prostoru mohou projekt přesunout do koše, obnovu vrátit a trvale smazat. Člen s editorskou rolí může projekt vytvořit, upravit, archivovat a obnovit z koše. Viewer nemůže zapisovat. Kontrolu v UI doplňuje podmínka v mutačním hooku a v operacích koše. Trvalé smazání projektu provede jediný ověřený zápis omezený na ID, workspace a stav deleted, vazby úkolů řeší cizí klíč databáze.

Migrace `20261219150000_project_delete_owner_admin.sql` byla převzata do main v commitu `173ae92`. Po sloučení s `228d00a` bylo pouze čtením historie migrací potvrzeno, že živá DB eviduje obě migrace etapy 5 i následnou migraci `20261219160000`. Nové zápisy do produkce vyžadují výslovný souhlas. Lokální SQL regresní test `supabase/tests/project_delete_integration.sql` ověřil owner/admin/member/viewer, izolaci prostorů a zachování propojeného úkolu. Živý regresní skript `scripts/rls-live/project-delete.mjs` je připravený, po předání od Clauda se na produkci nespouštěl.

Detail stále používá `setTaskDetail(id)`, bez nové adresy. Projektový AI chat bude navazovat na `openProject(id)`; podrobnosti budou řešeny v jeho implementaci. Etapa 5 jako celek zůstává rozpracovaná.

## Regrese po integraci main (228d00a)

Lokální lint 0 chyb, jedno dřívější varování v WeeklyCleanup. Vitest 392/392 (59 souborů), produkční build i izolovaný SQL test prošly. Prohlížečové kontroly prošly se simulovanou databází: boot 18/18, přihlášení 27/27, onboarding 15/15, shell 109/109, administrace 48/48, štítky 6 šířek, poznámky 3 scénáře, design 7 šířek, detail 4 scénáře (včetně 320 px a legacy navigace) a koš 3 šířky. Po sloučení nebyl proveden žádný produkční zápis ani deploy.
