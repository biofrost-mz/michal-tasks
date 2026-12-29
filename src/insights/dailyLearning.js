import { historyTerms } from "../components/quickadd/czechHistory.js";
import {
  getPragueDateKey,
  shiftDateKey,
} from "../services/taskStatsService.js";

export function readLearning(raw) {
  return {
    enabled: raw?.enabled === true,
    accepted: Array.isArray(raw?.accepted)
      ? raw.accepted
          .filter(
            (x) =>
              typeof x?.id === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.date),
          )
          .slice(0, 100)
      : [],
  };
}

// A receipt is only for a confirmed daily suggestion on the original day.
// A skipped task, manual addition or edited destination is not an acceptance.
export function recordDailyChoice(learning, proposal, changes) {
  if (!learning.enabled || !proposal) return null;
  const ids = new Set(
    changes
      .filter(
        (c) =>
          c.date === proposal.date && proposal.keys.includes("task/" + c.id),
      )
      .map((c) => c.id),
  );
  if (!ids.size) return null;
  return {
    enabled: true,
    accepted: [
      ...[...ids].map((id) => ({ id, date: proposal.date })),
      ...learning.accepted.filter((x) => !ids.has(x.id)),
    ].slice(0, 100),
  };
}

const terms = (title) =>
  historyTerms(
    (title || "")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z]+/g, " "),
    (w) => w.length >= 4,
  ).phrases;

export function dailyProfile({
  learning,
  rows,
  tasks,
  events,
  plan,
  space,
  today,
}) {
  if (!learning?.enabled) return null;
  const start = shiftDateKey(today, -59);
  const recent = (day) => day && day >= start && day <= today;
  const allowed = new Set(
    rows.filter((r) => r.type === "task").map((r) => r.id),
  );
  const projects = new Map(
    rows
      .filter((r) => r.type === "project" && r.status === "active")
      .map((r) => [r.id, r.title]),
  );
  const accepted = new Set(
    learning.accepted
      .filter((x) => recent(x.date) && plan.dates[x.id]?.date === x.date)
      .map((x) => x.id),
  );
  const deferred = new Set();
  const scheduled = new Set();
  for (const event of events) {
    if (event.field !== "dates" || !recent(getPragueDateKey(event.occurred_at)))
      continue;
    const before = event.old_value?.date,
      after = event.new_value?.date;
    if (before || after) scheduled.add(event.item);
    if (before && after > before) deferred.add(event.item);
  }
  const stats = new Map(),
    phrases = new Map();
  const totals = { done: 0, accepted: 0, delayed: 0 };
  for (const t of tasks) {
    if (
      !allowed.has(t.id) ||
      (t.workspaceId && t.workspaceId !== space) ||
      t.status === "deleted" ||
      (t.projectId && !projects.has(t.projectId))
    )
      continue;
    const done =
      t.status === "done" &&
      recent(getPragueDateKey(t.completedAt)) &&
      (scheduled.has(t.id) || recent(plan.dates[t.id]?.date));
    const picked = accepted.has(t.id);
    const delayed = deferred.has(t.id) && t.status !== "done";
    if (!done && !picked && !delayed) continue;
    if (done) totals.done++;
    if (picked) totals.accepted++;
    if (delayed) totals.delayed++;
    if (t.projectId) {
      const stat = stats.get(t.projectId) || { success: 0, delayed: 0 };
      if (done || picked) stat.success++;
      if (delayed) stat.delayed++;
      stats.set(t.projectId, stat);
    }
    if (done)
      for (const phrase of terms(t.title))
        phrases.set(phrase, (phrases.get(phrase) || 0) + 1);
  }
  const strong = [...stats]
    .filter(([, s]) => s.success >= 3 && s.success > s.delayed)
    .sort((a, b) => b[1].success - a[1].success);
  return {
    totals,
    leaders: strong.slice(0, 3).map(([id]) => projects.get(id)),
    score(t) {
      const stat = stats.get(t.projectId);
      const count = [...terms(t.title)].reduce(
        (best, p) => Math.max(best, phrases.get(p) || 0),
        0,
      );
      const repeat = count >= 3;
      const active = stat?.success >= 3 && stat.success > stat.delayed;
      const oftenDelayed = stat?.delayed >= 3 && stat.delayed > stat.success;
      return {
        value: (repeat ? 2 : 0) + (active ? 1 : oftenDelayed ? -1 : 0),
        reason: repeat
          ? "Podobné úkoly za 60 dní · " + count + " hotovo"
          : active
            ? "Za 60 dní v projektu · " +
              stat.success +
              " hotových nebo přijatých"
            : "",
      };
    },
  };
}
