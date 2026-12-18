# Etapa 8 – Administrace · průběžný záznam (Claude, 18. 12. 2026)

Větev `claude/zentero-izolace`. Cíl podle `etapy.json`: připojit skutečná data, odlišit globální účty od členů prostoru a zkontrolovat rozsah exportů. Výstup: oprávnění platí i při přímém otevření, grafy odpovídají detailu a export neobsahuje obsah AI zadání. Předloha: `scratch/zentero-admin/`.

## P0-16 · Veřejně spustitelné funkce SECURITY DEFINER (nasazeno 18. 12. 2026, 20:53)

**Nález.** Supabase uděluje `EXECUTE` u nových funkcí přímo rolím `anon` a `authenticated`. Migrace `20261213150000` a `20261213160000` odebíraly přístup jen přes `REVOKE … FROM PUBLIC`, což tato přímá oprávnění nezruší. Ověřeno živě před opravou:

| Funkce | Co šlo bez přihlášení |
|---|---|
| `get_admin_task_counts()` | ID všech uživatelů s počty úkolů (anonymní volání vrátilo 2 řádky) |
| `check_and_increment_rate_limit(uuid, text, int)` | vyčerpat limit AI libovolného účtu, zaplnit `ai_rate_limits` |
| `check_ai_rate_limit(…)` | totéž (starší, nepoužívaná) |
| `cleanup_stale_backend_records()` | spustit noční úklid |
| `can_write`, `is_workspace_member`, `workspace_role`, `is_system_admin(uuid)` | zjišťovat členství a role cizích účtů |

**Oprava.** Migrace `20261219160000_revoke_public_rpc_execute.sql` s rollbackem `supabase/rollbacks/20261219160000_revoke_public_rpc_execute.rollback.sql` mění jen oprávnění, data ne:
- První čtyři funkce smí spouštět jen `service_role`. Volají je Edge funkce `admin-users`, `_shared/ai.ts` a `daily-reminders`, všechny přes service klíč.
- Pomocné funkce RLS a `create_inbox_webhook_token` smí spouštět jen přihlášený uživatel. Nepřihlášený teď na tabulkách dostane `42501` místo prázdného výsledku; aplikace před přihlášením data nečte.

**Ověření.**
- Suchý běh s rolemi (vrácen zpět): anon 4× zamítnuto a členství zamítnuto, tabulky `42501`. Přihlášený účet C má RLS funkční a admin funkce zamítnuté. `service_role` počty i limit AI funkční.
- Po nasazení: anon volání vrací `401`, `service_role` `200`.
- Živé kontroly po nasazení: `check.mjs` 36/36, `check-team.mjs` 36/36 (včetně tokenů `znt_*`), `check-search.mjs` 10/10, `check-shell-live.mjs` 28/28.

**Zbývá (vědomě).**
- Přihlášený uživatel může dál volat `can_write` / `is_workspace_member` / `workspace_role` s cizím `uid`. Používají je pravidla RLS, takže oprávnění zůstat musí. Zjistit tak jde jen členství pro známá UUID, která už neunikají. Úplné řešení by byl přepis funkcí na `auth.uid()`.
- Výchozí oprávnění pro nové funkce zůstávají. Každá nová funkce SECURITY DEFINER musí mít explicitní `REVOKE … FROM PUBLIC, anon, authenticated`.

## Statistiky (hotovo 18. 12. 2026)

**Soubory.** `src/pages/admin/adminStats.js` obsahuje čisté výpočty a 11 testů. `AdminStats.jsx` a `adminStats.css` jsou rozložení podle předlohy pod `DesignRoot`, takže používají tokeny `--zt-*` a motiv uživatele. `AdminPage.jsx` mění jen obsah karty *Přehled & Statistiky*; ostatní karty a Codexova úprava Koše zůstávají beze změny.

**Co ukazuje:**
- **Karty.** Úkoly bez smazaných, projekty (aktivní a archiv), poznámky s velikostí textu a přílohy. Přílohy se nově berou z tabulky `attachments` (dřív z `notes.attachments`, kde nebyly, takže ukazovaly 0). Při filtru projektu se místo projektů ukazují řešitelé.
- **Vývoj úkolů za 7, 14 nebo 30 dní.** Počítá se podle kalendářních dnů (místní čas), dokončení podle `completed_at`. Rozdíl je proti stejně dlouhému předchozímu období. Klik na den otevře přesně ty úkoly, ze kterých je sloupec.
- **Stav úkolů.** Prstenec a čtyři stavy dávají dohromady počet úkolů. Přidané jsou zkratky *Po termínu* a *Vysoká priorita*.
- **K řešení.** Sjednocení skupin po termínu, dnes a zítra a Čekám; úkol se počítá jednou.
- **Porovnání.** Jen aktivní projekty podle zpoždění, čekání nebo dokončení v období. Výběr projektu zúží celé statistiky.
- **Aktivní projekty nebo řešitelé, Rychlý seznam a největší přílohy.** Rychlý seznam vždy za celý prostor.
- **Seznamy.** Každý seznam má hledání bez diakritiky, CSV (BOM, středník, ochrana proti vzorcům) a detail úkolu s tlačítkem *Otevřít úkol*.

