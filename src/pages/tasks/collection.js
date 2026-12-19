import { formatDateKey } from "../../locale.js";
import { STATUSES } from "../../constants.js";

export const columns = {
  priority: "Priorita",
  date: "Termín",
  steps: "Podúkoly",
  tags: "Štítky",
  project: "Projekt",
  person: "Řešitel",
};
export const defaults = {
  status: "active",
  priority: "all",
  project: "all",
  tag: "all",
  date: "all",
  person: "all",
  minutes: "all",
  sort: "default",
  group: "auto",
  stale: false,
};
export const shift = (key, n) => {
  const date = new Date(key + "T12:00:00");
  date.setDate(date.getDate() + n);
  return formatDateKey(date);
};
export const dateLabel = (key, today) => {
  if (!key) return "Bez termínu";
  if (key === today) return "Dnes";
  if (key === shift(today, 1)) return "Zítra";
  if (key === shift(today, -1)) return "Včera";
  return new Date(key + "T12:00:00").toLocaleDateString("cs-CZ", {
    day: "numeric",
    month: "numeric",
  });
};
export const nextStep = (task) =>
  task.subtasks.find((s) => !s.done && s.pinnedNext) ||
  task.subtasks.find((s) => !s.done);
export const fold = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
export function waitingDays(task) {
  const stamp = task.updatedAt || task.createdAt;
  if (!stamp || task.status === "done" || (task.status !== "waiting" && !task.waitingFor)) return 0;
  return Math.max(0, Math.floor((Date.now() - stamp) / 86400000));
}

export function matches(t, f, today, query, lookup) {
  if (f.priority !== "all" && (t.priority || "none") !== f.priority)
    return false;
  if (f.project !== "all" && (t.projectId || "inbox") !== f.project)
    return false;
  if (f.tag !== "all" && !t.tagIds.includes(f.tag)) return false;
  if (f.person !== "all" && (t.assigneeUserId || "none") !== f.person)
    return false;
  if (
    f.minutes !== "all" &&
    (!t.estimateMinutes || t.estimateMinutes > Number(f.minutes))
  )
    return false;
  if (f.stale && waitingDays(t) < 3) return false;
  const date = t.dueDate;
  if (f.date === "today" && date !== today) return false;
  if (f.date === "overdue" && !(date && date < today && t.status !== "done"))
    return false;
  if (f.date === "no-date" && date) return false;
  if (
    ["soon", "week"].includes(f.date) &&
    !(date >= today && date <= shift(today, f.date === "soon" ? 2 : 6))
  )
    return false;
  if (!query) return true;
  return fold(
    [
      t.title,
      t.description,
      t.waitingFor,
      ...t.collaborators,
      lookup.person[t.assigneeUserId],
      lookup.project[t.projectId],
      ...t.tagIds.map((id) => lookup.tag[id]),
      ...t.subtasks.map((s) => s.text),
    ].join(" "),
  ).includes(fold(query.trim()));
}
export function fitsStatus(t, status, today) {
  if (status === "all") return true;
  if (status === "active") return t.status !== "done";
  if (status === "today") return t.dueDate === today && t.status !== "done";
  return t.status === status;
}
export function groupsFor(tasks, today, group, sort, lookup) {
  const labels = [
    "Po termínu",
    "Dnes",
    "Zítra",
    "Do týdne",
    "Příští týden",
    "Později",
    "Bez termínu",
    "Hotovo",
  ];
  const due = (t) => (!t.dueDate ? "9999" : t.dueDate);
  const priority = (t) => ["high", "medium", "low", null].indexOf(t.priority);
  const keys = {
    title: (t) => t.title,
    priority,
    date: due,
    "due-asc": due,
    steps: (t) => t.subtasks.filter((s) => !s.done).length,
    tags: (t) => lookup.tag[t.tagIds[0]] || "",
    project: (t) => lookup.project[t.projectId] || "",
    person: (t) => lookup.person[t.assigneeUserId] || "",
    newest: (t) => -t.updatedAt,
    default: (t) => t.position,
  };
  const key = keys[sort.replace(/^-/, "")] || keys.default;
  const tomorrow = shift(today, 1);
  const weekEnd = shift(today, 6);
  const nextWeekEnd = shift(today, 13);
  function dateGroup(t) {
    if (t.status === "done") return labels[7];
    if (!t.dueDate) return labels[6];
    if (t.dueDate < today) return labels[0];
    if (t.dueDate === today) return labels[1];
    if (t.dueDate === tomorrow) return labels[2];
    if (t.dueDate <= weekEnd) return labels[3];
    if (t.dueDate <= nextWeekEnd) return labels[4];
    return labels[5];
  }
  const result = new Map();
  for (const t of tasks) {
    let label = "";
    if (group === "date") {
      label = dateGroup(t);
    } else if (group === "project")
      label = lookup.project[t.projectId] || "Bez projektu";
    else if (group === "status") label = STATUSES[t.status]?.label || t.status;
    if (!result.has(label)) result.set(label, []);
    result.get(label).push(t);
  }
  const collator = new Intl.Collator("cs", { numeric: true });
  for (const rows of result.values())
    rows.sort((a, b) => {
      const x = key(a),
        y = key(b);
      return (
        (sort.startsWith("-") ? -1 : 1) *
        (typeof x === "number" ? x - y : collator.compare(x, y))
      );
    });
  const entries = [...result];
  if (group === "date")
    entries.sort(([a], [b]) => labels.indexOf(a) - labels.indexOf(b));
  return entries;
}
