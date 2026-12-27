import { GUESS } from "../plan/model.js";
import {
  getPragueDateKey,
  shiftDateKey,
} from "../../services/taskStatsService.js";
import { parseSmartTaskInput } from "../../utils/naturalDate.js";
export const day = (n = 0) => shiftDateKey(getPragueDateKey(Date.now()), n);
export const fmt = (d, opts = { day: "numeric", month: "numeric" }) =>
  new Date(d + "T12:00Z").toLocaleDateString("cs-CZ", {
    ...opts,
    timeZone: "Europe/Prague",
  });
export const when = (d) =>
  !d
    ? "Bez termínu"
    : d === day()
      ? "Dnes"
      : d === day(1)
        ? "Zítra"
        : d === day(-1)
          ? "Včera"
          : fmt(d);
export const duration = (m) =>
  m >= 60
    ? Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : "")
    : m + " min";
export const labels = {
  todo: "K řešení",
  doing: "Rozpracováno",
  waiting: "Čekám",
  done: "Hotovo",
};
export const priorities = {
  high: "Vysoká",
  medium: "Střední",
  low: "Nízká",
  none: "Bez priority",
};
export function parse(text, projects, options = []) {
  const v = parseSmartTaskInput(text.replace(/\bdnes\b/gi, "dneska"), {
    projects,
    tags: options,
  });
  return {
    title: v.title || text.trim(),
    status: "todo",
    p: v.projectId || 0,
    priority: v.priority || "none",
    due: v.dueDate || "",
    tags: v.tagNames,
    remindAt: v.remindAt,
    remind: v.remindLabel || "",
    min: 30,
    steps: [],
    createdAt: Date.now(),
  };
}
export function score(t) {
  return (
    (t.overdue ? 100 : 0) +
    (t.priority === "high" ? 40 : 0) +
    (t.status === "doing" ? 20 : 0) +
    (t.starred ? 15 : 0) +
    (t.steps.length ? 5 : 0)
  );
}
export const widgets = {
  focus: "Hlavní úkol",
  status: "Stav úkolů",
  calendar: "Kalendář",
  activity: "Aktivita",
  projects: "Projekty",
  notes: "Nedávné poznámky",
};

// Only budget a placeholder for open work. Never write the guess to the task.
export const budgetMinutes = (t) => t.min || (t.status === "done" ? 0 : GUESS);
export const bookedMinutes = (tasks) => tasks.reduce((sum, t) => sum + budgetMinutes(t), 0);

// Do not move a planned task or assume an unknown estimate fits without explicit selection.
export function initialPicks(suggestions, committed, capacity) {
  let remaining = capacity - bookedMinutes(committed);
  const ids = [];
  for (const t of suggestions) {
    if (ids.length === 3) break;
    if (!t.inToday) {
      if (
        t.locked ||
        t.planDay ||
        t.status === "waiting" ||
        !t.min ||
        t.min > remaining
      )
        continue;
      remaining -= t.min;
    }
    ids.push(t.id);
  }
  return ids;
}

// Automatic suggestions leave explicitly scheduled, skipped and locked work alone.
export function eligibleDayAddition(task, selectedIds, today) {
  return (
    !task.locked &&
    !selectedIds.includes(task.id) &&
    !task.planDay &&
    task.skipDay !== today &&
    !["waiting", "done", "deleted"].includes(task.status)
  );
}

export function fillDayCapacity(active, selectedIds, free, today) {
  let remaining = Math.max(0, free);
  const additions = [];
  for (const task of active
    .filter((t) => eligibleDayAddition(t, selectedIds, today) && t.min > 0)
    .sort((a, b) => score(b) - score(a))) {
    if (task.min <= remaining) {
      additions.push(task.id);
      remaining -= task.min;
    }
  }
  return { additions, remaining };
}