**Oprava oprávnění.** `isSystemAdmin` startoval jako `false` a ověření přes RPC doběhlo později, takže `App.jsx` správce při přímém otevření `#admin` nebo po obnovení stránky přesměroval na přehled. `AppContext` teď vystavuje `systemAdminKnown`. Přesměrování a zámek čekají na výsledek a mezitím se ukazuje „Ověřuji oprávnění…“.

**Ověření.** `npm run test:admin` (`scripts/check-admin-stats.mjs`, falešná Supabase) prošel **45/45**:
- neadmin na `#admin` a `#admin-users` nic nevidí;
- správce na přímém odkazu vidí statistiky;
- karty sedí na připravená data;
- součet sloupců grafu = legenda = detail dne;
- součet stavů = počet úkolů;
- *K řešení* počítá úkol jednou;
- porovnání vybere projekt a filtr mění karty;
- CSV a otevření úkolu fungují;
- na 1440/1240/900/768/390 (tmavý)/320 px nic nepřetéká a konzole je bez chyb.

Snímky jsou v `scratch/etapa8-admin/`. Dále prošlo: lint (0 chyb), 347 testů, build a `test:shell` 109/109.

**Známé.** Přepočet probíhá na klientu z načtených dat aktivního prostoru, což pro jednoho uživatele stačí. Starší karta Diagnostika při otevření Administrace měří latenci DB a ukazuje toast; řeší se v technické části.

## Správa uživatelů (nasazeno 18. 12. 2026)

**Nálezy:**
- **Mazání účtu ničilo data.** `tasks.owner`, `projects.owner`, `tags.owner`, `task_tags.owner` a `attachments.owner` mají `ON DELETE CASCADE` na `auth.users`. Smazání účtu by tedy smazalo všechny úkoly a projekty, které účet vytvořil, i ve sdílených prostorech. Hláška přitom tvrdila „aplikační data se nemažou“. U účtu s poznámkami, Rychlým seznamem nebo přiřazenými úkoly zase mazání skončilo chybou cizího klíče (`NO ACTION`). Prostor, jehož jediný vlastník by byl smazán, by zůstal bez vlastníka.
- **Seznam účtů nejspíš vůbec nefungoval.** `supabase.functions.invoke` posílá bez těla `POST`, funkce takový požadavek nečekala a `JSON.parse("")` vracel 400. Plyne to z kódu, na produkci jako správce neověřeno.
- **„Přidat do workspace“ nikdy nenabídl žádný prostor**, protože funkce prostory nevracela.
- **Ochrana vlastníka chyběla.** `add_to_workspace` přes `upsert` mohl vlastníka prostoru přepsat na člena a role `owner` šla přidělit.
- **Ikony.** Ikony `ban`, `user-plus`, `trash-2` a `arrow-left` v `Icon.jsx` neexistují, takže se nezobrazovaly.

**Oprava:**
- **`supabase/functions/admin-users/policy.ts`** obsahuje čistá pravidla s testy `policy.test.ts` ve Vitestu.
  - Smazat jde jen účet, který není systémový správce, nevlastní úkoly, projekty, poznámky, Rychlý seznam ani přílohy, není řešitelem úkolů a není jediným vlastníkem prostoru. Jinak server vrátí 409 s důvody česky.
  - Zakázat systémového správce nejde.
  - Přidělit jde jen role `admin`, `member` a `viewer`. Vlastníka nejde změnit ani odebrat.
- **`index.ts`:**
  - Seznam je `{action:"list"}` nebo požadavek bez těla a vrací prostory, členství s rolemi, příznak správce a `me`.
  - Nová akce `remove_from_workspace`.
  - Kontrola metody (405) a obecná chyba bez detailů.
- **`src/services/adminUsersService.js`** volá funkci a čte důvody z odpovědi 409. Má 5 testů.
- **`AdminUsersPage.jsx`:**
  - U účtu ukazuje rozbalitelné prostory s rolemi; roli jde změnit a účet z prostoru odebrat.
  - Přidat do prostoru jde jen do prostorů, kde účet ještě není.
  - Zakázání a smazání jsou skryté u vlastního účtu a u správců.
  - Mazání ukáže důvody odmítnutí přímo v dialogu.
  - Hledá bez diakritiky i podle názvu prostoru.
  - Používá ikony z `lucide-react` a nativní `<dialog>`.
- **Karta Administrace → *Uživatelé*** (dřív *Členové týmu*) odděluje účty celé aplikace od členů aktivního prostoru.

**Ověření:**
- `npm run test:admin-users` prošel **30/30** na 1440/900/390 (tmavý)/320 px. Falešná `admin-users` uplatňuje stejný `policy.ts` jako server. Kontrola pokrývá:
  - neadmin na `#admin-users` nic nenačte;
  - prostory a role účtu, ochranu vlastníka;
  - odmítnuté smazání s důvody;
  - ochranu správce a vlastního účtu;
  - přidání a odebrání z prostoru, zakázání a smazání prázdného účtu;
  - hledání a konzoli bez chyb.
