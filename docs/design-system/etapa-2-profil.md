# Etapa 2 · Můj profil

18. 12. 2026 · lokální pilot na větvi `codex/zentero-system-0`

## Kde začít

Po `npm run dev` otevři `/#user-profile` nebo v Nastavení přejdi na **Můj profil**. Obě cesty používají [stejnou stránku](../../src/pages/WorkspaceSettingsPage.jsx). Bez přihlášení lze vyzkoušet [tentýž editor](../../src/pages/ProfileSettings.jsx) na `/?profile-demo=1`. Ukázka sdílí vzhled s ukázkou z etapy 1. Má oddělené testovací jméno a vizitku. Nemění přihlášený účet ani neodesílá e-mail.

Přepínač **Profil / Úkol** ukazuje dvě použití vizitky. Po změně na úzkém displeji lze stisknout **Náhled** na liště s uložením. **Použít** v dialogu pracovní doby nebo viditelnosti upraví návrh. **Uložit** potvrdí změny. **Zrušit** vrátí uložený stav. **Výchozí profil** obnoví volby vizitky a ponechá jméno účtu. Odchod přes záložku nebo Zpět v Nastavení i obnovení stránky mají kontrolu rozepsaných změn.

## Co se kam uloží

| Údaj nebo akce | Chování |
| --- | --- |
| Zobrazované jméno | Zápis do `user_profiles.display_name` přes stávající AppContext. Změnu vidí členové prostorů. Při načtení účtu se jméno z registrace doplní jen pro prokazatelně prázdné pole SQL NULL. Podmínka je i v samotném zápisu. |
| E-mail, role, systémová administrace | Údaje z přihlášeného účtu a členství. Role se v profilu neupravuje. Vstup do administrace zůstává pod původní podmínkou. |
| Obnova hesla a odhlášení | Po potvrzení volají původní funkce aplikace. V testovací ukázce jsou simulované. |
| Ilustrace, pozice, pozadí, stav, vzkaz, pracovní dny a hodiny | [Předvolby](../../src/context/profilePreferences.js) v prohlížeči pod klíčem `zentero.profile.v1:<userId>:<workspaceId>`. Ve vizitce se neukládá kopie jména, role ani e-mailu. |
| Údaje v náhledu | Pouze místní zobrazení e-mailu, pracovní doby a dostupnosti. Nemění oprávnění týmu. Pracovní doba neposouvá termíny. Ukázkový úkol nepracuje s daty projektu. |

Při uložení má přednost změna jména v účtu. Pokud pak selže místní zápis, návrh zůstane otevřený. Při rozdílných verzích ve dvou kartách se neprovede přepis místních voleb. Pokud prohlížeč podporuje Web Locks, kontrola a zápis jsou pod jedním zámkem. Při nečitelných předvolbách zůstanou dostupné operace účtu.

Platnost se počítá od uložení. Půlnoc se řídí místním časem zařízení. Po expiraci se stav v editoru a náhledu vrátí na K dispozici a vzkaz zmizí. Původní záznam může v místním úložišti zůstat do dalšího zápisu. Sdílení vizitky a dostupnosti s týmem vyžaduje samostatný návrh dat a oprávnění.

## Zapnutí a ověření

- Vývojové vypnutí přes `/?profile=0#user-profile` při výchozím nastavení vrací záložku Účet. Sestavení bez `VITE_PROFILE_PILOT=true` neobsahuje nový editor. Oprava přepisování jména platí v obou verzích.
- `npm run lint` skončilo bez chyb. Dvě dřívější upozornění v TaskDrawer a WeeklyCleanup zůstala. `npm test` prošlo ve 34 souborech, celkem 231 testů.
- `npm run build` připravilo 29 souborů pro mezipaměť PWA (3,7 MiB). Společné sestavení s `VITE_PROFILE_PILOT=true VITE_APPEARANCE_PILOT=true npm run build -- --outDir scratch/etapa2/pilot` připravilo 44 souborů (4,1 MiB).
- [Prohlížečová kontrola](../../scripts/check-profile.mjs) běží přes `npm run test:profile`. Používá Chromium a simulovanou Supabase na šířkách 320, 390, 767, 768, 1024 a 1440 px. Ověřuje i odmítnutý zápis, opakování, potvrzení obnovy hesla, zrušení odhlášení, roli pozorovatele a návrat ke staré stránce. Snímky jsou v `scratch/etapa2`.
- Před vydáním zbývá testovací účet s opravdovou Supabase, doručení odkazu, ukončení relace a kontrola na fyzickém telefonu včetně Safari a samostatné PWA. Do produkce se nenasazovalo.
