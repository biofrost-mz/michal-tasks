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

## 3.0.0 · Stejné nastavení všude (vyžaduje migraci a nasazení funkcí)

Osobní nastavení, pohledy a šablony v databázi, čas denního souhrnu podle volby, dohánění zmeškaných připomínek, popis databáze a vyzkoušená obnova.
