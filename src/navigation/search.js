// Hledání (etapa 3): čistá logika bez Reactu a sítě, aby šla testovat.
// Lokální hledání pracuje jen s daty aktivního prostoru, která AppContext už načetl
// (RLS je vybrala pro přihlášený účet). Serverový rozsah řeší services/searchService.js.

/** Malá písmena bez diakritiky; po znacích, takže délka zůstává (zvýraznění v originálu). */
export const fold = (s) =>
  [...String(s ?? "")].map((c) => c.normalize("NFD")[0].toLowerCase()).join("");

export const KINDS = [
  { id: "all", label: "Vše" },
  { id: "task", label: "Úkoly" },
  { id: "project", label: "Projekty", prefix: "#" },
  { id: "note", label: "Poznámky" },
  { id: "person", label: "Lidé", prefix: "@" },
  { id: "tag", label: "Štítky" },
  { id: "quick", label: "Rychlý seznam" },
  { id: "command", label: "Příkazy", prefix: ">" },
];

export const GROUP_LABEL = {
  task: "Úkoly",
  project: "Projekty",
  note: "Poznámky",
  person: "Lidé",
  tag: "Štítky",
  quick: "Rychlý seznam",
  command: "Příkazy",
};

const PREFIX = { ">": "command", "@": "person", "#": "project" };

