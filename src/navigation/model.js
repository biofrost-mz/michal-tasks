// Jedna definice navigačních cílů pro postranní panel, mobilní lištu i hledání.
// Čisté funkce bez Reactu a Supabase (pravidla design systému, bod 4.3).

/** Hlavní sekce v pořadí postranního panelu. `count` = klíč počtu, `go` = zkratka „g + klávesa“. */
export const NAV_SECTIONS = [
  { id: "dashboard", label: "Přehled", short: "Přehled", icon: "layout-grid", go: "h" },
  { id: "quick-todos", label: "Rychlý seznam", short: "Seznam", icon: "zap", go: "q", count: "quick" },
  { id: "projects", label: "Projekty", short: "Projekty", icon: "layers", go: "j" },
  { id: "tasks", label: "Úkoly", short: "Úkoly", icon: "list-checks", go: "t", count: "tasks" },
  { id: "timeline", label: "Plán", short: "Plán", icon: "calendar-days", go: "p" },
  { id: "tags", label: "Štítky", short: "Štítky", icon: "tags", go: "s" },
  { id: "notes", label: "Poznámky", short: "Poznámky", icon: "notebook-pen", go: "n" },
];

/** Vedlejší cíle (spodní část panelu, „Více“ na mobilu, příkazy hledání). */
export const NAV_SECONDARY = [
  { id: "notifications", label: "Upozornění", short: "Upozornění", icon: "bell", go: "i" },
  { id: "team", label: "Tým", short: "Tým", icon: "users", go: "m" },
  { id: "workspace-settings", label: "Nastavení prostoru", short: "Prostor", icon: "settings" },
  { id: "user-profile", label: "Můj účet", short: "Účet", icon: "user" },
  { id: "admin", label: "Administrace", short: "Admin", icon: "shield", admin: true },
];

/** Na mobilu 4 sekce v liště, zbytek ve „Více“. */
export const MOBILE_BAR = ["dashboard", "quick-todos", "tasks", "projects"];

const ALL = [...NAV_SECTIONS, ...NAV_SECONDARY];
const BY_ID = new Map(ALL.map((t) => [t.id, t]));
export const PAGE_LABELS = {
  ...Object.fromEntries(ALL.map((t) => [t.id, t.label])),
  "project-detail": "Detail projektu",
  "admin-users": "Uživatelé",
};

export function navTarget(id) {
  return BY_ID.get(id) || null;
}

/** Cíle viditelné pro uživatele (administrace jen systémovému správci). */
export function visibleTargets({ isSystemAdmin = false } = {}) {
  return {
    primary: NAV_SECTIONS,
    secondary: NAV_SECONDARY.filter((t) => !t.admin || isSystemAdmin),
  };
}

/** Zkratka „g + klávesa“ → id stránky (nerozlišuje velikost písmen). */
export function goTarget(key) {
  const k = String(key || "").toLowerCase();
  return ALL.find((t) => t.go === k)?.id || null;
}

/** Počty pro odznaky: otevřené úkoly a nevyřízené položky Rychlého seznamu. */
export function navCounts({ tasks = [], quickTodos = [] } = {}) {
  return {
    tasks: tasks.filter((t) => t.status !== "done" && t.status !== "deleted").length,
    quick: quickTodos.filter((q) => !q.done).length,
  };
}

/** Rozbor `#page?id=…&f=…` → { page, id, filter }. */
export function parseRoute(hash) {
  const raw = String(hash || "").replace(/^#/, "");
  if (!raw) return { page: null, id: null, filter: null };
  const [page, query = ""] = raw.split("?");
  const params = new URLSearchParams(query);
  return { page: page || null, id: params.get("id"), filter: params.get("f") };
}

/** Opak parseRoute. */
export function buildRoute({ page, id = null, filter = null }) {
  const params = new URLSearchParams();
  if (id) params.set("id", id);
  if (filter) params.set("f", filter);
  const q = params.toString();
  return `#${page || "dashboard"}${q ? `?${q}` : ""}`;
}

/**
 * Bod návratu: kam se vrátit po skoku z hledání nebo upozornění.
 * Uloží stránku, projekt a filtr; patří vždy k jednomu účtu a prostoru,
 * takže po přepnutí prostoru se cizí návrat nenabídne.
 */
export function makeReturnPoint({ userId, workspaceId, page, id = null, filter = null, label }) {
  if (!userId || !workspaceId || !page) return null;
  return { userId, workspaceId, page, id, filter, label: label || PAGE_LABELS[page] || page };
}

export function returnPointFor(point, { userId, workspaceId, page, id = null }) {
  if (!point) return null;
  if (point.userId !== userId || point.workspaceId !== workspaceId) return null;
  if (point.page === page && (point.id || null) === (id || null)) return null;
  return point;
}

/** Klávesová událost míří do pole, kde uživatel píše. */
export function isTypingTarget(target) {
  if (!target) return false;
  return Boolean(target.isContentEditable) || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}
