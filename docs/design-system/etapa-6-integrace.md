# Etapa 6 · Integrace

Integrační větev `claude/etapa6-integrace` spojuje práci Codexe (`codex/zentero-audit-6`: Plán, Týdenní revize, Přehled a vizuální audity 2–5) s `main`. Codex na projektu dál nepracuje, údržbu etapy 6 převzal Claude.

## Sloučení

- Konflikty byly jen ve třech souborech. `package.json` a `ROADMAP.md` drží obě strany.
- `WeeklyCleanup.jsx`: pod vypnutým pilotem revize běží úklid v novém stylu z etapy 9 (`src/cleanup/`). Se zapnutým `VITE_REVIEW_PILOT` se otevře týdenní revize z etapy 6.
- Kontroly `test:cleanup` a `test:onboarding` počítaly s původním Přehledem a úklidem. Úklid se ověřuje s `?review=0`. Test uvítání prázdného prostoru ověřuje původní (`?dashboard=0`) i nový Přehled.

## Ověření (19. 12.)

- `npm run lint` 0, `npm test` 433 testů, `npm run build` OK.
- Všech 32 prohlížečových kontrol prošlo: `plan`, `review`, `dashboard`, `visual-24`, `visual-5` bez nálezů, `etapa5` 15, `task-assist` 11, `shell`, `onboarding` 15, `cleanup` 6 a všechny ostatní.
- `supabase/tests/work_plan_integration.sql` v izolovaném PGlite: `work plan RLS OK`. Ověřuje vlastní plán, zastaralou revizi, pozorovatele, cizí účet a odebraného člena.

## Před zapnutím v produkci

1. Migrace `20261219180000_personal_work_plans.sql` v produkci **není**. Poslední aplikovaná je `20261219170000`. Je potřeba ji aplikovat dřív, než se zapne Plán, Přehled nebo revize. Jinak se osobní rozvrh nenačte (revize a Přehled ukážou náhradní výpočet nebo chybu s opakováním).
2. Piloty jsou v produkčním buildu vypnuté: `VITE_PLAN_PILOT`, `VITE_REVIEW_PILOT`, `VITE_DASHBOARD_PILOT`. Zapínají se v `vite.config.js` stejně jako ostatní (`on()`), nouzové vypnutí je `=false` ve Vercelu.
3. Ručně na iPhonu: přetahování v Plánu, spodní panely Přehledu a revize s klávesnicí.
4. ✅ 19. 12.: revize volá AI přes `aiService` (`reviewAdvice.js`).

## Produkce (19. 12.)

- Migrace `20261219180000_personal_work_plans` je aplikovaná, se souhlasem Michala. Předem ověřeno: funkce `user_workspace_ids()` a `user_editor_workspace_ids()` existují a pozorovatel do editorských nepatří. Po migraci: RLS zapnuté, tři politiky, anon bez přístupu, mazání ani změna vlastníka nejde.
- Piloty Plán, Týdenní revize a Přehled jsou v `vite.config.js` zapnuté (`on()`). Spolu s nimi i Úkoly, Projekty, Rychlý seznam a Poznámky.
- Všechny migrace z repozitáře jsou v produkci. Před vydáním prošel lint, 436 testů, build a 32 prohlížečových kontrol.
