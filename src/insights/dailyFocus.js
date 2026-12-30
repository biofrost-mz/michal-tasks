import { kindFor } from "./recommendations.js";
import { checkOn } from "../communication/review.js";
import {
  available,
  byDayOrder,
  GUESS,
  priorityRank,
  tasksCount,
} from "../pages/plan/model.js";
import { dailyProfile } from "./dailyLearning.js";
import { projectBrief, shortDate } from "../pages/projects/projectBrief.js";
import { weekContacts } from "../pages/projects/weekContacts.js";
import { postponements } from "../pages/plan/scheduleAdvice.js";

// The assistant's allowed sources are the upper bound, including for linked tasks.
export function dailyFocus({
  feedback,
  soloUser,
  rows,
  tasks,
  entries,
  space,
  graph,
  events,
  plan,
  learning,
  today,
}) {
  const profile = dailyProfile({
    soloUser,
    learning,
    rows,
    tasks,
    events,
    plan,
    space,
    today,
  });
  const { dates, capacity, exceptions, weekdays } = plan;
  const limit = available(today, capacity, exceptions, weekdays);
  // Reserve the entire local plan, including work already completed today.
  // Excluded items affect only free space, never titles or assistant sources.
  const size = (t) => t.estimateMinutes || GUESS;
  let free = limit;
  for (const t of tasks) {
    if (
      (!t.workspaceId || t.workspaceId === space) &&
      t.status !== "deleted" &&
      dates[t.id]?.date === today
    )
      free -= size(t);
  }
  const sources = new Map(
    rows.filter((r) => r.type === "task").map((r) => [r.id, r]),
  );
  const projects = new Map(
    rows
      .filter((r) => r.type === "project" && r.status === "active")
      .map((r) => [r.id, r.title]),
  );
  const groups = new Map(),
    visible = new Map();
  for (const t of tasks) {
    if (
      !sources.has(t.id) ||
      (t.workspaceId && t.workspaceId !== space) ||
      ["done", "deleted"].includes(t.status) ||
      (t.projectId && !projects.has(t.projectId))
    )
      continue;
    visible.set(t.id, t);
    if (!groups.has(t.projectId)) groups.set(t.projectId, []);
    groups.get(t.projectId).push(t);
  }
  const moves = postponements(events);
  const follow = new Map(),
    risks = new Map(),
    unlock = new Map();
  const before = new Map();
  for (const t of visible.values()) {
    const parents = (graph.before.get(t.id) || []).filter((p) =>
      visible.has(p.id),
    );
    before.set(t.id, parents);
  }
  // Follow chains across active projects, never through an excluded task.
  const queue = [...visible.values()].filter(
    (t) => dates[t.id]?.date === today || (t.dueDate && t.dueDate <= today),
  );
  const seen = new Set(queue.map((t) => t.id));
  for (const t of queue) {
    for (const p of before.get(t.id)) {
      if (!unlock.has(p.id)) unlock.set(p.id, new Set());
      unlock.get(p.id).add(t.id);
      if (!seen.has(p.id)) {
        seen.add(p.id);
        queue.push(p);
      }
    }
  }
  for (const [id, items] of groups) {
    if (
      !items.some(
        (t) =>
          t.status === "waiting" ||
          graph.blocked.has(t.id) ||
          moves.get(t.id) >= 2,
      )
    )
      continue;
    const { week } = projectBrief(
      { id, status: "active", workspaceId: space },
      items,
      today,
      moves,
      { before, blocked: graph.blocked },
    );
    for (const row of weekContacts(week.followUps, entries, space))
      follow.set(row.task.id, row.details.join(" · "));
    for (const row of week.forecast)
      risks.set(row.task.id, row.details.join(" · "));
  }
  const focus = [],
    reminders = [],
    watch = [];
  for (const t of visible.values()) {
    const slot = dates[t.id],
      planned = slot?.date === today;
    const due = t.dueDate && t.dueDate <= today;
    const deadline = due
      ? t.dueDate === today
        ? "Termín dnes"
        : "Po termínu od " + shortDate(t.dueDate)
      : "";
    const linked = [...(unlock.get(t.id) || [])];
    const released = linked.filter(
      (id) =>
        !(graph.before.get(id) || []).some(
          (p) => p.id !== t.id && !["done", "deleted"].includes(p.status),
        ),
    );
    const impact =
      released.length > 1
        ? "Odblokuje " + tasksCount(released.length)
        : released.length === 1
          ? "Odblokuje „" + sources.get(released[0]).title + "“"
          : linked.length
            ? "Jeden z předpokladů pro „" + sources.get(linked[0]).title + "“"
            : "";
    const unlocks = linked.length > 0;
    const item = {
      row: sources.get(t.id),
      impact: released.length,
      project: projects.get(t.projectId),
      planned,
      order: planned ? slot?.order : undefined,
      rank: planned
        ? 0
        : unlocks
          ? 1
          : due
            ? 2
            : t.status === "doing"
              ? 3
              : t.priority === "high"
                ? 4
                : moves.get(t.id) >= 2
                  ? 5
                  : 6,
    };
    if (t.status === "waiting" && (checkOn(t) ? checkOn(t) <= today : follow.has(t.id) || planned || unlocks)) {
      reminders.push({
        ...item,
        reason: follow.get(t.id) || t.waitingFor || "Ověřit odpověď",
      });
    } else if (
      graph.blocked.has(t.id) ||
      t.status === "waiting" ||
      (!planned && (slot?.locked || slot?.date > today))
    ) {
      if (planned || due || unlocks || risks.has(t.id))
        watch.push({
          ...item,
          reason:
            risks.get(t.id) ||
            [
              deadline,
              graph.blocked.has(t.id)
                ? "Čeká na předchozí úkol"
                : slot?.locked
                  ? "Uzamčeno v Plánu"
                  : "V Plánu až " + shortDate(slot?.date),
            ]
              .filter(Boolean)
              .join(" · "),
        });
    } else {
      const reason = [
        planned ? "Dnes v Plánu" : "",
        deadline,
        !planned && slot?.date && slot.date < today
          ? "V Plánu od " + shortDate(slot.date)
          : "",
        impact,
        moves.get(t.id) >= 2 ? "Odloženo " + moves.get(t.id) + "×" : "",
      ]
        .filter(Boolean)
        .join(" · ");
      focus.push({
        ...item,
        reason:
          reason ||
          (t.status === "doing"
            ? "Rozpracováno"
            : t.priority === "high"
              ? "Vysoká priorita"
              : t.dueDate
                ? "Termín " + shortDate(t.dueDate)
                : "Ze zásobníku"),
      });
    }
  }
  const ordered = (item) => ({
    ...item.row,
    order: item.order,
    s: item.row.status === "doing" ? 1 : 0,
  });
  const sort = (a, b) =>
    a.rank - b.rank ||
    (a.planned ? byDayOrder(ordered(a), ordered(b)) : 0) ||
    b.impact - a.impact ||
    (a.row.due || "z").localeCompare(b.row.due || "z") ||
    Number(b.row.priority === "high") - Number(a.row.priority === "high") ||
    String(a.row.id).localeCompare(String(b.row.id));
  // Personal preferences are only a tie-breaker for otherwise equivalent tips.
  const signals = new Map();
  if (profile && (profile.hasPattern || feedback))
    for (const item of focus) {
      if (item.rank > 2) {
        const task=visible.get(item.row.id);
        const base=profile.score(task);
        const signal=!task.starred && !task.dueDate && feedback?.score(task.id,task.projectId,kindFor(task,item.row.unlocked,item.impact));
        signals.set(item,signal?.value ? {value:base.value+signal.value,reason:signal.reason} : base);
      }
    }
  focus.sort((a, b) => {
    if (
      signals.has(a) &&
      signals.has(b) &&
      a.rank === b.rank &&
      (a.row.due || "") === (b.row.due || "")
    ) {
      const priority = priorityRank(a.row) - priorityRank(b.row);
      if (priority) return priority;
      return signals.get(b).value - signals.get(a).value || sort(a, b);
    }
    return sort(a, b);
  });
  // Keep today's commitments even if the user has booked more than the limit.
  const selected = [];
  let constrained = false;
  for (const item of focus) {
    if (item.planned) {
      selected.push(item);
      continue;
    }
    const minutes = size(visible.get(item.row.id));
    if (selected.length < 3 && minutes <= free) {
      const signal = signals.get(item);
      selected.push(
        signal?.value > 0 && signal.reason
          ? { ...item, reason: item.reason + " · " + signal.reason }
          : item,
      );
      free -= minutes;
    } else if (item.rank <= 2 || risks.has(item.row.id)) {
      watch.push({
        ...item,
        reason: [
          item.reason,
          minutes > free
            ? limit
              ? "Nevejde se do dnešního Plánu"
              : "Dnes je volný den"
            : "Mimo první tři priority",
        ].join(" · "),
      });
    } else if (selected.length < 3) constrained = true;
  }
  return {
    notice:
      constrained && !selected.length && !watch.length && !reminders.length
        ? limit
          ? "Další úkol se dnes do Plánu nevejde."
          : "Dnes máš v Plánu volno."
        : "",
    focus: selected,
    reminders: reminders.sort(sort),
    watch: watch.sort(sort),
  };
}
