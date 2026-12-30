import { checkOn } from "../../communication/review.js";
import {
  getTaskCompletionTimestamp,
  getPragueDateKey,
  shiftDateKey,
} from "../../services/taskStatsService.js";

export const shortDate = (key) =>
  key ? key.slice(5).split("-").reverse().map(Number).join(". ") + "." : "";
const date = (t) =>
  [t.completedAt, t.updatedAt, t.createdAt]
    .map(getPragueDateKey)
    .filter(Boolean)
    .sort()
    .at(-1);
const byDeadline = (a, b) =>
  (a.dueDate || "z").localeCompare(b.dueDate || "z") ||
  Number(b.priority === "high") - Number(a.priority === "high") ||
  Number(b.status === "doing") - Number(a.status === "doing") ||
  String(a.id).localeCompare(String(b.id));
const example = (items) =>
  items
    .slice(0, 3)
    .map((t) => t.title)
    .join(", ") + (items.length > 3 ? " …" : "");
export function projectBrief(
  project,
  tasks,
  today,
  moves = new Map(),
  graph = {},
) {
  const here = (t) =>
    !project.workspaceId ||
    !t.workspaceId ||
    project.workspaceId === t.workspaceId;
  const all = tasks.filter(
    (t) => here(t) && t.projectId === project.id && t.status !== "deleted",
  );
  const open = all.filter((t) => t.status !== "done").sort(byDeadline);
  const active = project.status === "active";
  const start = shiftDateKey(today, -6),
    end = shiftDateKey(today, 6);
  const recent = all
    .filter((t) => {
      const day = getPragueDateKey(getTaskCompletionTimestamp(t));
      return day && day >= start && day <= today;
    })
    .sort(
      (a, b) => getTaskCompletionTimestamp(b) - getTaskCompletionTimestamp(a),
    );
  const soon = open.filter((t) => t.dueDate >= today && t.dueDate <= end);
  const late = open.filter((t) => t.dueDate && t.dueDate < today);
  const blocked = open.filter(
    (t) =>
      graph.blocked?.has(t.id) &&
      graph.before
        ?.get(t.id)
        ?.some((p) => here(p) && p.status !== "done" && p.status !== "deleted"),
  );
  const delayed = open.filter((t) => moves.get(t.id) >= 2);
  const waiting = open.filter((t) => t.status === "waiting");
  const startWait = shiftDateKey(today, -7);
  const longWait = waiting.filter((t) => !checkOn(t) && date(t) && date(t) <= startWait);
  const previousStart = shiftDateKey(start, -7);
  const completed = all.filter((t) => t.status === "done");
  const previous = completed.filter((t) => {
    const day = getPragueDateKey(getTaskCompletionTimestamp(t));
    return day && day >= previousStart && day < start;
  });
  const added = all.filter((t) => {
    const day = getPragueDateKey(t.createdAt);
    return day && day >= start && day <= today;
  });
  const estimated = [...recent, ...previous].some(
    (t) => !getPragueDateKey(t.completedAt),
  );
  const forecast = new Map();
  const followUps = [];
  if (active) {
    for (const t of soon) {
      const conflict = graph.before
        ?.get(t.id)
        ?.find(
          (p) =>
            here(p) &&
            p.status !== "deleted" &&
            p.status !== "done" &&
            p.dueDate > t.dueDate,
        );
      const reason = conflict
        ? "Předchozí úkol „" +
          conflict.title +
          "“ má termín až " +
          shortDate(conflict.dueDate)
        : blocked.includes(t)
          ? "Zbývá dokončit předchozí úkol"
          : t.status === "waiting"
            ? "Stále čekáš na odpověď"
            : moves.get(t.id) >= 2
              ? "V Plánu odloženo " + moves.get(t.id) + "×"
              : "";
      if (reason)
        forecast.set(t.id, {
          task: t,
          details: ["Do " + shortDate(t.dueDate), reason],
        });
    }
    for (const t of waiting) {
      const urgent = t.dueDate && t.dueDate <= shiftDateKey(today, 2);
      if (checkOn(t) ? checkOn(t) <= today : urgent || longWait.includes(t))
        followUps.push({
          task: t,
          details: [
            checkOn(t) ? "Kontrola " + shortDate(checkOn(t)) : urgent
              ? "Termín " + shortDate(t.dueDate)
              : "Bez změny od " + shortDate(date(t)),
          ],
        });
    }
  }
  const week = {
    previous: previous.length,
    added: added.length,
    estimated,
    forecast: [...forecast.values()],
    followUps,
  };
  const last = all.map(date).filter(Boolean).sort().at(-1);
  const stale = last && last <= shiftDateKey(today, -14);
  const reasons = [],
    issues = new Map();
  function issue(list, label, detail) {
    if (!active || !list.length) return;
    reasons.push(label);
    for (const t of list) {
      if (!issues.has(t.id)) issues.set(t.id, { task: t, details: [] });
      const details = issues.get(t.id).details;
      const value = detail(t);
      if (!details.some((line) => line.includes(value))) details.push(value);
    }
  }
  issue(
    late,
    "Po termínu · " + late.length,
    (t) => "Po termínu od " + shortDate(t.dueDate),
  );
  issue(
    soon.filter((t) => forecast.has(t.id)),
    "Ohrožené termíny · " + forecast.size,
    (t) => forecast.get(t.id).details.join(" · "),
  );
  issue(blocked, "Blokováno · " + blocked.length, (t) => {
    const prior = graph.before
      ?.get(t.id)
      ?.find((p) => here(p) && p.status !== "done" && p.status !== "deleted");
    return prior
      ? "Nejdřív dokončit „" + prior.title + "“"
      : "Čeká na předchozí úkol";
  });
  issue(
    delayed,
    "Opakovaně odloženo · " + delayed.length,
    (t) => "V Plánu odloženo " + moves.get(t.id) + "×",
  );
  issue(
    longWait,
    "Čekání bez změny · " + longWait.length,
    (t) => "Bez změny od " + shortDate(date(t)),
  );
  if (stale)
    issue(
      open.slice(0, 1),
      "Bez změny úkolů od " + last.split("-").reverse().join(". "),
      () => "Projekt bez změny alespoň 14 dní",
    );
  if (waiting.length === open.length)
    issue(
      waiting,
      "Všechny úkoly čekají na odpověď",
      (t) => t.waitingFor || "Čeká na odpověď",
    );
  else if (
    !open.some(
      (t) =>
        t.status === "doing" || t.dueDate || t.subtasks?.some((s) => !s.done),
    )
  )
    issue(
      open.slice(0, 1),
      "Vyber další krok",
      () => "Chybí konkrétní další krok",
    );
  const ready = open.filter(
    (t) => t.status !== "waiting" && !blocked.includes(t),
  );
  const first = ready[0];
  const blocker = blocked
    .flatMap((t) => graph.before?.get(t.id) || [])
    .filter(
      (p) =>
        here(p) &&
        p.status !== "done" &&
        p.status !== "deleted" &&
        !graph.blocked?.has(p.id),
    )
    .sort(byDeadline)[0];
  const next = active
    ? first?.dueDate && first.dueDate <= today
      ? first
      : blocker || first || waiting[0] || blocked[0] || null
    : null;
  const action = !next
    ? ""
    : next.status === "waiting"
      ? "Ověřit odpověď"
      : next === blocker
        ? "Odblokovat práci"
        : graph.blocked?.has(next.id)
          ? "Prověřit návaznosti"
          : next.dueDate && next.dueDate < today
            ? "Nejdřív vyřešit"
            : next.status === "doing"
              ? "Pokračovat"
              : "Další krok";
  const title = !all.length
    ? "Zatím bez úkolů"
    : !open.length
      ? "Vše hotovo"
      : reasons[0] ||
        (soon.length
          ? "Nejbližší termín · " + shortDate(soon[0].dueDate)
          : "Otevřené úkoly · " + open.length);
  const text = [
    project.name + " · " + shortDate(today) + " " + today.slice(0, 4),
    "Hotovo " + (all.length - open.length) + " z " + all.length,
    "Dokončeno za 7 dní · " +
      recent.length +
      (recent.length ? " — " + example(recent) : ""),
    "Předchozích 7 dní · " + week.previous + " dokončeno",
    "Nově vytvořeno za 7 dní · " + week.added,
    estimated ? "Část dokončení je podle poslední úpravy." : "",
    ...reasons,
    ...week.forecast
      .slice(0, 3)
      .map(({ task, details }) => task.title + " — " + details.join(" · ")),
    followUps.length
      ? "Ověřit odpověď — " + example(followUps.map((row) => row.task))
      : "",
    issues.size
      ? "K řešení — " + example([...issues.values()].map((row) => row.task))
      : "",
    ...soon.slice(0, 3).map((t) => shortDate(t.dueDate) + " — " + t.title),
    soon.length > 3
      ? "Další termíny do " + shortDate(end) + " · " + (soon.length - 3)
      : "",
    next ? action + " — " + next.title : "",
  ]
    .filter(Boolean)
    .join("\n");
  return {
    week,
    stale: !!(active && open.length && stale),
    last,
    reasons,
    issues: [...issues.values()],
    recent,
    soon,
    next,
    action,
    title,
    text,
    late: late.length,
    start,
    end,
  };
}
