// Výpočty statistik Administrace (etapa 8). Čisté funkce bez Reactu.
// Každé číslo v grafu vzniká ze stejného pole úkolů, které pak ukazuje detail,
// takže součty v grafu a v seznamu nemůžou nesouhlasit.

export const STATE_ORDER = ["done", "doing", "waiting", "todo"];
export const STATE_LABEL = { todo: "K udělání", doing: "Rozpracováno", waiting: "Čekám", done: "Hotovo" };
export const PERIODS = [7, 14, 30];

const pad = (n) => String(n).padStart(2, "0");

/** Kalendářní den v místním čase (aplikace běží v Europe/Prague). */
export function dayKey(value) {
  if (value == null || value === "") return null;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const keyToUtc = (key) => {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};

/** Kolik dní je `key` před dneškem (dnes 0, včera 1, zítra −1). */
export function daysAgo(key, now = Date.now()) {
  if (!key) return null;
  return Math.round((keyToUtc(dayKey(now)) - keyToUtc(key)) / 86400000);
}

export function shiftKey(now, offset) {
  const d = new Date(keyToUtc(dayKey(now)) - offset * 86400000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Dny po termínu: kladné = po termínu, 0 = dnes, −1 = zítra, null = bez termínu. */
export function overdueDays(task, now = Date.now()) {
  if (!task?.dueDate) return null;
  return daysAgo(String(task.dueDate).slice(0, 10), now);
}

const isDone = (t) => t.status === "done";
const stateOf = (t) => (STATE_LABEL[t.status] ? t.status : "todo");

/** Úkoly v rozsahu: bez smazaných, volitelně jen jeden projekt. */
export function scopeTasks(tasks = [], projectId = null) {
  return tasks.filter((t) => t && t.status !== "deleted" && (projectId == null || t.projectId === projectId));
}

export function stateGroups(tasks = []) {
  const groups = { todo: [], doing: [], waiting: [], done: [] };
  for (const t of tasks) groups[stateOf(t)].push(t);
  return groups;
}

/**
 * Vývoj za `period` dní včetně dneška a stejně dlouhé předchozí období.
 * Vytvořeno = createdAt, dokončeno = completedAt (hotové úkoly bez data se nepočítají).
 */
export function trendSeries(tasks = [], period = 14, now = Date.now()) {
  const days = Array.from({ length: period }, (_, i) => {
    const offset = period - 1 - i;
    return { key: shiftKey(now, offset), offset, created: [], done: [] };
  });
  const previous = { created: [], done: [] };
  const place = (key, field, task) => {
    const ago = daysAgo(key, now);
    if (ago == null || ago < 0) return;
    if (ago < period) days[period - 1 - ago][field].push(task);
    else if (ago < period * 2) previous[field].push(task);
  };
  for (const t of tasks) {
    place(dayKey(t.createdAt), "created", t);
    if (isDone(t) && t.completedAt) place(dayKey(t.completedAt), "done", t);
  }
  const totals = {
    created: days.reduce((s, d) => s + d.created.length, 0),
    done: days.reduce((s, d) => s + d.done.length, 0),
  };
  const peak = Math.max(0, ...days.flatMap((d) => [d.created.length, d.done.length]));
  return {
    days,
    totals,
    previous: { created: previous.created.length, done: previous.done.length },
    previousTasks: previous,
    max: Math.max(4, Math.ceil(peak / 4) * 4),
    from: days[0].key,
    to: days[period - 1].key,
    prevFrom: shiftKey(now, period * 2 - 1),
    prevTo: shiftKey(now, period),
  };
}

const byUrgency = (now) => (a, b) =>
  (overdueDays(b, now) ?? -1e9) - (overdueDays(a, now) ?? -1e9) ||
  Number(b.priority === "high") - Number(a.priority === "high");

/** K řešení: po termínu, dnes a zítra, čekám. Úkol může být ve více skupinách, součet je sjednocení. */
export function attentionGroups(tasks = [], now = Date.now()) {
  const active = tasks.filter((t) => !isDone(t));
  const late = active.filter((t) => (overdueDays(t, now) ?? -1) > 0).sort(byUrgency(now));
  const soon = active.filter((t) => [0, -1].includes(overdueDays(t, now))).sort(byUrgency(now));
  const waiting = active.filter((t) => t.status === "waiting").sort(byUrgency(now));
  const union = new Set([...late, ...soon, ...waiting].map((t) => t.id));
  return { late, soon, waiting, total: union.size };
}

export const RANK_MODES = [
  { id: "late", label: "Zpoždění", hint: () => "Otevřené úkoly po termínu", tone: "late" },
  { id: "waiting", label: "Čekání", hint: () => "Úkoly ve stavu Čekám", tone: "waiting" },
  { id: "done", label: "Hotovo", hint: (p) => `Dokončeno za posledních ${p} dní`, tone: "done" },
];

const activeProjects = (projects = []) => projects.filter((p) => p && p.status !== "archived" && p.status !== "deleted");

export function rankProjects(tasks = [], projects = [], mode = "late", period = 14, now = Date.now()) {
  const test = {
    late: (t) => !isDone(t) && (overdueDays(t, now) ?? -1) > 0,
    waiting: (t) => t.status === "waiting",
    done: (t) => isDone(t) && t.completedAt && (() => { const a = daysAgo(dayKey(t.completedAt), now); return a >= 0 && a < period; })(),
  }[mode];
  return activeProjects(projects)
    .map((p) => {
      const items = tasks.filter((t) => t.projectId === p.id && test(t));
      return { project: p, items, count: items.length };
    })
    .sort((a, b) => b.count - a.count || String(a.project.name).localeCompare(String(b.project.name), "cs"));
}

export function projectProgress(tasks = [], projects = []) {
  return activeProjects(projects).map((p) => {
    const items = tasks.filter((t) => t.projectId === p.id);
    const done = items.filter(isDone).length;
    return { project: p, items, done, total: items.length, percent: items.length ? Math.round((100 * done) / items.length) : 0 };
  });
}

/** Řešitelé v rámci rozsahu (podle přiřazení; nepřiřazené zvlášť). */
export function assigneeProgress(tasks = [], members = []) {
  const name = (id) => {
    const m = members.find((x) => x.userId === id);
    return m?.displayName || m?.email || "Bývalý člen";
  };
  const map = new Map();
  for (const t of tasks) {
    const id = t.assigneeUserId || null;
    if (!map.has(id)) map.set(id, { userId: id, name: id ? name(id) : "Nepřiřazeno", items: [] });
    map.get(id).items.push(t);
  }
  return [...map.values()]
    .map((r) => {
      const done = r.items.filter(isDone).length;
      return { ...r, done, total: r.items.length, percent: Math.round((100 * done) / r.items.length) };
    })
    .sort((a, b) => (a.userId ? 0 : 1) - (b.userId ? 0 : 1) || a.name.localeCompare(b.name, "cs"));
}

/** Projekt, ke kterému příloha patří (přímo, přes úkol nebo přes poznámku). */
export function attachmentProject(att, tasks = [], notes = []) {
  if (att.projectId) return att.projectId;
  if (att.taskId) return tasks.find((t) => t.id === att.taskId)?.projectId ?? null;
  if (att.noteId) return notes.find((n) => n.id === att.noteId)?.primaryProjectId ?? null;
  return null;
}

export function scopeAttachments(attachments = [], { projectId = null, tasks = [], notes = [] } = {}) {
  const list = projectId == null ? attachments : attachments.filter((a) => attachmentProject(a, tasks, notes) === projectId);
  return [...list].sort((a, b) => (b.size || 0) - (a.size || 0));
}

export function scopeNotes(notes = [], projectId = null) {
  return notes.filter((n) => n && n.status !== "deleted" && (projectId == null || n.primaryProjectId === projectId || (n.extraProjectIds || []).includes(projectId)));
}

export const sumBy = (list, field) => list.reduce((s, x) => s + (Number(x?.[field]) || 0), 0);

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toLocaleString("cs-CZ", { maximumFractionDigits: 1 })} kB`;
  return `${(n / (1024 * 1024)).toLocaleString("cs-CZ", { maximumFractionDigits: 1 })} MB`;
}

export function shortDate(key) {
  if (!key) return "—";
  const [, m, d] = key.split("-").map(Number);
  return `${d}. ${m}.`;
}

export function dueLabel(task, now = Date.now()) {
  const d = overdueDays(task, now);
  if (d == null) return "Bez termínu";
  if (d > 0) return `+${d} d`;
  if (d === 0) return "Dnes";
  if (d === -1) return "Zítra";
  return shortDate(String(task.dueDate).slice(0, 10));
}

/** CSV pro Excel: BOM, středník, CRLF; hodnoty vždy v uvozovkách. Ochrana proti vzorcům. */
export function toCsv(rows) {
  const cell = (v) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replaceAll('"', '""')}"`;
  };
  return "\uFEFF" + rows.map((r) => r.map(cell).join(";")).join("\r\n");
}

export function fold(s) {
  return String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}
