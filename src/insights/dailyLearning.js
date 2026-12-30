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

export function soleMember(app) {
  return app.workspaceMembers?.length === 1 &&
    app.workspaceMembers[0].userId === app.userId
    ? app.userId
    : null;
}

// A batch on one day is not evidence of a recurring habit.
function repeated(sample) {
  return sample?.count >= 3 && sample.days.size >= 2;
}
function add(samples, key, day) {
  const sample = samples.get(key) || { count: 0, days: new Set() };
  sample.count++;
  sample.days.add(day);
  samples.set(key, sample);
}
export function dailyProfile({
  soloUser,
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
  const deferred = new Map();
  const scheduled = new Set();
  for (const event of events) {
    if (event.field !== "dates" || !recent(getPragueDateKey(event.occurred_at)))
      continue;
    const before = event.old_value?.date,
      after = event.new_value?.date;
    if (before || after) scheduled.add(event.item);
    if (before && after > before && !deferred.has(event.item))
      deferred.set(event.item, getPragueDateKey(event.occurred_at));
  }
  const positive = new Map(),
    negative = new Map(),
    phrases = new Map();
  let outsidePlan = 0;
  const outsideDays = new Set();
  const totals = { done: 0, accepted: 0, delayed: 0 };
  for (const t of tasks) {
    if (
      !allowed.has(t.id) ||
      (t.workspaceId && t.workspaceId !== space) ||
      t.status === "deleted" ||
      (t.projectId && !projects.has(t.projectId))
    )
      continue;
    const day = getPragueDateKey(t.completedAt);
    const personal =
      soloUser &&
      t.workspaceId === space &&
      t.createdBy === soloUser &&
      (!t.assigneeUserId || t.assigneeUserId === soloUser);
    const planned = scheduled.has(t.id) || recent(plan.dates[t.id]?.date);
    const done =
      t.status === "done" &&
      recent(day) &&
      (planned || personal) &&
      getPragueDateKey(t.createdAt) &&
      +new Date(t.completedAt) > +new Date(t.createdAt);
    if (done && !planned) {
      outsidePlan++;
      outsideDays.add(day);
    }
    const picked = accepted.has(t.id);
    const delayed = deferred.has(t.id) && t.status !== "done";
    if (!done && !picked && !delayed) continue;
    if (done) totals.done++;
    if (picked) totals.accepted++;
    if (delayed) totals.delayed++;
    // Outside the Plan only repeated phrases qualify, never project popularity.
    if (t.projectId && (picked || (done && planned)))
      add(positive, t.projectId, picked ? plan.dates[t.id].date : day);
    if (t.projectId && delayed) add(negative, t.projectId, deferred.get(t.id));
    if (done) for (const phrase of terms(t.title)) add(phrases, phrase, day);
  }
  const stronger = (a, b) => repeated(a) && a.count > (b?.count || 0);
  const strong = [...positive]
    .filter(([id, s]) => stronger(s, negative.get(id)))
    .sort((a, b) => b[1].count - a[1].count);
  return {
    totals,
    outsidePlan,
    regularlyOutside:
      outsidePlan >= 3 &&
      outsideDays.size >= 2 &&
      outsidePlan >= totals.done * 0.75,
    hasPattern:
      strong.length > 0 ||
      [...phrases.values()].some(repeated) ||
      [...negative].some(([id, s]) => stronger(s, positive.get(id))),
    leaders: strong.slice(0, 3).map(([id]) => projects.get(id)),
    score(t) {
      const stat = positive.get(t.projectId),
        delay = negative.get(t.projectId);
      const count = [...terms(t.title)]
        .map((p) => phrases.get(p))
        .filter(repeated)
        .reduce((n, s) => Math.max(n, s.count), 0);
      const repeat = count >= 3;
      const active = stronger(stat, delay);
      const oftenDelayed = stronger(delay, stat);
      return {
        value: (repeat ? 2 : 0) + (active ? 1 : oftenDelayed ? -1 : 0),
        reason: repeat
          ? "Podobné úkoly za 60 dní · " + count + " hotovo"
          : active
            ? "Za 60 dní v projektu · " +
              stat.count +
              " hotových nebo přijatých"
            : "",
      };
    },
  };
}
