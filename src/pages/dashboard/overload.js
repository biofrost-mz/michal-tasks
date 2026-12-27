import { available, priorityRank, seq } from "../plan/model.js";

import { bookedMinutes, budgetMinutes } from "./model.js";

// Each suggestion is a separate preview. Recompute the whole week after a move.
export function dayLoads(plan, tasks, doneToday, today, size = 7) {
  const days = seq(today, size).map((date, offset) => ({
    date, offset, limit: available(date, plan.capacity, plan.exceptions, plan.weekdays),
    used: 0, guessed: 0, open: [],
  }));
  const byDate = new Map(days.map((d) => [d.date, d]));
  for (const t of tasks) {
    if (t.status === "done") continue;
    const date = plan.dates[t.id]?.date || (t.inToday ? today : null);
    const d = byDate.get(date);
    if (!d) continue;
    d.used += budgetMinutes(t);
    if (!t.min) d.guessed++;
    d.open.push(t);
  }
  // Finished work consumes today's budget, never a future slot.
  days[0].used += bookedMinutes(doneToday);
  return days;
}

export function overloadedDays(plan, tasks, doneToday, today) {
  const days = dayLoads(plan, tasks, doneToday, today, 29);
  return days.slice(0, 7).filter((d) => d.open.length && d.used > d.limit).map((d) => {
    const excess = d.used - d.limit;
    const options = [];
    // Prefer postponement. If a deadline leaves no room, offer an earlier day.
    const targets = [...days.slice(d.offset + 1), ...days.slice(0, d.offset).reverse()];
    let movable = 0;
    for (const t of d.open) {
      const entry = plan.dates[t.id];
      if (!entry || entry.locked || entry.at != null || t.status !== "todo" || !t.min) continue;
      movable++;
      const target = targets.find((x) => (!t.due || x.date <= t.due) && x.limit - x.used >= t.min);
      if (target) options.push({ task: t, date: target.date, left: target.limit - target.used - t.min });
    }
    options.sort((a, b) =>
      Number(a.task.min < excess) - Number(b.task.min < excess) ||
      Number(!!a.task.starred) - Number(!!b.task.starred) ||
      priorityRank(b.task) - priorityRank(a.task) ||
      Math.abs(a.task.min - excess) - Math.abs(b.task.min - excess) ||
      a.task.id.localeCompare(b.task.id));
    return { ...d, excess, options, movable };
  });
}
