import { holiday } from "../../context/workCalendar.js";
import { available, shift, dt } from "../../pages/plan/model.js";

const DAY = 86400000;
export function inactive(task, now) {
  return (
    ["todo", "doing", "waiting"].includes(task.status) &&
    now - (task.updatedAt || task.createdAt) > 14 * DAY
  );
}
const days = (n) => `${n} ${n === 1 ? "den" : n < 5 ? "dny" : "dní"}`;
const OPEN = ["todo", "doing", "waiting"];
/** Proč úkol patří do revize; null = nepatří. Nové úkoly bez termínu mají týden klid. */
export function reviewReason(task, now, today) {
  if (!OPEN.includes(task.status)) return null;
  const age = Math.floor((now - (task.updatedAt || task.createdAt)) / DAY);
  if (task.dueDate && task.dueDate < today) return `${days((dt(today) - dt(task.dueDate)) / DAY)} po termínu`;
  if (task.status === "waiting" && age >= 7) return `Čeká ${days(age)}`;
  if (inactive(task, now)) return `${days(age)} beze změny`;
  if (!task.dueDate && age >= 7) return "Bez termínu";
  return null;
}
export function reviewRows(app, records, now, today) {
  const projects = new Map(app.projects.map((p) => [p.id, p]));
  return [...app.tasks, ...app.deletedTasks]
    .filter(
      (t) =>
        (!t.workspaceId || t.workspaceId === app.activeWorkspaceId) &&
        (records[t.id] || reviewReason(t, now, today)),
    )
    .map((t) => {
      // Rebuild the pre-decision view when history is reopened. Undo can
      // return this item to the current queue without reloading the workspace.
      const r = records[t.id];
      if (r)
        t = {
          ...t,
          status: r.status,
          dueDate: r.previous,
          subtasks:
            r.kind === "split"
              ? t.subtasks.filter((s) => !r.ids.includes(s.id))
              : t.subtasks,
        };
      const p = projects.get(t.projectId);
      return {
        id: t.id,
        title: t.title,
        source: t,
        project: p?.name || "Bez projektu",
        projectData: p,
        reason: reviewReason(t, now, today) || "",
        age: r?.age ?? Math.floor((now - (t.updatedAt || t.createdAt)) / DAY),
        minutes: t.estimateMinutes || 0,
        priority:
          { high: "Vysoká", medium: "Střední", low: "Nízká" }[t.priority] ||
          "Bez priority",
        body: t.description,
        status: t.status === "waiting" ? "wait" : t.status,
        due: t.dueDate ? (dt(t.dueDate) - dt(today)) / DAY : null,
      };
    });
}
export function forecast(tasks, schedule, today, limit) {
  const monday = 8 - (dt(today).getUTCDay() || 7);
  const items = tasks.flatMap((t) => {
    const planned = schedule.dates[t.id]?.date;
    const when = planned || (t.status !== "done" && t.dueDate);
    return when && t.status !== "deleted"
      ? [
          {
            id: t.id,
            title: t.title,
            minutes: t.estimateMinutes || 0,
            when,
            planned: !!planned,
          },
        ]
      : [];
  });
  function load(d, exclude) {
    const off = holiday(d) && schedule.exceptions[d]?.minutes == null;
    const booked = items.filter((t) => t.when === d && t.id !== exclude);
    const cap = off ? 0 : available(d, limit * 60, schedule.exceptions, schedule.weekdays);
    return {
      d,
      booked,
      minutes: booked.reduce((n, t) => n + t.minutes, 0),
      cap,
    };
  }
  const week = ["Po", "Út", "St", "Čt", "Pá"].map((name, i) => ({
    ...load(shift(today, monday + i)),
    name,
  }));
  return { week, load, limit, ideas: focusIdeas(tasks, week[4].d) };
}

export function matches(t, r) {
  if (!r || !t) return false;
  switch (r.kind) {
    case "trash":
      return t.status === "deleted";
    case "done":
      return t.status === "done";
    case "later":
      return t.dueDate === r.date;
    case "split":
      return (
        Array.isArray(r.ids) &&
        Array.isArray(r.steps) &&
        r.ids.length >= 2 &&
        r.steps.length === r.ids.length &&
        r.steps.every((v) => typeof v === "string") &&
        r.ids.every((id) => t.subtasks.some((s) => s.id === id))
      );
    case "keep":
      return true;
    default:
      return false;
  }
}
export function readLog(key, app, now) {
  try {
    const cache = JSON.parse(localStorage.getItem(key)) || {};
    const entries = [...app.tasks, ...app.deletedTasks].flatMap((t) => {
      const r = cache[t.id];
      if (
        !r ||
        !["todo", "doing", "waiting"].includes(r.status) ||
        !(r.at > now - 14 * DAY && r.at <= now) ||
        !matches(t, r)
      )
        return [];
      if (!["done", "trash"].includes(r.kind) && r.status !== t.status)
        return [];
      if (
        r.previous != null &&
        (typeof r.previous !== "string" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(r.previous))
      )
        return [];
      return [[t.id, r]];
    });
    return Object.fromEntries(entries);
  } catch {
    return {};
  }
}
export function reverse(t, r) {
  if (!matches(t, r)) return null;
  if (r.kind === "done" && !t.recurrence) return { status: r.status };
  if (r.kind === "later") return { dueDate: r.previous };
  if (r.kind === "split") {
    const added = t.subtasks.filter((s) => r.ids.includes(s.id));
    if (
      added.some(
        (s) =>
          s.done || s.pinnedNext || s.text !== r.steps[r.ids.indexOf(s.id)],
      )
    )
      return null;
    return { subtasks: t.subtasks.filter((s) => !r.ids.includes(s.id)) };
  }
  return null;
}

export function duplicateSteps(subtasks, lines) {
  const seen = new Set(
    subtasks.map((s) => (s.text || "").trim().toLowerCase()),
  );
  for (const line of lines) {
    const name = line.trim().toLowerCase();
    if (seen.has(name)) return true;
    seen.add(name);
  }
  return false;
}

// A read-only shortlist. Never replace the user's starred tasks.
export function focusIdeas(tasks, end) {
  const score = { high: 3, medium: 2, low: 1 };
  return tasks
    .filter(
      (t) =>
        ["todo", "doing", "waiting"].includes(t.status) &&
        (t.starred ||
          t.status === "doing" ||
          t.status === "waiting" ||
          t.priority === "high" ||
          (t.dueDate && t.dueDate <= end)),
    )
    .sort(
      (a, b) =>
        Number(!!b.starred) - Number(!!a.starred) ||
        Number(!!b.dueDate && b.dueDate <= end) -
          Number(!!a.dueDate && a.dueDate <= end) ||
        (score[b.priority] || 0) - (score[a.priority] || 0) ||
        (a.dueDate || "z").localeCompare(b.dueDate || "z") ||
        a.id.localeCompare(b.id),
    )
    .slice(0, 3)
    .map((t) => {
      const open = t.subtasks.filter((s) => !s.done);
      const step = open.find((s) => s.pinnedNext) || open[0];
      const next =
        t.status === "waiting"
          ? t.waitingFor
            ? "Připomenout se · " + t.waitingFor
            : "Ověřit, na čem se čeká"
          : step?.text || "Určit první krok";
      return { id: t.id, title: t.title, next };
    });
}
