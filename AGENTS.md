# Pokyny pro AI agenty (AGENTS.md)

Tento soubor je závazným technickým a provozním návodem pro všechny AI asistenty (Claude Code, Codex, Cursor, Gemini, Antigravity, GitHub Copilot) pracující na projektu **Zentero**.

---

## 1. Důležitý kontext projektu a pracovní adresář

- **Správný repozitář:** `https://github.com/biofrost-mz/michal-tasks.git`. Na Michalově Macu je aktivní checkout v `~/Projects/michal-tasks`; v Codexu, cloudu nebo izolovaném worktree ověř kořen, remote a větev místo spoléhání na pevnou cestu. Ze staré kopie v Desktopu/iCloudu nepracuj ani nenasazuj.
- **Více agentů:** Nejdřív zkontroluj `git status --short --branch` a existující změny. Nepřepisuj ani nezahrnuj cizí rozpracované změny. Pokud pracují dva agenti, jeden implementuje v samostatné větvi nebo worktree, druhý kontroluje konkrétní commit a diff. Předávej větev, commit, rozsah, výsledky testů a neověřené kroky.
- **CI:** Pro automatické kontroly při pushi do pracovní větve použij `fix/*`, `feature/*` nebo `codex/*` podle `.github/workflows/ci.yml`. Pull request do `main` má samostatný CI trigger.
- **Supabase projekt:** `kdzztkclpfgnjjqovkns` (`https://kdzztkclpfgnjjqovkns.supabase.co`).
- **Produkční frontend:** `https://tasks.zichmichal.cz` (nasazováno automaticky z `main` přes Vercel; `dist/` není v Gitu).
- **Režim používání:** Aplikace je primárně určená pro **jednoho hlavního uživatele (solo produktivita)** — při návrzích preferuj praktickou rychlost, nízké tření a čistou automatizaci před zbytečnou týmovou režií. Zachovej ale existující RLS a RBAC izolaci na úrovni databáze.

---

## 2. Technologický stack a architektura

- **Frontend:** JavaScript (JSX, bez TypeScriptu), React 19, Vite 7, Custom CSS tokeny (`src/styles/tokens.css`, `src/styles/atlas-shell.css`), `@dnd-kit`, `DOMPurify`.
- **Stav & mutace:** `src/context/AppContext.jsx` + vyčleněné mutation/sync hooky v `src/context/mutations/` (`useNoteMutations.js`, `useProjectMutations.js`, `useTagMutations.js`, `useTaskMutations.js`, `useRealtimeSync.js`, `useWorkspaceBootstrap.js`) + doménové služby v `src/services/`.
- **Backend:** Supabase PostgreSQL (RLS podle `workspace_id`) + Deno Edge funkce v `supabase/functions/` se sdílenou vrstvou `_shared/ai.ts`, `_shared/validate.ts`, `_shared/email.ts`.
- **Autoritativní dokumenty:**
  - [`README.md`](./README.md) — aktuální přehled funkcí, architektury, Edge funkcí a nasazení.
  - [`ROADMAP.md`](./ROADMAP.md) — aktuální stav hotových a zbývajících úkolů.

---

## 3. Povinné verifikační příkazy (Definition of Done)

Po jakékoli změně aplikačního kódu spusť repozitářové npm skripty (zachovávají konfiguraci Vite/Vitest) a ověř návratový kód `0`:

```bash
npm run lint    # ESLint kontrola (src/)
npm test        # Vitest unit testy
npm run build   # Produkční build + PWA service worker (dist/sw.js)
```

U čistě dokumentační změny zkontroluj Markdown, odkazy, dotčené instrukce proti aktuálnímu kódu a rozsah diffu. Jasně uveď, které kontroly opravdu proběhly.

