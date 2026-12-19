import {
  getRelatedNotes,
  stripNotePlainText,
} from "../../services/noteRelationsService.js";
import { fold } from "../tasks/collection.js";

export const clean = (text) => fold(text).trim().replace(/\s+/g, " ");
export const caps = { task: 100, note: 50 };
export function sources(project, notes, workspaceId) {
  const tasks = project.tasks.filter(
    (t) =>
      t.projectId === project.id &&
      (!t.workspaceId || t.workspaceId === workspaceId) &&
      t.status !== "deleted",
  );
  const related = getRelatedNotes(notes, {
    workspaceId,
    projectId: project.id,
  }).sort(
    (a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt,
  );
  return [
    ...tasks.map((t) => ({ ...t, key: "task:" + t.id, kind: "task" })),
    ...related.map((n) => ({
      ...n,
      title: n.title || "Bez názvu",
      key: "note:" + n.id,
      kind: "note",
    })),
  ];
}
export function selection(items, keys) {
  return Object.entries(caps).flatMap(([kind, max]) =>
    items
      .filter((s) => s.kind === kind && (!keys || keys.includes(s.key)))
      .slice(0, max),
  );
}
export function requestFor(p, items, history, question) {
  const tasks = items
    .filter((s) => s.kind === "task")
    .map((t) => ({
      title: t.title,
      description: (t.description || "").slice(0, 200),
      status: t.status,
      priority: t.priority,
      dueDate: t.dueDate,
      waitingFor: t.waitingFor || "",
      collaborators: (t.collaborators || []).slice(0, 10),
      subtasks: (t.subtasks || [])
        .slice(0, 20)
        .map((s) => ({ done: s.done, text: (s.text || "").slice(0, 80) })),
    }));
  const notes = items
    .filter((s) => s.kind === "note")
    .map((n) => ({
      title: n.title,
      content: stripNotePlainText(n.content).slice(0, 200),
    }));
  return {
    currentMessage: question,
    messages: history
      .slice(-20)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 1000) })),
    projectContext: {
      project: { name: p.name, description: p.description, status: p.status },
      tasks,
      notes,
    },
  };
}
// The endpoint returns free text, not citations. Only show unambiguous title matches.
export function mentions(text, items) {
  const answer = " " + clean(text).replace(/[^a-z0-9]+/g, " ") + " ";
  const titleKey = (s) =>
    clean(s.title)
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const keys = items.map(titleKey);
  return items
    .filter(
      (s, i) =>
        keys[i].length > 2 &&
        keys.indexOf(keys[i]) === keys.lastIndexOf(keys[i]) &&
        answer.includes(" " + keys[i] + " "),
    )
    .slice(0, 6)
    .map(({ key, title, updatedAt, status, dueDate, estimateMinutes }) => ({
      key,
      title,
      updatedAt,
      status,
      dueDate,
      estimateMinutes,
    }));
}
export function proposals(text) {
  const lines = text.split("\n");
  const heading = lines.findLastIndex(
    (l) => /kroky|doporuceni|plan na/.test(clean(l)) && /^\s*(#|\*\*)/.test(l),
  );
  const picks = lines
    .slice(heading + 1)
    .filter((l) => /^\s*(?:[-*•]|\d+[.)])\s+/.test(l))
    .map((l) =>
      l
        .replace(/^\s*(?:[-*•]|\d+[.)])\s+(?:\[[x ]\]\s*)?/i, "")
        .replace(/[*_`]/g, "")
        .trim()
        .slice(0, 160),
    )
    .filter(Boolean);
  return [...new Set(picks)].slice(0, 6);
}
export function conversations(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = row.thread_id || null;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return [...groups]
    .map(([id, messages]) => ({
      id,
      messages,
      title:
        messages.find((m) => m.role === "user")?.content || "Starší konverzace",
    }))
    .sort(
      (a, b) =>
        rows.indexOf(b.messages.at(-1)) - rows.indexOf(a.messages.at(-1)),
    );
}
