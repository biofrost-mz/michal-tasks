import { formatDateKey } from "../../locale.js";

export const columns = {
  project: "Projekt",
  when: "Kdy",
  date: "Termín",
  estimate: "Odhad",
  priority: "Priorita",
  steps: "Podúkoly",
  tags: "Štítky",
  person: "Řešitel",
};
// Dříve uložené pořadí sloupců neznalo Kdy a Odhad. Původní výchozí pořadí nahradí nové.
export function columnOrder(saved) {
  const all = Object.keys(columns);
  const known = Array.isArray(saved) ? saved.filter((k) => all.includes(k)) : [];
  if (!known.length || known.join() === "priority,date,steps,tags,project,person") return all;
  return [...known, ...all.filter((k) => !known.includes(k))];
}
// Dříve uložené pohledy měly seskupení uvnitř filtru.
export const oldGroups = { date: "when", project: "project", status: "state" };
export const defaults = {
  status: "active",
  priority: "all",
  project: "all",
  tag: "all",
  date: "all",
  person: "all",
  minutes: "all",
  sort: "default",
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
