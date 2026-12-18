# Etapa 3 – Navigace a globální hledání · plán (Claude, 18. 12. 2026)

Větev `claude/zentero-izolace` (po sloučení `codex/zentero-system-0`, `6ff0b4f`).
Předloha: `scratch/zentero-navigace/` (preview, verze v3 + revize 17. 12.).
Výstup podle `etapy.json`: *Přepnutí prostoru odstraní výsledky předchozího. Funguje návrat, klávesnice i bezpečná oblast na iOS.*

## Rozhodnutí (Michal, 18. 12. 2026)

| Téma | Rozhodnutí |
|---|---|
| Upozornění | Z dnešních dat, bez nového backendu: připomínky a termíny, úkoly přiřazené mně, Rychlý seznam k roztřídění. Stav přečteno / odloženo / vyřízeno lokálně podle účtu a prostoru. Zmínky a komentáře až budou existovat. |
| Hledání | Aktivní prostor lokálně a okamžitě. „Všechny prostory“ serverově přes Supabase; izolaci hlídá RLS, výsledky se po změně účtu či prostoru zahodí. |
| Větve | Codexova větev sloučena před začátkem. |

## Části (každá samostatný commit s testy)

1. **Navigační model** – `src/navigation/`: jedna definice cílů (sekce, ikony, popisky, zkratky `g p`, počty) pro postranní panel, mobil i hledání. Historie a návrat do původního filtru přes hash (`#tasks?f=…`), zpět v prohlížeči i na iOS.
2. **Obal** – `AtlasSidebar`, `AtlasTopBar`, `WorkspaceSwitcher`, `MobileNav` podle předlohy; tokeny `src/design`. Zachovat 767/768 px, `100dvh`, bezpečnou oblast a PWA pravidla z `AGENTS.md`.
3. **Hledání** – `CommandPalette`: pole, rozsahy (Vše, Úkoly, Projekty, Poznámky, Další), prefixy `>` `@` `#`, nedávné a uložené dotazy (`zentero-navigation-v1:<uživatel>:<prostor>`), vymazání historie, ⌘K / Ctrl+K / `/`, šipky, Enter, Escape a návrat fokusu. Serverové hledání `searchService` s tokenem požadavku.
4. **Upozornění** – odvozený model `src/notifications/`, `NotificationBell` s náhledem, stránka `#notifications` (záložky, kategorie, hledání, výběr, vše přečteno, detail v panelu, odložení).
5. **Ověření** – Playwright 320/390/900/1240/1440, klávesnice, iOS bezpečná oblast, izolace výsledků (přepnutí prostoru, odhlášení, opožděná odpověď), `lint`/`test`/`build`, dokumentace `etapa-3-navigace.md`, ROADMAP.

## Izolace hledání (testy)

- Klíč úložiště i cache výsledků obsahuje `userId` a `workspaceId`; při změně se výsledky i rozpracovaný serverový dotaz zahodí.
- Serverová odpověď nese token; starší odpověď po novějším dotazu nebo po přepnutí prostoru se ignoruje.
- Server vrací jen řádky z `user_workspace_ids()` (RLS); klient navíc filtruje podle seznamu prostorů uživatele.
- Viewer vidí výsledky, ale bez akcí zápisu (Nový úkol apod.).

## Koordinace s Codexem

Měním `App.jsx` (obal a směrování), `src/layout/*`, `CommandPalette.jsx`, `NotificationBell.jsx`, nově `src/navigation/`, `src/search/`, `src/notifications/`. V `AppContext.jsx` jen nezbytné (stav navigace / historie), předem ohlásit.
