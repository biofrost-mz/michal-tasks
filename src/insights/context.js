import { checkOn } from "../communication/review.js";
import { STATUSES } from "../constants.js";
import {
  getNoteTaskIds,
  getNoteProjectIds,
  stripNotePlainText,
} from "../services/noteRelationsService.js";

export const contextLimit = 4000;
const clip = (value, n) => {
  const s = stripNotePlainText(value);
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
};
const byDate = (a, b) =>
  (+new Date(b.updatedAt || b.createdAt) || 0) -
  (+new Date(a.updatedAt || a.createdAt) || 0);

// Only direct relationships and one hop of dependencies. No full workspace in AI requests.
export function contextSources(app, settings, kind, id, entries, graph) {
  const space = app.activeWorkspaceId;
  if (!space || !settings?.features.ai) return [];
  const excluded = new Set(settings.ai.excluded);
  const here = (x) =>
    x.status !== "deleted" &&
    !x.archived &&
    (!x.workspaceId || x.workspaceId === space) &&
    (!x.workspace_id || x.workspace_id === space);
  const projects = new Map(
    app.projects
      .filter((p) => here(p) && p.status !== "archived" && !excluded.has(p.id))
      .map((p) => [p.id, p]),
  );
  const tasks = new Map(
    app.tasks
      .filter((t) => here(t) && (!t.projectId || projects.has(t.projectId)))
      .map((t) => [t.id, t]),
  );
  const notes = (app.notes || []).filter(
    (n) =>
      here(n) &&
      getNoteProjectIds(n).every((p) => projects.has(p)) &&
      getNoteTaskIds(n).every((t) => tasks.has(t)),
  );
  const contacts = entries.filter((e) => e.workspace_id === space);
  const all = kind === "workspace";
  const root = {
    project: projects.get(id),
    task: tasks.get(id),
    note: notes.find((n) => n.id === id),
    contact: contacts.find((e) => e.id === id),
  }[kind];
  if (!root && !all) return [];
  const direct = new Set(
    all
      ? tasks.keys()
      : kind === "project"
        ? [...tasks.values()].filter((t) => t.projectId === id).map((t) => t.id)
        : kind === "task"
          ? [id]
          : kind === "note"
            ? getNoteTaskIds(root)
            : root.tasks.filter((t) => tasks.has(t)),
  );
  const linked = notes
    .filter((n) =>
      all
        ? true
        : kind === "note"
          ? n.id === id
          : (kind === "project" && getNoteProjectIds(n).includes(id)) ||
            (kind === "contact" && root.notes.includes(n.id)) ||
            getNoteTaskIds(n).some((t) => direct.has(t)),
    )
    .sort(byDate);
  const people = contacts.filter((e) =>
    all
      ? true
      : kind === "contact"
        ? e.id === id
        : e.tasks.some((t) => direct.has(t)) ||
          e.notes.some((n) => linked.some((x) => x.id === n)),
  );
  const out = new Map();
  function add(type, item, title, detail, reason) {
    const key = type + "/" + item.id;
    if (out.has(key)) return;
    const text = [reason, clip(title, 120), ...detail.filter(Boolean)].join(
      " · ",
    );
    out.set(key, {
      key,
      type,
      id: item.id,
      text,
      title: clip(title, 120),
      projects:
        type === "note"
          ? getNoteProjectIds(item)
          : [item.projectId].filter(Boolean),
      tasks:type==="note"?getNoteTaskIds(item).filter(t=>tasks.has(t)):[],
      updated:+new Date(item.updatedAt||item.updated_at||item.createdAt||item.created_at||0)||0,
      unlocked:type==="task"&&item.status==="todo"&&!!graph.before.get(item.id)?.length&&graph.before.get(item.id).every(t=>tasks.has(t.id)&&t.status==="done"),
      checkOn: checkOn(item),
      status: item.status,
      due: item.dueDate,
      priority: item.priority,
      blocked:
        type === "task" &&
        item.status !== "done" &&
        (graph.before.get(item.id) || []).some(
          (t) => tasks.has(t.id) && t.status !== "done",
        ),
    });
  }
  const addProject = (p) =>
    add("project", p, p.name, [clip(p.description, 180)], "Projekt");
  const addContact = (e) =>
    add("contact", e, e.name, [clip(e.role_label, 80)], "Kontakt");
  const addNote = (n) =>
    add("note", n, n.title || "Bez názvu", [clip(n.content, 360)], "Poznámka");
  function addTask(t, reason = "Úkol") {
    add(
      "task",
      t,
      t.title,
      [
        projects.get(t.projectId)?.name,
        STATUSES[t.status]?.label,
        t.dueDate,
        t.status === "waiting" && clip(t.waitingFor, 80),
        clip(t.description, 150),
        clip(t.phases?.at(-1)?.text, 120),
      ],
      reason,
    );
  }
  if (all) projects.forEach(addProject);
  if (kind === "project") addProject(root);
  if (kind === "contact") addContact(root);
  if (kind === "note") addNote(root);
  if (kind === "task") addTask(root);
  const ordered = [...direct]
    .map((t) => tasks.get(t))
    .filter(Boolean)
    .sort(
      (a, b) =>
        Number(a.status === "done") - Number(b.status === "done") ||
        byDate(a, b),
    );
  if (kind === "task" && root.projectId)
    addProject(projects.get(root.projectId));
  for (const t of ordered) {
    if (all) {
      const blockers = (graph.before.get(t.id) || []).filter(
        (p) => tasks.has(p.id) && p.status !== "done",
      );
      addTask(
        t,
        blockers.length && t.status !== "done"
          ? "Blokováno · nejdřív " +
              clip(blockers.map((p) => p.title).join(", "), 120)
          : "Úkol",
      );
      continue;
    }
    addTask(t);
    for (const prev of graph.before.get(t.id) || [])
      if (tasks.has(prev.id))
        addTask(tasks.get(prev.id), "Před úkolem „" + clip(t.title, 60) + "“");
    if (kind === "task")
      for (const next of graph.after.get(t.id) || [])
        if (tasks.has(next.id)) addTask(tasks.get(next.id), "Navazuje");
  }
  people.forEach(addContact);
  linked.forEach(addNote);
  if (kind === "note")
    getNoteProjectIds(root).forEach((p) => addProject(projects.get(p)));
  return [...out.values()];
}
export function packContext(rows, keys) {
  return rows
    .filter((r) => keys.includes(r.key))
    .map((r) => r.text)
    .join("\n");
}
