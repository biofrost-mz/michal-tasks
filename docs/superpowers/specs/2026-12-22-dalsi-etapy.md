# Další etapy Zentera (22. 12. 2026)

Pořadí je podle přínosu pro každodenní používání na telefonu. Každá verze jde samostatně vrátit.

## 2.19.0 · Bez signálu a s libovolným počtem úkolů (bez změny databáze)

1. **Změny bez internetu:** přidání, úprava, dokončení a smazání úkolu i položky Rychlého seznamu se uloží v zařízení a po připojení odešlou ve správném pořadí. Lišta ukáže, kolik jich čeká.
2. **Načítání po stránkách:** žádný strop 1 000 řádků a žádná adresa se všemi ID úkolů. Výpadek jedné části nesmí ukázat prázdný seznam.
3. **Klepnutí na upozornění** otevře úkol i v už spuštěné aplikaci.
4. **Opakované úkoly:** po opožděném dokončení vznikne další v budoucnu, ne zase po termínu.
5. **Týdenní revize** zahrne i úkoly po termínu a bez termínu.
6. **Dlouhé seznamy** vykreslují jen viditelnou část.
7. **Kontroly v CI:** hlavní cesty v prohlížeči u každého PR.

## 2.20.0 · Úklid (bez změny databáze)

Smazat staré obrazovky za přepínači, po jedné, s kontrolou dané obrazovky. Menší balík a jedno místo pro každou úpravu.

## 2.21.0 · AI modely, písma a ochrana stránky (bez změny databáze)

Aktuální modely AI s časovým limitem, písma bez cizích serverů, vynucená pravidla ochrany stránky a aktualizované vývojové balíčky. Frontend a pět AI funkcí jde nasadit nezávisle na sobě.

## 3.0.0 · Stejné nastavení všude a spolehlivé připomínky (migrace a nasazení funkcí)

**Cíl:** vzhled, pohledy, šablony a zkratky jsou na telefonu i počítači stejné, připomínka se po výpadku plánovače neztratí a denní souhrn chodí ve zvolenou hodinu.

- **Zvolený postup:** nastavení dál žije v zařízení (rychlý start, práce bez signálu) a na pozadí se slučuje s tabulkou `user_preferences`. Zamítnuté varianty: číst nastavení jen z databáze (pomalejší start, nefunguje bez signálu) a „poslední vyhrává“ pro celé nastavení (zařízení by si mazala šablony).
- **Slučování:** po položkách proti poslednímu společnému stavu. Změny různých položek přežijí obě. U téže položky platí změna z tohoto zařízení. Seznamy s `id` se slučují po položkách. Při prvním setkání platí databáze a místní položky navíc se přidají.
- **Neodesílá se:** rozvržení obrazovek (tabulka z počítače se na telefon nevejde), historie verzí poznámek, naposledy otevřené, běžící časovač a rozpracovaná relace.
- **Bez migrace** se synchronizace sama vypne, aplikace funguje jako dosud.
- **Připomínky:** e-mail i push doženou zmeškané až 12 hodin zpět.
- **Měsíční opakování z 31.** si původní den pamatuje (nepovinný sloupec `tasks.recurrence_day`).
- **Souhrn:** funkce volaná s `?hourly=1` pošle souhrn v hodinu zvolenou uživatelem, nejvýš jednou denně. Bez parametru se chová jako dosud.

**Pořadí nasazení (každý krok vyžaduje souhlas):** 1. záloha databáze, 2. migrace `20261223120000_user_preferences.sql` a `20261223130000_task_recurrence_day.sql`, 3. funkce `task-reminders`, `daily-reminders` a `push-notify`, 4. plánovač souhrnu (e-mail i push) na každou celou hodinu s `hourly=1`, 5. frontend. Návrat: předchozí nasazení frontendu a funkcí, tabulka může zůstat.

## 3.1.0 · Obnova databáze, přílohy a přesnější připomínky

Popis databáze v repozitáři, záloha jedním příkazem s vyzkoušenou obnovou, oprava otevírání příloh a kontrola připomínek každých 5 minut.

## Později

- Ověření na skutečném iPhonu: klávesnice, gesta, push.