- Dále 356 testů, lint, build, `test:admin` 45/45 (i opravené vystředění dialogu) a `test:shell` 109/109.

**Nasazení.** Edge funkce `admin-users` je nasazená na produkci se schválením 18. 12. 2026. JWT se dál ověřuje.

**Živá kontrola** `scripts/rls-live/check-admin-users-live.mjs` prošla **26/26**. Testovací účet A je během ní dočasně systémovým správcem a v `finally` se mu to vždy odebere. Pracuje jen s dočasnými účty D a E a dočasným prostorem. Ověřuje:
- bez přihlášení 401 a neadmin 403;
- seznam přes POST bez těla i přes `action:list`, s členstvím, rolemi a příznakem správce;
- odmítnuté smazání účtu s úkolem a jediným vlastnictvím (409 s důvody, úkol zůstal);
- ochranu vlastního účtu a vlastníka prostoru, zákaz role `owner`;
- přidání, změnu role a odebrání z prostoru;
- zakázání, povolení a smazání prázdného účtu;
- odpověď 405 na jinou metodu.

Po běhu je správcem jen Michalův účet a nezůstal žádný dočasný účet, prostor ani úkol.

**Zvážit později:** změnit `ON DELETE CASCADE` u `owner` na `SET NULL` nebo převod vlastnictví. To je změna schématu se schválením. Pro jednoho uživatele stačí pravidla výše.

## Technická administrace (nasazeno 18. 12. 2026)

**Nálezy:**
- **Tokeny v logu.** Chybové logy ukládaly celou adresu (`location.href`). Chyba během přihlášení z e-mailového odkazu (`#access_token=…`) nebo při přijímání pozvánky (`?invite=…`) by token uložila do `app_error_logs`, do lokálních logů i do exportu. Produkční tabulka je teď prázdná, nic neuniklo.
- **Export diagnostiky.** Posílal surové lokální logy a počítal přílohy z `notes.attachments` (vždy 0). Obsah AI zadání v něm nebyl, ale chránila ho jen náhoda složení dat, žádné pravidlo.
- **Hláška při otevření.** Při každém otevření Administrace vyskočila hláška „Databázové spojení OK“ (v StrictMode dvakrát).

**Oprava:**
- **`src/utils/redact.js`** (`redactSecrets`, `safeUrl`): z adresy zůstane jen původ, cesta a název stránky (`#tasks`). Ze zpráv, stacku a metadat zmizí tokeny v parametrech, `Bearer …`, JWT a `znt_*`.
  - Používá ho `errorLogsService` při ukládání lokálně i při odesílání.
  - Na serveru dělá totéž `supabase/functions/client-error-log/redact.ts`. Test `redact.test.ts` hlídá, že server i klient skrývají stejně.
- **`src/pages/admin/diagnostics.js`** sestavuje export z výčtu povolených polí:
  - verze, prostor a technický stav;
  - počty (úkoly, projekty, poznámky a jejich bajty, přílohy z tabulky `attachments`, Rychlý seznam, Koš);
  - AI jen jako počty volání podle funkce a výsledku a průměrnou dobu;
  - nejvýš 50 chybových záznamů bez tokenů.
  
  Žádné názvy, texty ani AI zadání a odpovědi. Export produkčních logů jde přes `sanitizeRemoteLogs`.
- **Měření latence při otevření je tiché**, hlášku ukáže jen tlačítko *Testovat*. Karta Diagnostika ukazuje skutečnou velikost textu poznámek (UTF-8) a přílohy z tabulky.

**Ověření:**
- Testy `redact.test.js`, `diagnostics.test.js` (export bez AI zadání, odpovědí, názvů a tokenů), `errorLogsService.test.js` (adresa a zprávy bez tokenů) a serverový `redact.test.ts`. Celkem 365 testů.
- `npm run test:admin` prošel **48/48**. Nově:
  - otevření bez hlášky;
  - skutečné stažení exportu s podstrčeným AI zadáním, odpovědí, tokenem a pozvánkou, kde nic z toho v souboru není;
  - přílohy 3 (6,2 MB) a ruční test latence.
- `test:admin-users` 30/30, `test:shell` 109/109, lint a build.

**Nasazení.** Edge funkce `client-error-log` je nasazená se schválením 18. 12. 2026.

**Živá kontrola** `scripts/rls-live/check-error-log-live.mjs` prošla **11/11**. Testovací účet C v ní poslal záznam s tokeny tak, jak by ho poslala stará verze aplikace:
- bez přihlášení odmítnuto;
- uložený řádek neobsahuje token pozvánky, `token_hash`, `Bearer`, `znt_*` ani JWT;
- adresa je bez dotazu a hashe a zpráva zůstala čitelná (`token_hash=[skryto]`);
- testovací záznam se pak smazal.

## Plán zbytku etapy

1. ~~Statistiky~~ hotovo (viz výše).
2. ~~Správa uživatelů~~ hotovo a nasazeno (viz výše).
3. ~~Technická administrace~~ hotovo a nasazeno (viz výše).
