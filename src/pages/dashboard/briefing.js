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
  personalize,
  cooled,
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
  const candidates = focus.filter((t) => !deferred.has(t.id));
  // Suppress only optional backlog tips. Never leave the user without a next step.
  const available = cooled?.size
    ? candidates.filter(
        (t) =>
          !cooled.has(t.id) ||
          t.status !== "todo" ||
          t.planDay ||
          t.locked ||
          t.starred ||
          t.priority === "high" ||
          t.due ||
          impact.get(t.id)?.blocks,
      )
    : candidates;
  const ordered = morning(
    available.length ? available : candidates,
    today,
    impact,
    personalize ? Infinity : 3,
  );
  const { picks, comparison } = personalPicks(
    ordered,
    personalize,
    impact,
    graph,
    today,
  );
  // An extra option never displaces a manual favourite or work in progress.
  const third = picks[2];
  const alternative =
    personalize &&
    complete &&
    historyReady &&
    third &&
    (third.status === "doing" || third.starred) &&
    !third.check &&
    !third.due &&
    !third.planDay &&
    !third.locked &&
    third.priority !== "high" &&
    !impact.get(third.id)?.blocks
      ? ordered
          .slice(3)
          .find(
            (t) =>
              !picks.includes(t) &&
              t.status === "todo" &&
              t.priority === "high" &&
              !t.planDay &&
              !t.locked &&
              !t.starred &&
              !t.due &&
              personalize(t, graph.ready.has(t.id)).outside,
          )
      : undefined;
  return {
    picks,
    comparison,
    alternative,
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

// Reorder only contiguous ties in the normal list. Never move a planned
// commitment, a follow-up, or a deadline to make room for a learned preference.
function personalPicks(ordered, score, impact, graph, today) {
  const original = ordered.slice(0, 3);
  if (!score) return { picks: original, comparison: null };
  const group = (t) =>
    t &&
    !t.planDay &&
    !t.locked &&
    !t.starred &&
    !t.check &&
    (!t.due || t.due > today) &&
    !impact.get(t.id)?.urgent
      ? JSON.stringify([
          t.status,
          t.priority,
          t.due || "",
          impact.get(t.id)?.unlocks,
        ])
      : null;
  const picks = [];
  const reasons = [];
  for (let i = 0; i < original.length;) {
    const key = group(ordered[i]);
    let end = i + 1;
    if (key) while (end < ordered.length && group(ordered[end]) === key) end++;
    if (end === i + 1) picks.push(ordered[i]);
    else {
      const batch = ordered
        .slice(i, end)
        .map((task) => ({
          task,
          ...score(
            task,
            graph.ready.has(task.id),
            impact.get(task.id)?.unlocks,
          ),
        }));
      const sorted = [...batch].sort((a, b) => b.value - a.value);
      for (let j = 0; j < sorted.length && picks.length < 3; j++) {
        const next = sorted[j],
          prev = batch[j];
        picks.push(next.task);
        if (next.value > prev.value) {
          const cause = next.value > 0 ? next : prev;
          reasons.push({ title: cause.task.title, reason: cause.reason });
        }
      }
    }
    i = end;
  }
  return { picks, comparison: reasons.length ? { original, reasons } : null };
}
