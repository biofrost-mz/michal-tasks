import { byDayOrder } from "../pages/plan/model.js";
import { projectBrief, shortDate } from "../pages/projects/projectBrief.js";
import { weekContacts } from "../pages/projects/weekContacts.js";
import { postponements } from "../pages/plan/scheduleAdvice.js";

// The assistant's allowed sources are the upper bound, including for linked tasks.
export function dailyFocus({
  rows,
  tasks,
  entries,
  space,
  graph,
  events,
  dates,
  today,
}) {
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
      if (!unlock.has(p.id)) unlock.set(p.id, t);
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
    const unlocks = unlock.get(t.id);
    const item = {
      row: sources.get(t.id),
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
    if (t.status === "waiting" && (follow.has(t.id) || planned || unlocks)) {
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
        unlocks ? "Odblokuje „" + sources.get(unlocks.id).title + "“" : "",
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
    (a.row.due || "z").localeCompare(b.row.due || "z") ||
    Number(b.row.priority === "high") - Number(a.row.priority === "high") ||
    String(a.row.id).localeCompare(String(b.row.id));
  focus.sort(sort);
  // Keep every commitment, then fill up to three suggestions. Never move a task here.
  const count = Math.max(3, focus.filter((i) => i.planned).length);
  watch.push(...focus.slice(count).filter((item) => item.rank <= 2));
  return {
    focus: focus.slice(0, count),
    reminders: reminders.sort(sort),
    watch: watch.sort(sort),
  };
}
