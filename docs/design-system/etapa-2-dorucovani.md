# Etapa 2 · Nastavení → Upozornění

18. 12. 2026 · pilot doručování v Reactu

## Jak ho otevřít

Po `npm run dev` přejdi na `/#workspace-settings` a vyber **Upozornění**. Vývojová ukázka na `/?delivery-demo=1` používá stejnou stránku se vzorovými daty. Kliknutím na stav pod názvem zařízení můžeš přepínat simulované oprávnění. Ukázka nepřipojuje zařízení, neodesílá zprávy ani neukládá předvolby do účtu.

Původní záložku lze ve vývoji porovnat přes `/?delivery=0#workspace-settings`, pokud ji prostředí nevynucuje jinak. V produkčním sestavení je nové rozhraní vypnuté. K zapnutí slouží `VITE_DELIVERY_PILOT=true` při sestavení. Kontroly odběru a respektování uloženého soukromí v service workeru jsou společné oběma verzím.

## Rozsah předvoleb

| Volba | Uložení | Chování |
| --- | --- | --- |
| Připomínky a denní souhrn, zvlášť e-mail a push | `notification_preferences` podle uživatele | Čtyři přepínače platí pro celý účet. Změna jednoho ukládá pouze dané pole. Při chybě zůstane poslední potvrzená hodnota. |
| Čas souhrnu | `digest_hour` v témže záznamu | Preferovaná hodina 0–23. Aktuální odesílací funkce ji nečtou. Skutečný čas řídí server. |
| Odběr push | Prohlížeč a `push_subscriptions` | Kontrola ověří oprávnění, aktuální zařízení, uživatele a prostor. Kombinace uživatele a adresy odběru je unikátní. Přepnutí na jiný prostor vyžaduje potvrzení. |
| Skrýt obsah push | Cache Storage na daném zařízení a původu | Platí pro všechny účty v tomto prohlížeči. Service worker zobrazí „Zentero“ a „Nové upozornění“. Při chybě čtení také skryje obsah. Zachová cíl oznámení. Při smazání dat webu se předvolba ztratí. |
| Dny souhrnu a čas klidu | Dočasná simulace v náhledu | Pouze modelový výpočet v Europe/Prague včetně přechodu na letní čas. Čas klidu odkládá ukázku push, e-mail zůstává v původním čase. Zavřením simulace se náhled vrátí k běžnému rozvrhu. |

Obnova výchozích hodnot a její vrácení se týkají čtyř přepínačů účtu a preferované hodiny. Oprávnění zařízení i soukromí zůstanou beze změny. Všechny texty úkolů v náhledech jsou ilustrační.

## Kontroly

- `npm run lint`, `npm test` (254 testů ve 37 souborech), `npm run build` a sestavení se všemi čtyřmi piloty. Lint nadále hlásí dvě nadbytečné direktivy v TaskDrawer a WeeklyCleanup. Vite upozorňuje na velikost hlavního balíčku.
- `npm run test:delivery` používá samostatný server Vite a Chromium s testovací náhradou Supabase. Pokrývá chyby při načítání a zápisu, oddělené ukládání kanálů, obnovení stránky, výběr času, simulaci, reset a jeho vrácení, blokovaný push i původní zobrazení. Snímky jsou v `scratch/etapa2-alerts/`.
- Samostatná lokální kontrola načetla sestavený service worker v Chromiu. Při simulovaném příjmu push ověřila standardní i skrytý text přes náhradu `showNotification`. Systémové oznámení nevzniklo.

## Před vydáním

Skutečné přihlášení k push vyžaduje aktivní service worker a VAPID klíč. Vite dev server aplikace service worker sám neregistruje. Ověřit testovací účet, přepnutí prostoru, přijetí e-mailu a push na fyzickém zařízení a v iOS PWA. Pro skutečné plánování podle hodin, dnů a klidu bude potřeba upravit plánovač a serverové doručování včetně ochrany proti duplicitám. Tato změna nezasahuje do databázového schématu ani Edge funkcí.
