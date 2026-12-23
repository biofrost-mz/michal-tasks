# Záloha a obnova databáze

## Záloha

```bash
npm run zaloha
```

Uloží databázi a plánovač do `~/Zentero-zalohy/<datum>` a hned vyzkouší obnovu do databáze v paměti. Z produkce jen čte. Potřebuje `brew install libpq` a přihlášené Supabase CLI. Složka obsahuje soukromá data včetně klíče plánovače, do repozitáře ani na sdílené úložiště nepatří.

Starší zálohu ověříš příkazem `npm run zaloha:over -- <složka>`.

**Záloha neobsahuje:** samotné soubory příloh (jen jejich seznam) a tajné klíče funkcí. Klíče měj ve správci hesel.

## Obnova do nového projektu Supabase

1. Založ prázdný projekt a v Database → Extensions zapni `pgcrypto`, `pg_cron` a `pg_net`.
2. Spusť `supabase/schema/zaklad.sql`, potom popořadě migrace novější než `20261221130000`. Tím vznikne prázdná databáze.
3. Nahraj data: nejdřív účty (`auth.users`, `auth.identities`), pak schéma `public`:
   ```bash
   pg_restore --data-only --no-owner --disable-triggers -n auth -t users -t identities -d "$NOVA_DB" databaze.dump
   pg_restore --data-only --no-owner --disable-triggers -n public -d "$NOVA_DB" databaze.dump
   ```
4. Nastav tajné klíče funkcí (seznam je v README) a nasaď funkce.
5. Spusť plánovač `supabase/planovac.sql` s novým `CRON_SECRET` a adresou nového projektu.
6. Ve Vercelu změň `VITE_SUPABASE_URL` a `VITE_SUPABASE_ANON_KEY`. V `vercel.json` ověř povolené adresy.
7. Přihlas se a porovnej počty úkolů, poznámek a projektů se zálohou.

**Stav ověření (23. 12. 2026):** obnova celé zálohy do databáze v paměti prošla. Kroky 1–7 na skutečném novém projektu zatím nikdo nevyzkoušel, `--disable-triggers` může u spravovaného projektu narazit na oprávnění.

## Popis databáze

`supabase/schema/zaklad.sql` je skutečná struktura produkce bez dat. `npm run test:databaze` z něj a z novějších migrací postaví databázi v paměti a ověří pravidla přístupu. Běží i v CI. Nová tabulka nebo pravidlo patří do nové migrace, základ se nepřepisuje.
