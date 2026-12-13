<!-- project-hub:generated -->
# Zentero / Michal Tasks

Osobní správa úkolů a pracovních prostorů.

**Fáze:** Vývoj · **Další práce:** Prověřit

**Podklad pro zařazení:** Sjednocený verzovaný zdroj se sedmi vyřešenými konflikty, zachovanými vlastními změnami a opraveným přepínáním členství. 125 testů, ESLint a build prošly; produkční toky a RLS ještě neověřené.

**Obsah revidován:** 2026-10-15 · **Záznam změněn:** 2026-10-15

## Kde pokračovat

- [Ověřený pracovní zdroj](</Users/michalzich/Documents/Projekty/Zentero>)
- [Starší pracovní kopie](</Users/michalzich/Desktop/Hero projekty/michal-tasks>)
- [Původní Desktop kopie](</Users/michalzich/Desktop/michal-tasks/mt-repo>)
- [Archiv](</Users/michalzich/Desktop/Hero projekty/Zentero - archiv/INDEX-ARCHIVU.md>)
- [GitHub](https://github.com/biofrost-mz/michal-tasks)
- [Přiřazené podklady k ověření](</Users/michalzich/Desktop/Hero projekty/michal-tasks/Podklady - k overeni/README-PODKLADY.md>)
- [Podklady ze sběrů Plochy](</Users/michalzich/Desktop/Hero projekty/Projektovy prehled/podklady/zentero-sbery-2026.md>)
- [Vývojový zdroj po sjednocení](</Users/michalzich/Documents/Projekty/Zentero>)
- [Výsledek dopracování a testů](</Users/michalzich/Desktop/Hero projekty/Projektovy prehled/podklady/zentero-sjednoceni-2026.md>)
- [Dokumentace a další postup](</Users/michalzich/Documents/Projekty/Zentero/DOKUMENTACE.md>)

Původní Hero/michal-tasks a Desktop/michal-tasks/mt-repo zůstávají pro porovnání historie. Další marketingové prototypy přímo v Desktop/michal-tasks a dříve přiřazené podklady v archivu. Navazující vývoj v Documents/Projekty/Zentero.

## Dosavadní revize

Etapa 12: sjednoceno nad 02e4ab6, dvě vlastní úpravy novější kopie a sedmnáct marketingových podkladů zachované. Nová chyba přepínání workspace reprodukovaná a opravená; 13 nových integračních scénářů. Místní commit 2fce53b a ověřený Git bundle.

Zapsáno 2026-10-15; starší Git/CI kontroly nejsou dnešní kontrolou funkčnosti. [Podklady revize](</Users/michalzich/Documents/Inventura pocitace/2026-10-14/revize/etapa-12/PROJEKTY-DOPRACOVANI.md>)

## Co je doloženo a co bylo uděláno

Datum níže je datum záznamu. Popis v původní dokumentaci není nově provedený test.

- 2026-10-15 · Revize a úklid: Porovnáno 115 zdrojových souborů a zachovány změny obou kopií.
- 2026-10-15 · Revize a úklid: Připraveny patche a izolované třícestné návrhy; konflikty nejsou vyřešené.
- 2026-10-15 · Revize a úklid: Marketingový web a přihlašovací obrazovka produkční aplikace se načetly.
- 2026-10-15 · Správa dokumentace: Vytvořena stavová dokumentace a propojení se společným katalogem a dashboardem; zapsány doložené podklady, nejasnosti a konkrétní další úkoly.
- 2026-10-15 · Revize a úklid: Přiřazeno 2 podkladů z Plochy/Stažených do složky Podklady - k overeni. Všechny soubory zachované; nic smazáno.
- 2026-10-15 · Revize a úklid: Obsahově přiřazeno 4 dalších podkladů ze sběrů/Stažených: 4 archivovaných a 0 uspořádaných. Původní soubory zachované, pracovní implementace neměněná.
- 2026-10-15 · Zapsaný postup: Sedm konfliktů vyřešeno v nové verzované pracovní kopii, zachované AuthGate/Icon a marketing. Opravena reprodukovaná chyba členství při přepínání workspace. 125 testů, lint a build prošly; lokální commit i Git bundle, bez nasazení.
- 2026-10-15 · Správa dokumentace: Sestavený obsahový rozcestník dokumentace, rozlišené aktuální návody, návrhy a historie; odkazy propojené s dashboardem. Hlavní odkazy nyní vedou do sjednocené pracovní kopie. Starší konfliktový report či samostatný kandidát opravy je označený jako historie.
- 2026-10-15 · Správa dokumentace: Vytvořena hluboká a detailní technická dokumentace TECH-DOCS.md optimalizovaná pro AI agenty (architektura, Mermaid diagramy, přesný stack, mapa kódu, runbook, proměnné a pravidla úprav).

## Další krok

Ověřit přihlášení a hlavní datové toky sjednocené kopie, potom rozhodnout o PR #5 a nasazení.

## Navazující úkoly

- [x] Vyřešit AppContext (3), QuickTodos (2) a WorkspaceSettings (2) v odděleném integračním stromu. (`zentero-1`)
- [x] Zachovat novější AuthGate/Icon a vlastní marketingové podklady. (`zentero-2`)
- [ ] Ověřit přihlášení a hlavní datové toky sjednocené kopie, potom rozhodnout o PR #5 a nasazení. (`zentero-3`)
- [ ] Teprve po sjednocení posoudit import tohoto projektového katalogu do Zentero. (`zentero-4`)

## Nejasnosti a závislosti

- Přihlášení, skutečné ukládání a serverová oprávnění v cílovém prostředí dosud neověřené.
- PR #5 obsahuje i změny AuthGate; je otevřené a vyžaduje posouzení celého rozsahu před nasazením.

## Technická a předávací dokumentace

- [Technická a agentní dokumentace (TECH-DOCS.md)](</Users/michalzich/Documents/Projekty/Zentero/TECH-DOCS.md>)
- [Pokyny pro AI agenty (AGENTS.md)](</Users/michalzich/Desktop/Hero projekty/michal-tasks/AGENTS.md>)
- [Rozcestník dokumentace a další postup](</Users/michalzich/Documents/Projekty/Zentero/DOKUMENTACE.md>)
- [Sjednocení a další ověření](</Users/michalzich/Documents/Projekty/Zentero/REVIZE-A-POKRACOVANI.md>)
- [Spuštění sjednoceného zdroje](</Users/michalzich/Documents/Projekty/Zentero/README.md>)
- [Historické porovnání konfliktů — vyřešené v etapě 12](</Users/michalzich/Documents/Inventura pocitace/2026-10-14/revize/etapa-5/ZENTERO-SJEDNOCENI.md>)
- [Podklady ze sběrů Plochy](</Users/michalzich/Desktop/Hero projekty/Projektovy prehled/podklady/zentero-sbery-2026.md>)
- [Dopracování projektů — etapa 12](</Users/michalzich/Documents/Inventura pocitace/2026-10-14/revize/etapa-12/PROJEKTY-DOPRACOVANI.md>)

## Místní dostupnost

Kontrola metadat: 2026-10-15T19:39:06+02:00. Pracovní složka: nalezená.

- `/Users/michalzich/Documents/Projekty/Zentero`: reference nejsou místně dostupné.
- `/Users/michalzich/Desktop/Hero projekty/michal-tasks`: `main` · `1ad45f0b6900`

Tato kontrola nečte obsah pracovních souborů, neměří dokončenost a nepotvrzuje čistý Git.

## Jak udržovat dokumentaci

ID projektu: `zentero`. Tento soubor se generuje ze společného katalogu; ruční změny v něm by příští aktualizace přepsala.

[Ovládání přehledu a zápis postupu](</Users/michalzich/Desktop/Hero projekty/Projektovy prehled/README.md>) · [Dashboard](</Users/michalzich/Desktop/Hero projekty/dashboard.html>) · [Centrální dokument projektu](</Users/michalzich/Desktop/Hero projekty/Projektovy prehled/projekty/zentero.md>)
