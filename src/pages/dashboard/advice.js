import { checkOn } from "../../communication/review.js";
import { getPragueDateKey } from "../../services/taskStatsService.js";
import { FOLLOWUP_PHASE_PREFIX } from "../../services/followupService.js";
import { dt, seq, shift, priorityRank } from "../plan/model.js";
import { postponements, scheduleAdvice } from "../plan/scheduleAdvice.js";

const daysSince = (date, today) => date ? (dt(today) - dt(date)) / 86400000 : 0;
const rank = (t, today, impact) => t.due && t.due < today ? 0 : t.due === today ? 1 :
  t.check ? 2 : impact?.get(t.id)?.urgent ? 3 : t.inToday ? 4 : t.status === "doing" ? 5 : 6;

export function morning(tasks, today, impact, limit = 3) {
  return tasks.filter((t) => (["todo", "doing"].includes(t.status) || t.check) &&
    t.skipDay !== today && (!t.planDay || t.planDay <= today))
    .sort((a,b) => rank(a,today,impact) - rank(b,today,impact) ||
      (impact?.get(b.id)?.unlocks || 0) - (impact?.get(a.id)?.unlocks || 0) ||
      Number(!!b.starred) - Number(!!a.starred) || priorityRank(a) - priorityRank(b) ||
      (a.due || "z").localeCompare(b.due || "z") || a.id.localeCompare(b.id))
    .slice(0, limit);
}

export function reviewItems(tasks, today, history, statusEvents) {
  const counts = postponements(history);
  const latest = new Map();
  for (const e of statusEvents) if (!latest.has(e.task_id)) latest.set(e.task_id, e);
  const items = [];
  for (const task of tasks) {
    if (!["doing","waiting","todo"].includes(task.status)) continue;
    const event = latest.get(task.id);
    const since = event?.new_value === task.status && getPragueDateKey(event.occurred_at);
    const start = since || getPragueDateKey(task.updatedAt || task.createdAt);
    const count = counts.get(task.id) || 0;
    if (task.status === "waiting") {
      const check = checkOn(task);
      if (check) {
        if (check <= today) items.push({task,kind:"waiting",check});
        continue;
      }
      let followup = null;
      for (const phase of task.phases || []) {
        const date = getPragueDateKey(phase.date);
        if (typeof phase.text === "string" && phase.text.startsWith(FOLLOWUP_PHASE_PREFIX) && date && (!followup || date > followup)) followup = date;
      }
      const reminded = followup && (!start || followup >= start);
      const age = daysSince(reminded ? followup : start, today);
      if (age >= 3) items.push({ task, kind:"waiting", age, reminded:!!reminded, exact:!!since });
    } else if (count >= 3) {
      items.push({ task, kind:"split", count });
    } else if (task.status === "doing") {
      const age = daysSince(start, today);
      if (age >= 7) items.push({ task, kind:"stale", age, exact:!!since });
    }
  }
  return items.sort((a,b) => (a.task.due || "z").localeCompare(b.task.due || "z") ||
    priorityRank(a.task) - priorityRank(b.task) || a.task.id.localeCompare(b.task.id));
}

export function nextWeek(tasks, plan, today, history) {
  const start = shift(today, 8 - (dt(today).getUTCDay() || 7));
  const days = seq(start, 7);
  const rows = tasks.filter((t) => t.status !== "done").map((t) => ({
    ...t, date: plan.dates[t.id]?.date, s: t.status === "todo" ? 0 : 1,
  }));
  const pending = rows.filter((t) => !t.date && !t.inToday && (!t.due || t.due >= start));
  return { days, ...scheduleAdvice(rows, pending, plan, days, today, history) };
}
