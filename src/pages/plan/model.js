export const dt = (d) => new Date(d + "T12:00Z");
export const shift = (d, n) =>
  new Date(+dt(d) + 86400000 * n).toISOString().slice(0, 10);
export const weekend = (d) => [0, 6].includes(dt(d).getUTCDay());
export const fmt = (d, opts = { day: "numeric", month: "numeric" }) =>
  dt(d).toLocaleDateString("cs-CZ", { ...opts, timeZone: "UTC" });
export const time = (m) =>
  m === 0
    ? "0 min"
    : [
        m >= 60 ? Math.floor(m / 60) + " h" : "",
        m % 60 ? (m % 60) + " min" : "",
      ]
        .filter(Boolean)
        .join(" ");
// Český tvar podle počtu: 1 úkol, 2 úkoly, 5 úkolů.
export const plural = (n, one, few, many) =>
  n + " " + (n === 1 ? one : n > 1 && n < 5 ? few : many);
export const tasksCount = (n) => plural(n, "úkol", "úkoly", "úkolů");
export const seq = (d, n) => Array.from({ length: n }, (_, j) => shift(d, j));
export const load = (tasks, d) =>
  tasks.reduce((a, t) => a + (t.date === d ? t.min : 0), 0);
export const defaultWeekdays = [1, 2, 3, 4, 5];
export function available(
  d,
  capacity,
  exceptions = {},
  weekdays = defaultWeekdays,
) {
  const { minutes, block = 0 } = exceptions[d] || {};
  return Math.max(
    0,
    (minutes ?? (weekdays.includes(dt(d).getUTCDay()) ? capacity : 0)) - block,
  );
}
export const priorityRank = (t) =>
  ({ high: 0, medium: 1, low: 2 })[t.priority] ?? 3;
export function suggest(
  tasks,
  days,
  capacity,
  exceptions,
  today,
  weekdays = defaultWeekdays,
  postponed = new Map(),
) {
  const result = [],
    remaining = new Map(
      days.map((d) => [
        d,
        available(d, capacity, exceptions, weekdays) - load(tasks, d),
      ]),
    );
  for (const t of tasks
    .filter((t) => !t.date && t.s === 0 && t.min > 0 && !t.locked)
    .sort(
      (a, b) =>
        (a.due || "z").localeCompare(b.due || "z") ||
        priorityRank(a) - priorityRank(b) ||
        (postponed.get(b.id) || 0) - (postponed.get(a.id) || 0) ||
        a.id.localeCompare(b.id),
    )) {
    const date = days.find(
      (d) => d >= today && (!t.due || d <= t.due) && t.min <= remaining.get(d),
    );
    if (date) {
      result.push({ ...t, date });
      remaining.set(date, remaining.get(date) - t.min);
    }
  }
  return result;
}

export function balance(
  tasks,
  days,
  capacity,
  exceptions,
  pid,
  today,
  weekdays = defaultWeekdays,
) {
  const free = new Map(
    days.map((d) => [
      d,
      available(d, capacity, exceptions, weekdays) - load(tasks, d),
    ]),
  );
  const result = [];
  for (const d of days) {
    if (d < today || free.get(d) >= 0) continue;
    const options = tasks
      .filter(
        (t) =>
          t.date === d &&
          t.s === 0 &&
          t.min > 0 &&
          !t.locked &&
          (pid === -1 || pid === t.p),
      )
      .sort((a, b) => a.min - b.min || a.id.localeCompare(b.id));
    while (free.get(d) < 0 && options.length) {
      const best = options.findIndex((t) => t.min >= -free.get(d));
      const [t] = options.splice(best < 0 ? options.length - 1 : best, 1);
      const target = days
        .filter(
          (x) => x >= today && (!t.due || x <= t.due) && free.get(x) >= t.min,
        )
        .sort((a, b) => Math.abs(dt(a) - dt(d)) - Math.abs(dt(b) - dt(d)))[0];
      if (!target) {
        const swap = tasks
          .filter(
            (v) =>
              v.date !== d &&
              v.date >= today &&
              free.has(v.date) &&
              free.get(v.date) >= 0 &&
              v.s === 0 &&
              v.min > 0 &&
              !v.locked &&
              (pid === -1 || pid === v.p) &&
              (!t.due || v.date <= t.due) &&
              (!v.due || d <= v.due) &&
              !result.some((r) => r.id === v.id) &&
              free.get(d) + t.min >= v.min &&
              free.get(v.date) + v.min >= t.min,
          )
          .sort(
            (a, b) =>
              Math.abs(dt(a.date) - dt(d)) - Math.abs(dt(b.date) - dt(d)) ||
              b.min - a.min,
          )[0];
        if (swap) {
          free.set(d, free.get(d) + t.min - swap.min);
          free.set(swap.date, free.get(swap.date) + swap.min - t.min);
          result.push({ ...t, date: swap.date }, { ...swap, date: d });
        }
        continue;
      }
      free.set(d, free.get(d) + t.min);
      free.set(target, free.get(target) - t.min);
      result.push({ ...t, date: target });
    }
  }
  return result;
}

/* ---------- Časová osa dne ---------- */
// Úkol bez odhadu zabere na ose půl hodiny, do kapacity se dál nepočítá.
export const GUESS = 30;
export const clock = (m) =>
  Math.floor((m % 1440) / 60) + ":" + String(m % 60).padStart(2, "0");
