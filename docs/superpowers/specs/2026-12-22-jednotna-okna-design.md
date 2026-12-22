# Jednotná okna (2.14.0)

**Proč:** Okna v aplikaci stavěla čtyři různá řešení s vlastními rozměry a tvary. Na telefonu
kvůli tomu nebyla všechna ve středu, otevírala se přes sebe a nereagovala na volbu materiálu.

## Rozhodnutí
- **Jedno okno.** `Dialog` v `src/design/Controls.jsx` je jediný základ. `DetailSheet` a
  `BottomSheet` jsou jen jeho obaly. Vzhled je celý v `src/design/windows.css`.
- **Tvar.** Telefon: 8 px od krajů, zaoblení 26 px, u spodního okraje. Počítač: uprostřed.
  Hlavička s piktogramem, posuvné tělo, patička (vlevo vedlejší, vpravo hlavní tlačítko).
- **Nad celou aplikací.** Okno se vykresluje přímo do `body`, ne do posuvné stránky.
- **Bez vrstvení.** `Dialog` uvnitř `Dialogu` se ukáže jako další stránka téhož okna se šipkou
  zpět. Na telefonu se stejně otevře i `Select`. Výjimkou je jen potvrzení nevratné akce.
- **Materiál.** Liquid Glass, Matný a Plný podle volby ve Vzhledu. Omezená průhlednost
  (v aplikaci i v systému) má přednost a okno je plné.
- **Tvary a písmo.** Zaoblení 8 / 12 / 16 / 26 / kapsle, písmo 11 / 13 / 14 / 16 / 18 / 22 / 28.
  V oknech nic menšího než 11 px, vstupy na telefonu mají 16 px.

## Šest typů
| Typ | Chování | Stavební prvek |
|---|---|---|
| Výběr | jedna volba platí hned, více voleb potvrdí Hotovo | `ChoiceList` |
| Filtr a řazení | dlaždice, Vymazat / Zobrazit · počet | `ChoiceTiles`, `PickerRow` |
| Formulář | Zrušit / Uložit | `Dialog` + `Field` |
| Akce | seznam akcí, mazání zvlášť dole | `ActionList` |
| Potvrzení | Zrušit / akce | `useConfirm` |
| Obsah | vyšší okno s vlastním obsahem | `Dialog` |

Každá možnost, která má v aplikaci piktogram nebo barvu, je ukazuje i ve výběru.

## Nový úkol
Jedno okno pro celou aplikaci. Název s tlačítkem AI, pod ním mřížka dvou stejných sloupců: Projekt, Termín,
Priorita, Štítky. Zbytek je pod řádkem „Další možnosti“, který po sbalení ukazuje nastavené hodnoty (stav, odhad, opakování, připomínka, řešitel, popis, podúkoly, text pro AI, šablona).
AI doplní jen prázdná pole, návrh je čárkovaný a jde vrátit. Více úkolů nebo duplicita
otevře kontrolu návrhů jako dosud. Nic se neuloží bez potvrzení.

## Zvažované možnosti
1. Přebarvit čtyři současná řešení: rychlejší, ale znovu by se rozešla.
2. **Jeden základ a tenké obaly (vybráno):** změna typu se projeví všude.
3. Nová knihovna oken: zbytečná závislost, Radix už v projektu je.

## Mimo rozsah
Plán dne, Projekty, Nastavení a stránky Přehledu dostanou nový tvar okna, jejich obsah a
sjednocení písma na stránkách přijde ve 2.15.0. Databáze a Edge funkce se nemění.
