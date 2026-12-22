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

export function assign(plan, changes) {
  const dates = { ...plan.dates };
  for (const t of changes) {
    if (t.date) dates[t.id] = { date: t.date, locked: !!t.locked };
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
    if (valid(t?.date)) dates[id] = { date: t.date, locked: t.locked === true };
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
  return { capacity, exceptions, dates, weekdays };
}
