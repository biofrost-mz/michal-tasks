# Pokyny pro AI agenty (AGENTS.md)

Tento soubor definuje pravidla chování, autoritativní zdroje a verifikační postupy pro AI asistenty a kódovací agenty (Claude Code, Cursor, Antigravity, GitHub Copilot) pracující na projektu **Zentero (Správce úkolů a projektů)**.

---

## 1. Autoritativní zdroje pravdy
1. **[TECH-DOCS.md](./TECH-DOCS.md)** — Kompletní technická specifikace, systémová architektura, Mermaid diagramy, datové modely, adresářová mapa a hloubková analýza kódu.
2. **[00 - STAV PROJEKTU.md](./00%20-%20STAV%20PROJEKTU.md)** — Aktuální ověřená fáze projektu, doložená fakta z revize a seznam nejbližších navazujících úkolů (spravováno centrálním katalogem).
3. **Projektový přehled** — Centrální katalog v `Hero projekty/Projektovy prehled/katalog.json`.

---

## 2. Technologický stack
- **Technologie:** JavaScript (JSX), React 19, Vite 7, Custom CSS tokeny, Supabase (PostgreSQL + RLS + Edge Functions v TypeScript/Deno), `@dnd-kit`

---

## 3. Vývojové a verifikační příkazy (Runbook)
Agenti MUSÍ po provedení jakékoli změny spustit příslušné verifikační příkazy a ověřit návratový kód 0:

| Oblast | Příkaz | Účel |
| --- | --- | --- |
| Dev | `npm run dev` | Spustí lokální vývojové prostředí |
| Build | `npm run build` | Sestaví produkční balíček |
| Test | `npm test` | Spustí testy stavového automatu |

---

## 4. Závazná bezpečnostní a architektonická pravidla (Guardrails)
- Persistence: Primární persistence je v Supabase PostgreSQL (s RLS po `workspace_id`); lokální cache a UI preference jsou v `localStorage` — zachovej kompatibilitu schématu.
- D&D logika: Pozice úkolů a sloupců musí zůstat deterministická.
- **Integrita dokumentace:** Vždy zachovávej stávající komentáře, docstringy a historické záznamy.
- **Atomické zápisy:** Nikdy nenechávej soubory v rozpracovaném či poškozeném stavu.
- **Žádné destruktivní mazání:** Před odstraněním nebo refaktoringem kódu se ujisti, že unikátní logika či data jsou bezpečně uchována.

---

## 5. Kontrolní checklist před prohlášením práce za hotovou (Definition of Done)
- [ ] Změna přesně řeší zadání bez vedlejších nežádoucích efektů.
- [ ] Všechny existující i nové testy prošly se 100% úspěšností.
- [ ] Byla provedena statická kontrola (typecheck / linter / syntax).
- [ ] Změna je zaznamenána v lokálním worklogu nebo připravena pro zápis do `00 - STAV PROJEKTU.md`.
