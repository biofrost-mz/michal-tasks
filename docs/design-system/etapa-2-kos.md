# Etapa 2 · Koš

Pilot v administraci (záložka Koš) a samostatná vývojová ukázka na /?trash-demo=1. V běžném sestavení se aktivuje pomocí VITE_TRASH_PILOT=true. Navigační odkaz na Koš bude součástí etapy 3.

Používá existující smazané úkoly, projekty a poznámky. Obsahuje hledání, řazení, seskupení podle poslední změny, detail, hromadný výběr, související položky projektu, obnovu do To do / Aktivní / Koncept a přehled obnovených položek v relaci. Autor smazání není uložen v dnešním modelu a zobrazený čas je poslední změna.

Nové zápisy kontrolují workspace_id, id a původní status. Vrácení obnovy navíc očekává přesné updated_at potvrzené serverem. Trvalé odstranění používá existující kaskádové vazby databáze. U projektu se odpojí úkoly a poznámky, projektový chat a záznamy příloh se odstraní. Přímé smazání samostatných objektů ze Storage není součástí Koše. Hromadné akce jsou postupné a při selhání se zastaví s počtem dokončených operací.

Ověření pomocí scripts/check-trash.mjs na 1440, 390 a 320 px s náhradou Supabase. Ověřena hromadná obnova projektu a jeho souvisejících položek, návrat obnovy, vyhledávání a skutečný vstup do administrace s kontrolou scope zápisu. Živé mutace vyžadují izolované syntetické položky.

Živý integrační test scripts/rls-live/tag-trash.mjs ověřil spolu se štítky 50 kontrol, včetně zachování úkolu při trvalém odstranění projektu, ochrany proti zastaralému vrácení obnovy a odmítnutí zápisu mimo prostor. Dočasné testovací prostory byly odstraněny.
