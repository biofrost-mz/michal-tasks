import { checkOn } from "../../communication/review.js";
import { shiftDateKey } from "../../services/taskStatsService.js";
import { postponements } from "../plan/scheduleAdvice.js";
import { morning } from "./advice.js";

// The caller supplies only active projects and tasks from the current space.
export function briefing({
  tasks,
  graph,
  today,
  events,
  risks,
  visible,
  canMove,
  historyReady,
}) {
  const counts = postponements(events);
  const tomorrow = shiftDateKey(today, 1);
  const complete = graph.loaded && !graph.error;
  const eligible = tasks.filter(
    (t) =>
      visible(t.id) &&
      t.skipDay !== today &&
      !graph.blocked.has(t.id) &&
      (!t.planDay || t.planDay <= today),
  );
  const ids = new Set(tasks.map((t) => t.id));
  const impact = new Map();
  for (const t of eligible) {
    const dependents = (graph.after.get(t.id) || []).filter(
      (x) => x.status !== "done" && x.status !== "deleted",
    );
    const released = dependents.filter(
      (x) =>
        ids.has(x.id) &&
        (graph.before.get(x.id) || []).every(
          (p) => p.id === t.id || p.status === "done",
        ),
    );
    impact.set(t.id, {
      blocks: dependents.length,
      unlocks: released.length,
      urgent: released.some((x) => x.dueDate && x.dueDate <= tomorrow),
    });
  }
  const later = [],
    focus = [];
  for (const t of eligible) {
    const link = impact.get(t.id);
    const check = checkOn(t);
    if (t.status === "waiting") {
      if (check && check <= today) focus.push({ ...t, check });
      continue;
    }
    if (!["doing", "todo"].includes(t.status)) continue;
    if (
      canMove &&
      complete &&
      historyReady &&
      t.status === "todo" &&
      t.planDay &&
      t.planDay <= today &&
      !t.locked &&
      !t.starred &&
      t.priority !== "high" &&
      !link.blocks &&
      (!t.due || t.due > shiftDateKey(today, 3)) &&
      !(counts.get(t.id) >= 2)
    ) {
      later.push(t);
    }
    focus.push(t);
  }
  // Only offer relief when there is competing work. Keep at least one concrete next step.
  const deferred = new Set(
    later
      .sort(
        (a, b) =>
          Number(b.priority === "low") - Number(a.priority === "low") ||
          (b.due || "z").localeCompare(a.due || "z") ||
          a.id.localeCompare(b.id),
      )
      .slice(
        0,
        Math.min(
          3,
          Math.max(
            0,
            focus.filter(
              (t) =>
                t.planDay ||
                t.check ||
                (t.due && t.due <= today) ||
                t.status === "doing",
            ).length - 3,
          ),
        ),
      )
      .map((t) => t.id),
  );
  const picks = morning(
    focus.filter((t) => !deferred.has(t.id)),
    today,
    impact,
  );
  return {
    picks,
    impact,
    later: later.filter((t) => deferred.has(t.id)),
    stalled: risks.filter((r) => r.stale),
  };
}

export function changesSince(tasks, since) {
  if (!Number.isFinite(since) || since <= 0) return [];
  return tasks
    .flatMap((task) => {
      const reply = Math.max(
        0,
        ...(task.phases || [])
          .filter((p) => p.reply)
          .map((p) => Number(p.date) || 0),
      );
      const at = Math.max(
        reply,
        task.updatedAt || 0,
        task.createdAt || 0,
        task.completedAt || 0,
      );
      if (at <= since) return [];
      const label =
        task.status === "done" && task.completedAt > since
          ? "Dokončeno"
          : reply > since
            ? "Nová odpověď"
            : task.createdAt > since
              ? "Nový úkol"
              : "Upraveno";
      return [
        {
          task,
          label,
          at,
          communication: reply > since && task.status !== "done",
        },
      ];
    })
    .sort((a, b) => b.at - a.at || a.task.id.localeCompare(b.task.id));
}
