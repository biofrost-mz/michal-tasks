import { available, load, suggest, GUESS } from "./model.js";

// Count only moves to a later day, never a lock, an undo to an earlier date or a return to backlog.
export function postponements(events) {
  const counts = new Map();
  for (const { field, item, old_value: old, new_value: next } of events) {
    if (field === "dates" && old?.date && next?.date > old.date)
      counts.set(item, (counts.get(item) || 0) + 1);
  }
  return counts;
}

export function scheduleAdvice(tasks, pending, plan, days, today, history) {
  const { capacity, exceptions, weekdays } = plan;
  const counts = postponements(history);
  const booked = tasks.filter((t) => t.date).map((t) => ({ ...t, min: t.min || GUESS }));
  const candidates = pending.filter((t) => !t.date && !t.locked && t.s === 0);
  const proposed = suggest([...booked, ...candidates], days, capacity, exceptions, today, weekdays, counts);
  const included = new Set(proposed.map((t) => t.id));
  const groups = days.map((date) => {
    const limit = available(date, capacity, exceptions, weekdays);
    return {
      date, limit, booked: load(booked, date),
      estimated: tasks.filter((t) => t.date === date && !t.min).length,
      items: proposed.filter((t) => t.date === date),
    };
  }).filter((g) => g.items.length);
  const skipped = candidates.filter((t) => !included.has(t.id)).map((task) => ({
    task, reason: !task.min ? "Chybí odhad" : task.due && task.due < today ? "Po termínu"
      : task.due && task.due <= days.at(-1) ? "Do termínu se nevejde" : "V období není dost místa",
  }));
  return { groups, proposed, counts, skipped };
}