/** Prefix na začátku dotazu (> příkazy, @ lidé, # projekty) přebije zvolený rozsah. */
export function parseQuery(raw, scope = "all") {
  let q = String(raw ?? "").trimStart();
  let kind = scope;
  const m = q.match(/^([>@#])\s*/);
  if (m) {
    kind = PREFIX[m[1]];
    q = q.slice(m[0].length);
  }
  return { kind, q: fold(q.trim()).replace(/\s+/g, " ") };
}

/** Skóre shody: přesná > začátek > začátek slova > kdekoli > všechna slova v názvu/meta. */
export function score(title, q, extra = "") {
  if (!q) return 1;
  const t = fold(title);
  if (t === q) return 120;
  if (t.startsWith(q)) return 100;
  if (t.split(/\s+/).some((w) => w.startsWith(q))) return 70;
  if (t.includes(q)) return 50;
  const hay = `${t} ${fold(extra)}`;
  const words = q.split(" ").filter(Boolean);
  if (words.length && words.every((w) => hay.includes(w))) return q.length >= 3 ? 30 : 0;
  return 0;
}

const live = (status) => status !== "deleted";

/**
 * Položky jednoho prostoru převedené na jednotný tvar {kind,id,title,meta,extra,workspaceId}.
 * Smazané (Koš) se nehledají; hotové úkoly ano, ale řadí se níž.
 */
export function collectItems({ tasks = [], projects = [], notes = [], tags = [], quickTodos = [], members = [] }, workspaceId) {
  const projectName = new Map(projects.map((p) => [p.id, p.name]));
  const tagName = new Map(tags.map((t) => [t.id, t.name]));
  const out = [];
  for (const t of tasks) {
    if (!live(t.status)) continue;
    const taskTagIds = [...(t.tagIds || []), ...(t.tags || [])];
    out.push({
      kind: "task",
      id: t.id,
      workspaceId,
      title: t.title || "Úkol bez názvu",
      meta: [projectName.get(t.projectId), t.status === "done" ? "hotovo" : null].filter(Boolean).join(" · "),
      extra: [
        t.waitingFor,
        ...(t.collaborators || []),
        ...taskTagIds.map((id) => tagName.get(id)),
        stripHtml(t.description || "").slice(0, 400),
      ].filter(Boolean).join(" "),
      done: t.status === "done",
      dueDate: t.dueDate || null,
      priority: t.priority || null,
      status: t.status,
    });
  }
  for (const p of projects) {
    if (!live(p.status)) continue;
    out.push({
      kind: "project",
      id: p.id,
      workspaceId,
      title: p.name || "Projekt bez názvu",
      meta: p.status === "archived" ? "archiv" : "",
      extra: "",
      done: p.status === "archived",
      color: p.color || null,
      icon: p.icon || null,
    });
  }
  for (const n of notes) {
    if (!live(n.status)) continue;
    out.push({ kind: "note", id: n.id, workspaceId, title: n.title || "Poznámka bez názvu", meta: projectName.get(n.primaryProjectId) || "", extra: stripHtml(n.content).slice(0, 400), done: !!n.archived });
  }
  for (const t of tags) out.push({ kind: "tag", id: t.id, workspaceId, title: t.name, meta: "", extra: "", color: t.color || null });
  for (const q of quickTodos) {
    if (q.done) continue;
    out.push({ kind: "quick", id: q.id, workspaceId, title: q.text || "Položka", meta: "", extra: q.description || "" });
  }
  for (const m of members) {
    const name = m.displayName || m.email;
    if (!name) continue;
    const isSelf = Boolean(m.isSelf);
    out.push({
      kind: "person",
      id: m.userId,
      workspaceId,
      title: name,
      meta: [isSelf ? "Ty" : null, m.displayName && m.email ? m.email : null].filter(Boolean).join(" · "),
      extra: "",
      isSelf,
    });
  }
  return out;
}

export function stripHtml(html) {
  return String(html || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Seskupené výsledky. `items` musí patřit jednomu účtu; `commands` jsou pevné akce.
 * Bez dotazu v rozsahu Vše se nevrací nic (paleta pak ukáže nedávné a uložené).
 */
export function searchItems(raw, scope, items, { commands = [], limit = 6 } = {}) {
  const { kind, q } = parseQuery(raw, scope);
  if (!q && kind === "all") return { kind, q, groups: [] };
  const pool = kind === "command" ? commands : kind === "all" ? [...items, ...commands] : items.filter((x) => x.kind === kind);
  const scored = pool
    .map((x) => ({ ...x, score: score(x.title, q, `${x.meta || ""} ${x.extra || ""}`) - (x.done ? 15 : 0) }))
    .filter((x) => x.score > 0);
  const byKind = new Map();
  for (const x of scored) {
    if (!byKind.has(x.kind)) byKind.set(x.kind, []);
    byKind.get(x.kind).push(x);
  }
  const groups = [...byKind.entries()].map(([k, list]) => {
    list.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, "cs"));
    return { kind: k, label: GROUP_LABEL[k] || k, total: list.length, items: kind === "all" ? list.slice(0, limit) : list.slice(0, 50) };
  });
  groups.sort((a, b) => b.items[0].score - a.items[0].score);
  return { kind, q, groups };
}

/** Spočítá počty shod pro jednotlivé rozsahy při neprázdném dotazu. */
export function countByKind(raw, items, { commands = [] } = {}) {
  const { q } = parseQuery(raw, "all");
  if (!q) return null;
  const counts = { all: 0, task: 0, project: 0, note: 0, person: 0, tag: 0, quick: 0, command: 0 };
  const pool = [...items, ...commands];
  for (const x of pool) {
    const s = score(x.title, q, `${x.meta || ""} ${x.extra || ""}`) - (x.done ? 15 : 0);
    if (s > 0) {
      counts.all += 1;
      if (Object.hasOwn(counts, x.kind)) counts[x.kind] += 1;
    }
  }
  return counts;
}

/** Rozdělí text na [před, shoda, po] pro zvýraznění; bez shody vrací null. */
export function matchRange(text, q) {
  if (!q) return null;
  const f = fold(text);
  const esc = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = f.search(new RegExp("(^|\\s)" + esc));
  const i = m < 0 ? f.indexOf(q) : m + (f[m] === " " ? 1 : 0);
  if (i < 0) return null;
  return [text.slice(0, i), text.slice(i, i + q.length), text.slice(i + q.length)];
}

/** Vzor pro ILIKE: escapuje %, _ a \ a omezí délku; prázdný dotaz → null. */
export function ilikePattern(q) {
  // PostgREST bere * jako zástupný znak → vyhodit; %, _ a \ escapovat.
  const clean = String(q ?? "").replace(/\*/g, " ").trim().slice(0, 80);
  if (clean.length < 2) return null;
  return `%${clean.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}