Pokud měníš DB schéma nebo Edge funkce:
1. Připrav novou inkrementální migraci v `supabase/migrations/<timestamp>_<popis>.sql`; dříve aplikované migrace nepřepisuj.
2. Změny oprávnění prověř v izolovaném prostředí podle `supabase/tests/RLS_CHECKLIST.md`: druhý workspace, role `viewer` a oprávněný uživatel. U významné změny přidej regresní test a popiš bezpečný návrat. Neopakuj historické SQL soubory jako migrační postup.
3. Pro případ schváleného nasazení uveď dotčené Edge funkce, včetně těch, které importují změněné sdílené moduly. Režim JWT ověř v aktuálním `supabase/config.toml` a zachovej ho; vypnutí JWT nikdy nepoužívej jako náhradu autorizace.

**Produkční brzda:** Příprava změny ani otevření PR nejsou souhlas s nasazením. Bez výslovného souhlasu s daným krokem neprováděj přímý push ani merge do `main`, změnu produkčních dat či oprávnění, `supabase db push` proti produkci ani produkční deploy Edge funkcí. Neprováděj force push ani destruktivní SQL bez konkrétního schválení, zálohy a ověřeného plánu návratu.

---

## 4. Závazná bezpečnostní a technická pravidla (Guardrails)

- **Frontend:** Nové DB operace patří do existujících služeb či mutačních hooků, ne přímo do stránek a komponent. Používej stávající UI primitiva a designové tokeny; větší funkci vyčleň mimo už velký soubor. Nové uživatelské texty sjednoť s českým UI.
- **Oprávnění:** Dokud nejsou práva potvrzená, neumožňuj zápis; `viewer` nesmí měnit data. UI není zdroj autorizace. Kontrolu oprávnění nesmí nahrazovat ani klientská konfigurační proměnná.
- **Ukládání a HTML:** Respektuj stávající mechanismy pro souběžné mutace, aby chyba staršího požadavku nepřepsala novější změnu. Nevkládej neošetřené HTML. Necommituj tajemství ani skutečná uživatelská data; `.env.example` smí obsahovat jen zástupné hodnoty.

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
4. **Mobilní iOS PWA layout (`src/App.jsx`, `src/shell/MobileDock.jsx`, `src/layout/MobileNav.jsx`):**
   - V PWA (`html.pwa-standalone` a `@media (display-mode: standalone)`) zachovej `100dvh`, neprůhledný kořen a fallback `--nav-bg: var(--surface)` a `--nav-system-overdraw: 0px`. Starý obal (`?nav=0`) zachovává `--nav-inner-safe: max(18px, calc(var(--safe-area-inset-bottom) - 14px))` (od 2.3.3 se stavovou lištou `default`; ověřeno na iPhonu). Schválený nový obal od 2.10.0 používá plovoucí 46px glass lištu a stejný bezpečný odstup jako `--nav-bottom-gap`, s `--nav-inner-safe: 0px`. Kořen zůstává neprůhledný i při průsvitné liště. Záporné hodnoty `--nav-system-overdraw` způsobují ořez spodních popisků na hraně iOS WebView nad Home Indicatorem. Meta `apple-mobile-web-app-status-bar-style` nech na `default`: s `black-translucent` iOS 26 kreslí přes horní část nainstalované aplikace rozmazaný pruh, který stránka nevypne (od verze 2.2.2).
5. **Verze a novinky:** Při každé větší změně viditelné pro uživatele zvyš verzi (`package.json`, `package-lock.json`, `public/manifest.json`, `src/appMeta.js` včetně `APP_RELEASE_DATE`) a navrch `src/releaseNotes.js` přidej krátký český záznam z pohledu uživatele. Aplikace ho po aktualizaci jednou ukáže v okně „Co je nového“ (znovu v Nastavení › Aplikace). Opravu chyby označ patch verzí (2.2.x), novou funkci nebo vzhled minor verzí (2.x.0).
6. **Integrita kódu a dokumentace:**
   - Zachovávej stávající komentáře, neprováděj destruktivní mazání a při každé větší změně udržuj [`README.md`](./README.md) a [`ROADMAP.md`](./ROADMAP.md) v souladu se skutečností.
