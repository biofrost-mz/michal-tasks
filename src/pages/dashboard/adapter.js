import {
  getPragueDateKey,
  getTaskCompletionTimestamp,
} from "../../services/taskStatsService.js";
import {
  stripNotePlainText,
  getNoteProjectIds,
} from "../../services/noteRelationsService.js";
import { widgets } from "./model.js";
import { fold } from "./catalog.mjs";
import { uuid4 } from "../../utils.js";

export { dashboardKey as preferenceKey } from "../../sync/keys.js";
export function preferences(key, name) {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(key));
  } catch {
    /* optional */
  }
  const known = Object.keys(widgets);
  const valid = (arr) =>
    Array.isArray(arr) ? arr.filter((k) => known.includes(k)) : [];
  return {
    name: typeof saved?.name === "string" ? saved.name.slice(0, 24) : name,
    widgets: [...new Set([...valid(saved?.widgets), ...known])],
    hidden: valid(saved?.hidden),
    sort: saved?.sort || "Výchozí",
    group: saved?.group || "Stav",
    focus: saved?.focus,
    session: saved?.session,
    timer: saved?.timer,
    classic: !!saved?.classic,
    compact: !!saved?.compact,
    simple: !!saved?.simple,
    noPattern: !!saved?.noPattern,
    hideStats: !!saved?.hideStats,
    hideWeek: !!saved?.hideWeek,
    hideAI: !!saved?.hideAI,
    showMobileStats: !!saved?.showMobileStats,
    skipped: saved?.skipped || {},
    archivedOverview: saved?.archivedOverview || {},
    customized: !!saved?.customized,
    tried: !!saved?.tried,
  };
}
export function taskRows(tasks, tags, dates, skipped, today, space) {
  const byId = new Map(tags.map((t) => [t.id, t.name]));
  return tasks
    .filter(
      (t) =>
        t.status !== "deleted" && (!t.workspaceId || t.workspaceId === space),
    )
    .map((t) => ({
      id: t.id,
      status: t.status,
      title: t.title,
      desc: t.description || "",
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
      completedAt: getTaskCompletionTimestamp(t),
      p: t.projectId || 0,
      due: t.dueDate || "",
      priority: t.priority || "none",
      min: t.estimateMinutes || 0,
      planDay: dates[t.id]?.date,
      inToday: dates[t.id]?.date
        ? dates[t.id].date === today
        : t.dueDate === today && skipped[t.id] !== today,
      locked: dates[t.id]?.locked,
      skipDay: skipped[t.id],
      overdue: !!t.dueDate && t.dueDate < today && t.status !== "done",
      phases: t.phases || [],
      steps: (t.subtasks || []).map((s) => ({ ...s, title: s.text })),
      waitingFor: t.waitingFor,
      waitingContext: t.waitingContext,
      recurrence: t.recurrence,
      starred: !!t.starred,
      tags: (t.tagIds || []).map((id) => byId.get(id)).filter(Boolean),
    }));
}
export function noteRows(notes, space) {
  return notes
    .filter(
      (n) =>
        !n.archived &&
        n.status !== "deleted" &&
        (!n.workspaceId || n.workspaceId === space),
    )
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((n) => ({
      id: n.id,
      icon: n.icon,
      title: n.title || "Bez názvu",
      body: stripNotePlainText(n.content || ""),
      p: getNoteProjectIds(n)[0] || 0,
      date: getPragueDateKey(n.updatedAt || n.createdAt),
    }));
}
// Translate only explicitly edited fields. Preserve identifiers, pinned steps and existing dates.
export function taskPatch(change, previous, tags) {
  const out = {};
  for (const [from, to] of Object.entries({
    title: "title",
    status: "status",
    desc: "description",
    p: "projectId",
    priority: "priority",
    due: "dueDate",
    min: "estimateMinutes",
    starred: "starred",
    waitingFor: "waitingFor",
    remindAt: "remindAt",
    assigneeUserId: "assigneeUserId",
  })) {
    if (
      !Object.hasOwn(change, from) ||
      (previous && previous[from] === change[from])
    )
      continue;
    const v = change[from];
    out[to] =
      from === "min"
        ? Number(v) || null
        : from === "priority" && v === "none"
          ? null
          : from === "desc"
            ? v
            : v || (v === false ? false : null);
  }
  if (
    change.steps &&
    JSON.stringify(change.steps) !== JSON.stringify(previous?.steps)
  ) {
    out.subtasks = change.steps.map(({ title, ...s }) => ({
      ...s,
      id: s.id || uuid4(),
      text: title,
      ...(!s.done && previous?.steps.some((old) => old.id === s.id && old.done)
        ? { pinnedNext: false }
        : {}),
    }));
  }
  if (
    change.tags &&
    JSON.stringify(change.tags) !== JSON.stringify(previous?.tags)
  ) {
    out.tagIds = [
      ...new Set(
        change.tags.map((name) => {
          const match =
            tags.find((t) => t.name === name) ||
            tags.find((t) => fold(t.name) === fold(name));
          if (!match) throw Error("Štítek už není dostupný. Vyber jej znovu.");
          return match.id;
        }),
      ),
    ];
  }
  return out;
}
export function planChanges(items, previous, today) {
  const byId = new Map(previous.map((t) => [t.id, t]));
  const changes = [],
    skipped = {};
  for (const t of items) {
    const old = byId.get(t.id);
    if (!old) continue;
    if (t.skipDay === today) skipped[t.id] = today;
    if (old.planDay === t.planDay || (!old.planDay && !t.planDay)) continue;
    if (old.locked) throw Error("Den úkolu je zamčený. Odemkni ho v Plánu.");
    changes.push({ id: t.id, date: t.planDay });
  }
  return { changes, skipped };
}