// Pořadí určené ručně má přednost, potom rozdělané, vysoká priorita a nejbližší termín.
// Stejně řadí Moje úkoly, aby „Na řadě“ a časy vyšly na obou stránkách stejně.
export const byDayOrder = (a, b) =>
  (a.order ?? 1e6) - (b.order ?? 1e6) ||
  (b.s === 1) - (a.s === 1) ||
  (b.priority === "high") - (a.priority === "high") ||
  (a.due || "z").localeCompare(b.due || "z") ||
  priorityRank(a) - priorityRank(b) ||
  a.id.localeCompare(b.id);
// Úkoly s pevným začátkem stojí, ostatní je v daném pořadí obtečou. now = minuty od půlnoci u dneška.
export function dayFlow(tasks, start, now = 0) {
  const open = tasks.filter((t) => t.s !== 3);
  const size = (t) => t.min || GUESS;
  const rows = [];
  let last = 0;
  const fixed = open
    .filter((t) => t.at != null)
    .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  for (const t of fixed) {
    const to = t.at + size(t);
    rows.push({ ...t, from: t.at, to, guess: !t.min, clash: t.at < last });
    last = Math.max(last, to);
  }
  const busy = [...rows];
  let from = Math.max(start, Math.ceil(now / 5) * 5);
  for (const t of open.filter((x) => x.at == null).sort(byDayOrder)) {
    for (const b of busy)
      if (from < b.to && from + size(t) > b.from) from = b.to;
    rows.push({ ...t, from, to: from + size(t), guess: !t.min, clash: false });
    from += size(t);
  }
  rows.sort((a, b) => a.from - b.from || a.to - b.to);
  return { rows, end: rows.length ? Math.max(...rows.map((t) => t.to)) : null };
}
// Vloží úkol do dne před jiný úkol (null = na konec) a přečísluje pořadí dne.
export function placeInDay(list, t, date, beforeId) {
  const rest = list.filter((x) => x.id !== t.id);
  const i = rest.findIndex((x) => x.id === beforeId);
  rest.splice(i < 0 ? rest.length : i, 0, { ...t, date });
  return rest.map((x, order) => ({ ...x, order }));
}

/* ---------- Nedokončené z minula ---------- */
export const carried = (tasks, today) =>
  tasks.filter((t) => t.date && t.date < today && t.s !== 3);
// Rozloží je do volné kapacity. Co se nevejde nebo nemá odhad, zůstane na prvním dni.
export function spread(tasks, days, capacity, exceptions, today, weekdays = defaultWeekdays) {
  const old = carried(tasks, today).map((t) => ({ ...t, locked: false, at: undefined, order: undefined }));
  const free = new Map(days.map((d) => [d, available(d, capacity, exceptions, weekdays) - load(tasks, d)]));
  return old
    .sort((a, b) => (a.due || "z").localeCompare(b.due || "z") || (b.s === 1) - (a.s === 1) || priorityRank(a) - priorityRank(b))
    .map((t) => {
      const date = (t.min && days.find((d) => (!t.due || t.due < today || d <= t.due) && free.get(d) >= t.min)) || days[0];
      free.set(date, free.get(date) - t.min);
      return { ...t, date };
    });
}

export function nextFreeDay(plan, tasks, task, today) {
  const booked = tasks
    .filter((entry) => entry.id !== task.id)
    .map((entry) => ({ date: plan.dates[entry.id]?.date, min: entry.min }));
  // Like the daily timeline, allow 30 minutes when the task has no estimate.
  const required = task.min || GUESS;
  return seq(shift(today, 1), 28).find((date) =>
    available(date, plan.capacity, plan.exceptions, plan.weekdays) - load(booked, date) >= required,
  ) || null;
}

export function assign(plan, changes) {
  const dates = { ...plan.dates };
  for (const t of changes) {
    if (t.date) {
      dates[t.id] = { date: t.date, locked: !!t.locked };
      if (t.at != null) dates[t.id].at = t.at;
      if (t.order != null) dates[t.id].order = t.order;
    }
    else delete dates[t.id];
  }
  return { ...plan, dates };
}
export function normalizePlan(value) {
  const valid = (d) =>
    typeof d === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    Number.isFinite(+dt(d)) &&
    shift(d, 0) === d;
  const exceptions = {},
    dates = {};
  for (const [d, day] of Object.entries(value?.exceptions || {})) {
    if (!valid(d) || !day) continue;
    const minutes =
      Number.isInteger(day.minutes) && day.minutes >= 0 && day.minutes <= 720
        ? day.minutes
        : undefined;
    exceptions[d] = {
      minutes,
      block: Number.isInteger(day.block)
        ? Math.max(0, Math.min(day.block, minutes ?? 720))
        : 0,
      reason: typeof day.reason === "string" ? day.reason.slice(0, 60) : "",
    };
  }
  for (const [id, t] of Object.entries(value?.dates || {})) {
    if (!valid(t?.date)) continue;
    dates[id] = { date: t.date, locked: t.locked === true };
    if (Number.isInteger(t.at) && t.at >= 0 && t.at < 1440) dates[id].at = t.at;
    if (Number.isInteger(t.order) && t.order >= 0) dates[id].order = t.order;
  }
  const capacity =
    Number.isInteger(value?.capacity) &&
    value.capacity >= 60 &&
    value.capacity <= 600
      ? value.capacity
      : 360;
  const weekdays = Array.isArray(value?.weekdays)
    ? [
        ...new Set(
          value.weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
        ),
      ]
    : defaultWeekdays;
  const start =
    Number.isInteger(value?.start) && value.start >= 0 && value.start <= 1200
      ? value.start
      : 480;
  return { capacity, exceptions, dates, weekdays, start };
}
