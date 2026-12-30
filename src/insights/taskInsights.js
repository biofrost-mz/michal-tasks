import { checkOn } from "../communication/review.js";
import { normalize } from "../components/quickadd/suggestions.js";
import { historyTerms } from "../components/quickadd/czechHistory.js";
import {
  getPragueDateKey,
  shiftDateKey,
} from "../services/taskStatsService.js";

const ignored = new Set([
  "pripravit",
  "poslat",
  "odeslat",
  "vytvorit",
  "udelat",
  "upravit",
  "novy",
  "nove",
  "nova",
  "zkontrolovat",
  "podle",
]);
function tokens(text) {
  return historyTerms(
    normalize(text || ""),
    (word) => word.length >= 3 && !ignored.has(word) && !/^\d+$/.test(word),
  ).stems;
}
function hasPhrase(text, word) {
  const key = normalize(word || "");
  return key.length >= 3 && (" " + text + " ").includes(" " + key + " ");
}
function similar(task, other, title, context) {
  const a = normalize(task.title || ""),
    b = normalize(other.title || "");
  if (a === b && title.size) return true;
  const words = tokens(b);
  const overlap = [...words].filter((w) => title.has(w)).length;
  if (!overlap) return false;
  if (overlap >= 2 && overlap * 2 >= Math.max(words.size, title.size))
    return true;
  // Description may support a title match but cannot establish it alone.
  const details = tokens((other.description || "").slice(0, 1200));
  const shared = [...context].filter(
    (w) => !title.has(w) && (details.has(w) || words.has(w)),
  );
  return shared.length >= 2;
}

export function changeSignals(task, events, today) {
  const rows = events.filter(
    (e) =>
      (!e.task_id || e.task_id === task.id) &&
      e.old_value !== e.new_value &&
      getPragueDateKey(e.occurred_at) &&
      getPragueDateKey(e.occurred_at) <= today,
  );
  const statuses = rows
    .filter((e) => e.field === "status")
    .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));
  const latest = statuses[0];
  const signals = [];
  if (latest?.new_value === task.status) {
    const day = getPragueDateKey(latest.occurred_at);
    if (task.status === "waiting" && (!checkOn(task) || checkOn(task) <= today) && day <= shiftDateKey(today, -7))
      signals.push({ kind: "waiting", day });
    if (latest.old_value === "done" && task.status !== "done")
      signals.push({ kind: "reopened", day });
  }
  const shifts = rows.filter(
    (e) => e.field === "due_date" && e.old_value && e.new_value > e.old_value,
  );
  if (shifts.length >= 2)
    signals.push({ kind: "postponed", count: shifts.length });
  return signals;
}

export function taskInsights({
  task,
  tasks,
  rows,
  entries = [],
  space,
  user,
  today,
}) {
  const allowed = new Set(
    rows.filter((r) => r.type === "task").map((r) => r.id),
  );
  const projects = rows.filter(
    (r) => r.type === "project" && r.status === "active",
  );
  const here = (t) =>
    allowed.has(t.id) &&
    (!t.workspaceId || t.workspaceId === space) &&
    t.status !== "deleted" &&
    (!t.projectId || projects.some((p) => p.id === t.projectId));
  if (!here(task) || task.status === "done") return null;
  const title = tokens(task.title),
    description = tokens((task.description || "").slice(0, 1200));
  const query = normalize(task.title || "");
  const samples = [],
    seen = new Set([task.id]);
  let duplicate = null;
  for (const other of tasks) {
    if (seen.has(other.id) || !here(other)) continue;
    seen.add(other.id);
    if (other.status !== "done") {
      if (
        !duplicate &&
        title.size &&
        query.length >= 6 &&
        query === normalize(other.title || "") &&
        (task.projectId || null) === (other.projectId || null)
      )
        duplicate = other;
      continue;
    }
    if (
      !user ||
      other.createdBy !== user ||
      (task.projectId && other.projectId !== task.projectId)
    )
      continue;
    const day = getPragueDateKey(other.completedAt);
    if (
      !day ||
      day > today ||
      !getPragueDateKey(other.createdAt) ||
      +new Date(other.completedAt) <= +new Date(other.createdAt)
    )
      continue;
    if (similar(task, other, title, description))
      samples.push({ task: other, day });
  }
  samples.sort(
    (a, b) =>
      b.day.localeCompare(a.day) ||
      String(a.task.id).localeCompare(String(b.task.id)),
  );
  const recent = samples.slice(0, 12);
  const supported = (items, base) =>
    items.length > base.length / 2 &&
    new Set(items.map((x) => x.day)).size >= 2;
  let project = null;
  if (!task.projectId)
    for (const p of projects) {
      const support = recent.filter((x) => x.task.projectId === p.id);
      if (supported(support, recent)) {
        project = { ...p, count: support.length };
        break;
      }
    }
  const scoped = recent.filter(
    (x) =>
      (x.task.projectId || null) === (task.projectId || project?.id || null),
  );
  const existing = new Set(
    (task.subtasks || []).map((s) => normalize(s.text || "")),
  );
  const steps = new Map();
  for (const sample of scoped) {
    for (const step of sample.task.subtasks || []) {
      const text = step.text?.trim();
      if (!step.done || !text || text.length > 240) continue;
      const key = normalize(text);
      if (!key || existing.has(key)) continue;
      if (!steps.has(key)) steps.set(key, { text, examples: new Set() });
      steps.get(key).examples.add(sample);
    }
  }
  const suggestions = [...steps.values()]
    .filter((s) => supported([...s.examples], scoped))
    .slice(0, 4)
    .map((s) => ({ text: s.text, count: s.examples.size }));
  const content = normalize(
    [task.title, task.waitingFor, (task.description || "").slice(0, 1200)].join(
      " ",
    ),
  );
  const contacts = [];
  for (const entry of entries) {
    if (entry.workspace_id !== space || entry.tasks.includes(task.id)) continue;
    const direct = [entry.name, ...(entry.aliases || [])].some((n) =>
      hasPhrase(content, n),
    );
    const examples = scoped.filter((x) => entry.tasks.includes(x.task.id));
    if (direct || supported(examples, scoped))
      contacts.push({ entry, direct, count: examples.length });
  }
  contacts.sort(
    (a, b) => Number(b.direct) - Number(a.direct) || b.count - a.count,
  );
  return {
    duplicate,
    project,
    contacts: contacts.slice(0, 2),
    steps: suggestions,
    examples: recent,
    days: new Set(recent.map((x) => x.day)).size,
  };
}
