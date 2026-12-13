# Technická a agentní dokumentace: Zentero / Michal Tasks

## 1. Rychlý přehled (Executive Summary)
- **ID projektu:** `zentero`
- **Účel aplikace:** Komplexní osobní a týmový task manager, kanban nástroj a poznámkový systém s AI asistentem, podporou více pracovních prostorů (workspaces), rolí a offline PWA režimem.
- **Kategorie & Vlastník:** Osobní produkt / SaaS prototyp (Michal Zich)
- **Aktuální stav & Reálná fáze:** **Vývoj / Stabilizace (Development)** — zdroj na větvi `main`, produkční build a PWA manifest generovány pomocí `vite.config.js`, CI běží v `.github/workflows/ci.yml` (+ deploy šablona v `.github/workflows/deploy.yml`).
- **Produkční / Staging URL:** `https://tasks.zichmichal.cz` (Supabase backend: `https://kdzztkclpfgnjjqovkns.supabase.co`).
- **Repozitář / Remote:** `https://github.com/biofrost-mz/michal-tasks`

## 2. Architektura a systémový tok
- **Typ aplikace:** PWA Single Page Application postavená na Reactu 19 a Vite 7 (JavaScript/JSX + vlastní CSS design tokeny), s backendovou architekturou Backend-as-a-Service (Supabase: PostgreSQL, Auth, Realtime, Storage, Edge Functions).
- **Správa stavu:** Reaktivní kontextová vrstva (`src/context/AppContext.jsx`) propojující uživatelskou session, aktivní workspace, úkoly, tagy a oprávnění se servisní vrstvou (`src/services/`).

```mermaid
flowchart TD
    subgraph Frontend["Prezentační vrstva (React 19 + Custom CSS + dnd-kit)"]
        Dashboard["Dashboard & AIDailyPlan<br/>Ranní přehled, AI návrhy"]
        Tasks["Úkoly & Kanban<br/>TasksPage, TaskDrawer, dnd-kit"]
        Notes["Poznámky<br/>NotesPage, NoteBlockEditor"]
        Projects["Projekty & Tagy<br/>ProjectsPage, TagsPage"]
        Workspaces["Pracovní prostory<br/>WorkspaceSettings, Role"]
        Admin["Admin & Zdraví systému<br/>AdminPage, SystemHealthPanel"]
    end

    subgraph ServiceLayer["Servisní vrstva (src/services)"]
        TaskSvc["taskService & projectService<br/>Logika úkolů, filtry, projekty"]
        PermSvc["permissionService & workspaceService<br/>RBAC role (owner, admin, member, viewer)"]
        AISvc["aiService.js & Edge Functions<br/>AI rozpad úkolů, denní plánování, chat"]
        NoteSvc["noteService & attachmentService<br/>Správa bloků a souborů"]
    end

    subgraph Backend["BaaS Infrastruktura (Supabase)"]
        SupaAuth["Supabase Auth<br/>JWT tokeny, e-mail / magic link"]
        SupaDB[("PostgreSQL DB<br/>RLS politiky pro workspaces")]
        SupaStorage[("Supabase Storage<br/>Přílohy úkolů a poznámek")]
        SupaRealtime["Supabase Realtime<br/>Živé aktualizace změn"]
    end

    Frontend --> ServiceLayer
    ServiceLayer --> Backend
    Frontend -.->|PWA Cache| ServiceWorker["sw.js (Workbox PWA)"]
```

## 3. Technologický stack a závislosti
- **Runtime:** Node.js 22+ (CI) / Deno 2.x (Supabase Edge Functions)
- **Frontend Framework:** React `^19.2.0`, React DOM `^19.2.0` (JavaScript / JSX)
- **Styling:** Vlastní CSS tokeny (`src/styles/tokens.css`, `ui.css`, `atlas-shell.css`) + inline styly
- **Build Tool:** Vite `^7.3.1` (`@vitejs/plugin-react`)
- **Drag & Drop:** `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities`
- **Backend / Databáze:** `@supabase/supabase-js` `^2.98.0` + 10 Deno Edge Functions
- **Bezpečnost:** `dompurify` `^3.5.1` (sanitizace HTML obsahu)
- **Offline / PWA:** `workbox-build` (Service Worker s precachingem 29 assetů)
- **Testování:** Vitest, JSDOM, `@vitest/coverage-v8`
- **Linter:** ESLint 9

