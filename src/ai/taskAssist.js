// AI pomocník v detailu úkolu (etapa 9): čisté funkce pro požadavek, kontrolu
// odpovědi a výpočet změn. Komponenta AITaskAssist jen zobrazuje a potvrzuje.
export const ACTIONS = [
  { id: "optimize", label: "Vylepšit úkol", hint: "Název, projekt, štítky, odhad a podúkoly najednou" },
  { id: "subtasks", label: "Podúkoly", hint: "Rozdělit na kroky" },
  { id: "tags", label: "Štítky", hint: "Navrhnout štítky" },
  { id: "description", label: "Popis", hint: "Doplnit popis" },
  { id: "priority", label: "Priorita", hint: "Odhadnout prioritu" },
];
export const PRIORITY_LABELS = { low: "Nízká", medium: "Střední", high: "Vysoká" };
export const ESTIMATES = { "15 min": 15, "30 min": 30, "1 hod": 60, "2 hod": 120, "půl dne": 240, "celý den": 480 };
const MAX_ITEMS = 12;

const clean = (s, max = 200) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");
const uniq = (list) => {
  const seen = new Set();
  return list.filter((s) => { const k = s.toLowerCase(); if (!s || seen.has(k)) return false; seen.add(k); return true; });
};
const strings = (arr, max) => (Array.isArray(arr) ? uniq(arr.map((s) => clean(String(s ?? ""), max))).slice(0, MAX_ITEMS) : []);

/** Funkce a tělo požadavku pro danou akci. */
export function buildRequest(action, task, { tags = [], projects = [], workspaceId = null } = {}) {
  const availableTags = tags.map((t) => t.name);
  if (action === "optimize") {
    return {
      fn: "gemini-task-optimize",
      body: {
        currentTitle: task.title || "",
        currentDescription: task.description ?? "",
        availableProjects: projects.filter((p) => p.status !== "deleted").map((p) => p.name),
        availableTags,
      },
    };
  }
  return {
    fn: "ai-task-assist",
    body: {
      action,
      task: { title: task.title, description: task.description, dueDate: task.dueDate, priority: task.priority },
      availableTags,
      workspaceId,
    },
  };
}

/** Odpověď AI převede na tvar dané akce, nebo vrátí null (nečekaný formát). */
export function normalizeResult(action, raw) {
  if (action === "optimize") {
    if (!raw || typeof raw !== "object") return null;
    const r = {
      title: clean(raw.optimizedTitle, 120),
      project: clean(raw.suggestedProject, 120),
      tags: strings(raw.suggestedTags, 40),
      estimate: Object.hasOwn(ESTIMATES, raw.timeEstimate) ? raw.timeEstimate : "",
      subtasks: strings(raw.subtasks, 200),
    };
    return r.title || r.project || r.tags.length || r.subtasks.length || r.estimate ? r : null;
  }
  if (action === "subtasks" || action === "tags") {
    const tidy = (s) => (action === "tags" ? s.replace(/^#+/, "").trim().toLowerCase() : s);
    const list = uniq(strings(raw, action === "tags" ? 40 : 200).map(tidy));
    return list.length ? list : null;
  }
  if (action === "priority") {
    const p = typeof raw?.priority === "string" ? raw.priority.trim().toLowerCase() : "";
    return Object.hasOwn(PRIORITY_LABELS, p) ? { priority: p, reason: clean(raw.reason, 240) } : null;
  }
  if (action === "description") {
    const text = typeof raw === "string" ? raw.trim().slice(0, 4000) : "";
    return text || null;
  }
  return null;
}

/**
 * Spočítá změny úkolu. Doplní jen to, co chybí nebo je nové; nic nepřepisuje bez volby.
 * @returns {{updates: object, newTags: string[], skipped: string[]}}
 */
export function planApply(action, result, task, { tags = [], projects = [], descriptionMode = "replace" } = {}) {
  const updates = {};
  const skipped = [];
  const newTags = [];
  const tagId = (name) => tags.find((t) => t.name.toLowerCase() === name.toLowerCase())?.id;
  const existingSubs = new Set((task.subtasks || []).map((s) => String(s.text || "").trim().toLowerCase()));
  const addSubs = (list) => {
    const fresh = list.filter((s) => !existingSubs.has(s.toLowerCase()));
    if (fresh.length < list.length) skipped.push(`${list.length - fresh.length}× podúkol už existuje`);
    if (fresh.length) updates.subtasks = [...(task.subtasks || []), ...fresh.map((text) => ({ id: crypto.randomUUID(), text, done: false }))];
  };
  const addTags = (names, create) => {
    const current = task.tagIds || [];
    const ids = [];
    for (const name of names) {
      const id = tagId(name);
      if (id) ids.push(id);
      else if (create) newTags.push(name);
      else skipped.push(`štítek „${name}“ neexistuje`);
    }
    const merged = [...new Set([...current, ...ids])];
    if (merged.length !== current.length) updates.tagIds = merged;
  };

  if (action === "optimize") {
    if (result.title && result.title !== task.title) updates.title = result.title;
    if (result.project) {
      const p = projects.find((x) => x.status !== "deleted" && x.name.toLowerCase() === result.project.toLowerCase());
      if (!p) skipped.push(`projekt „${result.project}“ neexistuje`);
      else if (p.id !== task.projectId) updates.projectId = p.id;
    }
    addTags(result.tags, false);
    if (result.estimate && task.estimateMinutes == null) updates.estimateMinutes = ESTIMATES[result.estimate];
    addSubs(result.subtasks);
  } else if (action === "subtasks") addSubs(result);
  else if (action === "tags") addTags(result, true);
  else if (action === "priority") { if (result.priority !== task.priority) updates.priority = result.priority; }
  else if (action === "description") {
    const current = (task.description || "").trim();
    updates.description = descriptionMode === "append" && current ? `${current}\n\n${result}` : result;
    if (updates.description === task.description) delete updates.description;
  }
  return { updates, newTags, skipped };
}
