# Pokyny pro AI agenty (AGENTS.md)

Tento soubor je závazným technickým a provozním návodem pro všechny AI asistenty (Claude Code, Cursor, Antigravity, GitHub Copilot) pracující na projektu **Zentero**.

---

## 1. Důležitý kontext projektu a pracovní adresář

- **Aktivní čistý repozitář:** Pracuj výhradně v **`/Users/michalzich/Projects/michal-tasks`** (větev `main`, remote `https://github.com/biofrost-mz/michal-tasks.git`).
  - *Pozor:* Starší složka na Desktopu v iCloud Drive může obsahovat `dataless` soubory — nikdy do ní nezapisuj ani z ní nenasazuj.
- **Supabase projekt:** `kdzztkclpfgnjjqovkns` (`https://kdzztkclpfgnjjqovkns.supabase.co`).
- **Produkční frontend:** `https://tasks.zichmichal.cz` (nasazováno automaticky z `main` přes Vercel; `dist/` není v Gitu).
- **Režim používání:** Aplikace je primárně určená pro **jednoho hlavního uživatele (solo produktivita)** — při návrzích preferuj praktickou rychlost, nízké tření a čistou automatizaci před zbytečnou týmovou režií. Zachovej ale existující RLS a RBAC izolaci na úrovni databáze.

---

## 2. Technologický stack a architektura

- **Frontend:** JavaScript (JSX, bez TypeScriptu), React 19, Vite 7, Custom CSS tokeny (`src/styles/tokens.css`, `src/styles/atlas-shell.css`), `@dnd-kit`, `DOMPurify`.
- **Stav & mutace:** `src/context/AppContext.jsx` + vyčleněné mutation hooky v `src/context/mutations/` (`useNoteMutations.js`, `useProjectMutations.js`, `useTagMutations.js`) + doménové služby v `src/services/`.
- **Backend:** Supabase PostgreSQL (RLS podle `workspace_id`) + 11 Deno Edge funkcí v `supabase/functions/` se sdílenou vrstvou `_shared/ai.ts`, `_shared/validate.ts`, `_shared/email.ts`.
- **Autoritativní dokumenty:**
  - [`README.md`](./README.md) — aktuální přehled funkcí, architektury, Edge funkcí a nasazení.
  - [`ROADMAP.md`](./ROADMAP.md) — aktuální stav hotových a zbývajících úkolů.

---

## 3. Povinné verifikační příkazy (Definition of Done)

Po jakékoli změně v aplikačním kódu musíš spustit a ověřit návratový kód `0`:

```bash
npm run lint    # ESLint kontrola (src/)
npm test        # Vitest unit testy
npm run build   # Produkční build + PWA service worker (dist/sw.js)
```

Pokud měníš DB schéma nebo Edge funkce:
1. Změny DB ukládej výhradně jako nové inkrementální migrace v `supabase/migrations/<timestamp>_<popis>.sql` a aplikuj přes `supabase db push < /dev/null`.
2. Upravené Edge funkce vždy nasaď na `kdzztkclpfgnjjqovkns` (funkce `daily-reminders`, `task-reminders`, `push-notify` a `inbox-webhook` vždy s `--no-verify-jwt`).
3. Pokud změníš `supabase/functions/_shared/*`, znovu nasaď všechny Edge funkce, které daný helper importují.

---

## 4. Závazná bezpečnostní a technická pravidla (Guardrails)

1. **AI integrace:**
   - Nikdy nevolej Gemini nebo Anthropic přímo z konkrétní funkce přes vlastní `fetch` — vždy používej `callAi` a `checkDbRateLimit` ze `supabase/functions/_shared/ai.ts` (API klíč Gemini patří výhradně do hlavičky `x-goog-api-key`, nikoli do URL `?key=`).
   - Všechny AI vstupy ošetři přes `readJsonLimited`, `clampText` a `clampStringArray` z `_shared/validate.ts`.
   - Každá Edge funkce musí kontrolovat HTTP metodu (odmítnout ne-`POST` statusem `405` mimo `OPTIONS` a `GET` v `admin-users`) a používat `buildCorsHeaders(req)` + `jsonResponse(req, ...)` místo `"Access-Control-Allow-Origin": "*"`.
2. **Cron & Webhook autentizace:**
   - Cron endpointy ověřuj přes `isValidCronRequest(req)` (timing-safe SHA-256 porovnání `CRON_SECRET`).
   - `inbox-webhook` ověřuje osobní `znt_*` token proti SHA-256 hashi v `public.user_api_tokens` (ukládá výchozím směrem do `quick_todos`, při `target: "task"` do `tasks`).
3. **Databáze & Přílohy:**
   - D&D pozice úkolů ukládej atomicky přes RPC `reorder_tasks(items)` (`taskService.js` má fallback pro testy/starší DB).
   - Přílohy validuj přes `validateAttachmentFile` v `src/services/attachmentService.js` (max 10 MB, blokace `.html`/`.svg`/spustitelných typů); v `deleteAttachmentDB` vždy maž nejdřív záznam v DB a teprve potom soubor ze Storage.
   - Časové zóny pro denní reporty a notifikace počítej v `Europe/Prague`.
4. **Mobilní iOS PWA layout (`src/App.jsx`, `src/layout/MobileNav.jsx`):**
   - V PWA (`html.pwa-standalone` a `@media (display-mode: standalone)`) zachovej `100dvh`, neprůhledné `--nav-bg: var(--surface)` a `--nav-system-overdraw: 0px`. Záporné hodnoty `--nav-system-overdraw` způsobují ořez spodních popisků na hraně iOS WebView nad Home Indicatorem.
5. **Integrita kódu a dokumentace:**
   - Zachovávej stávající komentáře, neprováděj destruktivní mazání a při každé větší změně udržuj [`README.md`](./README.md) a [`ROADMAP.md`](./ROADMAP.md) v souladu se skutečností.