## 4. Mapa adresářů a kódu (Code Map)
```
Zentero/
├── index.html                  # Vstupní HTML šablona s PWA meta tagy
├── vite.config.js              # Konfigurace Vite a PWA pluginu
├── vitest.config.js            # Konfigurace testů
├── .github/workflows/          # CI (ci.yml) a GitHub Pages deploy (deploy.yml)
├── supabase/                   # Migrace, RLS a Edge Functions
│   ├── functions/              # 10 Deno Edge funkcí + _shared/ (ai.ts, email.ts, validate.ts)
│   └── migrations/             # SQL skripty tabulek a RLS politik
├── src/
│   ├── main.jsx                # Inicializace React aplikace
│   ├── supabase.js             # Singleton klient Supabase
│   ├── context/
│   │   └── AppContext.jsx      # Globální stav: uživatel, workspace, úkoly, téma
│   ├── pages/
│   │   ├── DashboardPage.jsx   # Přehled dne a metriky
│   │   ├── TasksPage.jsx       # Seznam úkolů, filtry, Kanban board
│   │   ├── NotesPage.jsx       # Poznámkový systém s blokovým editorem
│   │   ├── ProjectsPage.jsx    # Evidence projektů a cílů
│   │   ├── TagsPage.jsx        # Správa barevných štítků
│   │   ├── TimelinePage.jsx    # Časová osa a termíny
│   │   └── AdminPage.jsx       # Administrace uživatelů a stav systému
│   ├── components/
│   │   ├── TaskDrawer.jsx      # Detail úkolu, podúkoly, přílohy, termíny
│   │   ├── AIDailyPlan.jsx     # AI generátor denního rozvrhu
│   │   ├── NoteBlockEditor.jsx # Bohatý blokový editor poznámek
│   │   ├── AuthGate.jsx        # Ochrana rout a ověření session
│   │   └── ui/                 # Znovupoužitelné komponenty (Button, Modal, Input)
│   ├── services/
│   │   ├── taskService.js      # CRUD operace s úkoly a vazbami
│   │   ├── workspaceService.js # Správa workspace a členství
│   │   ├── permissionService.js# Kontrola uživatelských rolí
│   │   ├── aiService.js        # Integrace AI konzole a asistence
│   │   └── quickTodoService.js # Správa rychlých položek
│   └── utils/
│       └── naturalDate.js      # Přirozené zpracování termínů a Smart Capture
```

## 5. Příručka pro sestavení, běh a testy (Runbook)
- **Instalace závislostí:**
  ```bash
  npm ci --ignore-scripts
  ```
- **Vývojový server:**
  ```bash
  npm run dev
  # Server naběhne na http://localhost:5173
  ```
- **Produkční build:**
  ```bash
  npm run build
  # Generuje dist/index.html, assety a dist/sw.js
  ```
- **Spuštění testů:**
  ```bash
  npm test
  # Spustí 125 testů s konfigurací runneru
  ```
- **Kontrola kódu (Lint):**
  ```bash
  npm run lint
  ```

## 6. Konfigurace a proměnné prostředí
Aplikace vyžaduje lokální soubor `.env.local` v kořenovém adresáři:
| Proměnná | Účel | Povinná | Příklad / Popis |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | URL instance Supabase projektu | Ano | `https://kdzztkclpfgnjjqovkns.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Veřejný anonymní API klíč Supabase | Ano | `eyJhbGciOi...` |
| `VITE_OWM_API_KEY` | OpenWeatherMap API klíč (počasí na Dashboardu) | Ne | `...` |
| `VITE_VAPID_PUBLIC_KEY` | Veřejný VAPID klíč pro Web Push notifikace | Ne | `...` |

*(AI volání probíhají bezpečně na serveru v Supabase Edge Functions s využitím `GOOGLE_GENERATIVE_AI_API_KEY` a záložního `ANTHROPIC_API_KEY` v Supabase Secrets.)*

> [!CAUTION]
> Soubor `.env.local` nesmí být nikdy commitován do repozitáře.

## 7. Datové modely a schéma
- **`workspaces`**: `id`, `name`, `owner_id`, `created_at`
- **`workspace_members`**: `id`, `workspace_id`, `user_id`, `role` (`owner` | `admin` | `member` | `viewer`)
- **`tasks`**: `id`, `workspace_id`, `project_id`, `title`, `description`, `status` (`todo` | `in_progress` | `done`), `priority` (`low` | `medium` | `high` | `urgent`), `due_date`, `recurrence_rule`, `created_by`
- **`notes`**: `id`, `workspace_id`, `title`, `content_json` (bloková struktura), `tags`
- **`tags`**: `id`, `workspace_id`, `name`, `color`

## 8. Známé problémy, technický dluh a překážky (Blockers)
- **Otevřený PR #5 na GitHubu:** Obsahuje úpravy popisků data a modifikace `AuthGate`. Před sloučením je nutné ověřit funkčnost přihlášení s reálným Supabase projektem.
- **Velikost balíku:** Hlavní bundle `index-*.js` má přes 680 kB (minifikovaný) – doporučeno přidat dynamické importy pro stránky `AdminPage`, `TimelinePage` a `NoteBlockEditor`.
- **Záloha Desktop varianty:** Složka `Desktop/michal-tasks` byla přesunuta do `Hero projekty/Zentero - archiv/Desktop-michal-tasks-redesign/` – obsahuje alternativní login redesigny k případnému začlenění.

## 9. Pravidla pro AI agenty (Agent Rules of Engagement)
- **Co smí agent upravovat:**
  - UI komponenty v `src/components/` a stránky v `src/pages/`.
  - Servisní logiku v `src/services/` (při zachování stávajících kontraktů metod).
  - Vylepšení stylů v `src/styles/`.
- **Striktní zákaz úprav (DO NOT TOUCH):**
  - Neměnit instanci a schéma v `src/supabase.js` bez konzultace produkčního projektu Supabase.
  - Neměnit role a práva v `permissionService.js` bez kompletního ověření testů.
- **Konvence kódu:**
  - Funkcionální React komponenty s React Hooks.
  - Důsledná kontrola chyb při síťových voláních a jejich zobrazování skrze `Toast` komponentu.
- **Ověřovací postup po změnách:**
  ```bash
  npm run build
  ```
