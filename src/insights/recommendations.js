import { getPragueDateKey } from "../services/taskStatsService.js";

export const DAY = 86400000;
export const kinds = {
  waiting: "Čekání na odpověď",
  ready: "Odblokované",
  doing: "Rozpracované",
  todo: "K řešení",
  next: "Další krok projektu",
  unlock: "Odblokují další práci",
};
export const kindFor = (t, ready = false, unlock = false) =>
  t.status === "waiting"
    ? "waiting"
    : ready
      ? "ready"
      : unlock
        ? "unlock"
        : t.status === "doing"
          ? "doing"
          : "todo";

// One observation per task in a rolling 24-hour window across all surfaces.
export function mergeRows(raw, updates, now = Date.now()) {
  const rows = (Array.isArray(raw) ? raw : [])
    .filter(
      (r) =>
        r &&
        typeof r.id === "string" &&
        Number.isFinite(r.at) &&
        r.at > now - 60 * DAY &&
        r.at <= now + 60000 &&
        Object.hasOwn(kinds, r.kind),
    )
    .map((r) => ({ ...r }));
  for (const event of updates) {
    const found = rows.find(
      (r) => r.id === event.id && Math.abs(event.at - r.at) < DAY,
    );
    if (found) {
      if (event.action) found[event.action] = true;
    } else
      rows.unshift({
        id: event.id,
        project: event.project || null,
        kind: event.kind,
        source: event.source,
        at: event.at,
        ...(event.action ? { [event.action]: true } : {}),
      });
  }
  return rows.sort((a, b) => b.at - a.at).slice(0, 600);
}

export function results(rows, tasks, events, now = Date.now()) {
  const current = new Map(
    tasks.filter((t) => t.status !== "deleted").map((t) => [t.id, t]),
  );
  const moves = events.filter(
    (e) =>
      e.field === "dates" &&
      e.new_value?.date >
        (e.old_value?.date || getPragueDateKey(e.occurred_at)),
  );
  return mergeRows(rows, [], now).flatMap((r) => {
    const task = current.get(r.id);
    if (!task) return [];
    const inside = (at) =>
      +new Date(at) >= r.at &&
      +new Date(at) < r.at + DAY &&
      +new Date(at) <= now;
    const done =
      r.kind !== "next" && task.status === "done" && inside(task.completedAt);
    const later =
      r.later || moves.some((e) => e.item === r.id && inside(e.occurred_at));
    const closed = now - r.at >= DAY;
    const ignored = closed && !r.open && !r.hide && !later && !done;
    return [{ ...r, done, later, closed, ignored }];
  });
}

export function summary(rows) {
  const count = (k) => rows.filter((r) => r[k]).length;
  return {
    total: rows.length,
    opened: count("open"),
    done: count("done"),
    later: count("later"),
    hidden: count("hide"),
    ignored: count("ignored"),
    reacted: rows.filter((r) => r.open || r.done).length,
  };
}
export function trends(rows, now = Date.now()) {
  return [0, 1].map((i) =>
    summary(
      rows.filter(
        (r) =>
          r.closed &&
          r.at > now - (15 + i * 14) * DAY &&
          r.at <= now - (1 + i * 14) * DAY,
      ),
    ),
  );
}

export function patterns(rows, now = Date.now()) {
  const closed = rows.filter((r) => r.closed);
  function group(key) {
    const groups = new Map();
    for (const r of closed) {
      if (!r[key]) continue;
      if (!groups.has(r[key])) groups.set(r[key], []);
      groups.get(r[key]).push(r);
    }
    return new Map(
      [...groups].flatMap(([id, items]) => {
        const days = new Set(items.map((r) => getPragueDateKey(r.at)));
        if (
          items.length < 4 ||
          days.size < 3 ||
          new Set(items.map((r) => r.id)).size < 2
        )
          return [];
        const stats = summary(items);
        const value =
          stats.reacted >= stats.total * 0.75
            ? 1
            : stats.ignored >= stats.total * 0.75
              ? -1
              : 0;
        return [[id, { ...stats, value }]];
      }),
    );
  }
  const projects = group("project"),
    types = group("kind");
  const recent = new Map();
  for (const r of closed) {
    if (!recent.has(r.id)) recent.set(r.id, []);
    recent.get(r.id).push(r);
  }
  const cooled = new Set();
  for (const [id, list] of recent) {
    list.sort((a, b) => b.at - a.at);
    if (
      list.length >= 2 &&
      list[0].at > now - 4 * DAY &&
      list.slice(0, 2).every((r) => r.ignored) &&
      !rows.some(
        (r) =>
          r.id === id && r.at > list[0].at && (r.open || r.done || r.later),
      )
    )
      cooled.add(id);
  }
  return {
    projects,
    types,
    cooled,
    score(id, project, kind) {
      if (cooled.has(id))
        return {
          value: -5,
          reason: "Dvě doporučení za sebou zůstala bez reakce.",
        };
      const p = projects.get(project)?.value || 0,
        k = types.get(kind)?.value || 0;
      const value = (p + k) * 0.35;
      const subject = p ? "tohoto projektu" : "tohoto typu";
      return {
        value,
        reason:
          value > 0
            ? "Často otevíráš nebo dokončuješ úkoly " + subject + "."
            : value < 0
              ? "Tipy z této skupiny často zůstávají bez reakce."
              : "",
      };
    },
  };
}
