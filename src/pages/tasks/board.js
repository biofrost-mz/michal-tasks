// Logika stránky Moje úkoly: kam úkol v čase patří, skupiny, řazení „co teď“ a dnešní den.
// Den práce bere z Plánu, a když chybí, rozhoduje termín.
import { formatDateKey } from "../../locale.js";
import { STATUS_KEYS, STATUS_SHORT } from "../../constants.js";
import { available, clock, dayFlow, fmt, plural, priorityRank, suggest } from "../plan/model.js";
import { shift, waitingDays } from "./collection.js";

const steps = (t) => t.subtasks || [];
export const stepsDone = (t) => steps(t).filter((s) => s.done).length;

export function place(t, plan, today) {
  const entry = plan.dates[t.id];
  const open = t.status !== "done";
  const overdue = open && !!t.dueDate && t.dueDate < today;
  const base = { overdue, planned: !!entry, carried: false, date: entry?.date || t.dueDate || "", at: entry?.at ?? null };
  if (!open) return { ...base, kind: "done" };
  if (t.status === "waiting") return { ...base, kind: "wait" };
  if (entry && entry.date < today) return { ...base, kind: "late", carried: true, at: null };
  if (!base.date) return { ...base, kind: "none" };
  if (base.date < today) return { ...base, kind: "late" };
  if (base.date === today) return { ...base, kind: "today" };
  return { ...base, kind: base.date === shift(today, 1) ? "tomorrow" : "next" };
}

export function inTab(t, tab, at) {
  if (tab === "all") return true;
  if (tab === "active") return t.status !== "done";
  if (tab === "today") return at.kind === "today" || at.kind === "late";
  return t.status === tab;
}

const byNow = (dayOf) => (a, b) =>
  (b.status === "doing") - (a.status === "doing") ||
  (b.priority === "high") - (a.priority === "high") ||
  (dayOf(a) || "9999").localeCompare(dayOf(b) || "9999") ||
  priorityRank(a) - priorityRank(b) ||
  (a.position ?? 0) - (b.position ?? 0) ||
  String(a.id).localeCompare(String(b.id));
export const nowOrder = byNow((t) => t.dueDate);

const forPlan = (t, plan) => {
  const entry = plan.dates[t.id];
  return {
    id: t.id, title: t.title, priority: t.priority, due: t.dueDate || "", min: t.estimateMinutes || 0,
    date: entry?.date || "", locked: !!entry?.locked, at: entry?.at, order: entry?.order, s: STATUS_KEYS.indexOf(t.status),
  };
};
const todays = (tasks, plan, today) => tasks.filter((t) => place(t, plan, today).kind === "today");

export function dayBoard(tasks, plan, today, now) {
  const open = todays(tasks, plan, today);
  // Úkoly jen s dnešním termínem jdou za naplánované, aby časy naplánovaných seděly s Plánem.
  const loose = open.filter((t) => !plan.dates[t.id]).sort(nowOrder).map((t) => t.id);
  const rows = dayFlow(
    open.map((t) => {
      const row = forPlan(t, plan);
      return loose.includes(t.id) ? { ...row, order: 2e6 + loose.indexOf(t.id) } : row;
    }),
    plan.start, now,
  ).rows;
  const done = tasks.filter((t) => t.status === "done" && t.completedAt && formatDateKey(new Date(t.completedAt)) === today).length;
  const minutes = open.reduce((sum, t) => sum + (t.estimateMinutes || 0), 0);
  const limit = available(today, plan.capacity, plan.exceptions, plan.weekdays);
  return {
    order: rows.map((r) => r.id),
    starts: Object.fromEntries(rows.map((r) => [r.id, r.from])),
    next: (rows.find((r) => r.s === 1) || rows[0])?.id ?? null,
    done, total: done + open.length, minutes, over: limit ? Math.max(0, minutes - limit) : 0,
  };
}

// Přesune co nejméně práce na nejbližší pracovní den, dokud se dnešek nevejde.
export function levelDay(tasks, plan, today, now) {
  const { next } = dayBoard(tasks, plan, today, now);
  let { over } = dayBoard(tasks, plan, today, now);
  const target = Array.from({ length: 14 }, (_, i) => shift(today, i + 1))
    .find((d) => available(d, plan.capacity, plan.exceptions, plan.weekdays) > 0);
  if (!target) return [];
  const pool = todays(tasks, plan, today)
    .map((t) => forPlan(t, plan))
    .filter((t) => t.id !== next && t.s === 0 && t.min > 0 && !t.locked && t.at == null && (!t.due || t.due > today))
    .sort((a, b) => (a.priority === "high") - (b.priority === "high") || a.min - b.min);
  const moved = [];
  while (over > 0 && pool.length) {
    const enough = pool.findIndex((t) => t.min >= over);
    const [t] = pool.splice(enough < 0 ? pool.length - 1 : enough, 1);
    over -= t.min;
    moved.push({ ...t, date: target, order: undefined });
  }
  return moved;
}

export function spreadOut(tasks, plan, today) {
  const loose = new Set(tasks.filter((t) => place(t, plan, today).kind === "none").map((t) => t.id));
  // Bez odhadu počítáme půl hodiny, stejně jako časová osa Plánu.
  const rows = tasks.map((t) => {
    const row = forPlan(t, plan);
    return loose.has(t.id) ? { ...row, s: 0, min: row.min || 30, locked: false } : { ...row, date: row.date || row.due, s: row.s || 1 };
  });
  const days = Array.from({ length: 28 }, (_, i) => shift(today, i));
  return suggest(rows, days, plan.capacity, plan.exceptions, today, plan.weekdays);
}

const collator = new Intl.Collator("cs", { numeric: true });
function sorter(sort, ctx) {
  const { lookup = {}, plan, today } = ctx;
  // Rozhoduje dřívější ze dne práce a termínu, aby nedokončené z minula nezapadlo.
  const now = byNow((t) => [plan.dates[t.id]?.date, t.dueDate].filter(Boolean).sort()[0]);
  if (!sort || sort === "default") return now;
  const when = (t) => {
    const at = place(t, plan, today);
    return { done: "z2", wait: "z1", none: "z0", late: "0" + at.date }[at.kind] || at.date + String(at.at ?? 0).padStart(4, "0");
  };
  const key = {
    title: (t) => t.title,
    status: (t) => ["doing", "todo", "waiting", "done"].indexOf(t.status),
    priority: priorityRank,
    when,
    date: (t) => t.dueDate || "9999",
    "due-asc": (t) => t.dueDate || "9999",
    estimate: (t) => t.estimateMinutes || 1e9,
    steps: (t) => steps(t).length - stepsDone(t),
    tags: (t) => lookup.tag?.[t.tagIds?.[0]] || "",
    project: (t) => lookup.project?.[t.projectId] || "",
    person: (t) => lookup.person?.[t.assigneeUserId] || "",
    newest: (t) => -(t.updatedAt || 0),
  }[sort.replace(/^-/, "")];
  if (!key) return now;
  const dir = sort.startsWith("-") ? -1 : 1;
  return (a, b) => {
    const x = key(a), y = key(b);
    return dir * (typeof x === "number" ? x - y : collator.compare(x, y)) || now(a, b);
  };
}

const stateGroups = STATUS_KEYS.map((key) => [key, STATUS_SHORT[key], (t) => t.status === key]);
const priorityGroups = [["high", "Vysoká priorita"], ["medium", "Střední priorita"], ["low", "Nízká priorita"], ["none", "Bez priority"]]
  .map(([key, label]) => [key, label, (t) => (t.priority || "none") === key]);
const whenGroups = [["late", "Po termínu"], ["today", "Dnes"], ["tomorrow", "Zítra"], ["next", "Další dny"], ["wait", "Čekám"], ["none", "Bez plánu"], ["done", "Hotovo"]];

function split(tasks, by, ctx) {
  const { plan, today, now = 0, projects = [], sort } = ctx;
  const order = sorter(sort, ctx);
  const natural = !sort || sort === "default";
  const at = new Map(tasks.map((t) => [t.id, place(t, plan, today)]));
  let parts;
  if (by === "state") parts = stateGroups;
  else if (by === "priority") parts = priorityGroups;
  else if (by === "project") {
    const known = new Set(projects.map((p) => p.id));
    parts = [...projects.map((p) => [p.id, p.name, (t) => t.projectId === p.id]), ["none", "Bez projektu", (t) => !known.has(t.projectId)]];
  } else if (by === "when") parts = whenGroups.map(([key, label]) => [key, label, (t) => at.get(t.id).kind === key]);
  else parts = [["all", "", () => true]];
  const flow = by === "when" && natural ? dayBoard(tasks, plan, today, now).order : null;
  return parts.map(([key, label, fits]) => {
    const items = tasks.filter(fits).sort(order);
    if (flow && key === "today") items.sort((a, b) => flow.indexOf(a.id) - flow.indexOf(b.id));
    if (flow && key === "next") items.sort((a, b) => at.get(a.id).date.localeCompare(at.get(b.id).date));
    if (natural && key === "done") items.sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
    const name = by === "when" && key === "late" && items.some((t) => !at.get(t.id).overdue) ? "Nedokončené" : label;
    return { key, label: name, items, minutes: items.reduce((sum, t) => sum + (t.status === "done" ? 0 : t.estimateMinutes || 0), 0) };
  });
}
export const groupBy = (tasks, by, ctx) => split(tasks, by, ctx).filter((g) => g.items.length);
// Nástěnka potřebuje i prázdné sloupce, aby do nich šlo úkol přetáhnout.
export const boardColumns = (tasks, by, ctx) => split(tasks, by, ctx).filter((g) => g.items.length || (by !== "project" && g.key !== "late"));

// Co uložit, když úkol skončí ve skupině. date patří do Plánu, patch do úkolu, ask otevře výběr dne.
export function dropOn(by, key, t, today) {
  if (by === "state") return t.status === key ? null : { patch: { status: key } };
  if (by === "project") {
    const projectId = key === "none" ? null : key;
    return (t.projectId || null) === projectId ? null : { patch: { projectId } };
  }
  if (by === "priority") {
    const priority = key === "none" ? null : key;
    return (t.priority || null) === priority ? null : { patch: { priority } };
  }
  if (by !== "when" || key === "late") return null;
  if (key === "wait" || key === "done") {
    const status = key === "wait" ? "waiting" : "done";
    return t.status === status ? null : { patch: { status } };
  }
  if (key === "next") return { ask: true };
  const date = { today, tomorrow: shift(today, 1), none: null }[key];
  return ["waiting", "done"].includes(t.status) ? { date, patch: { status: "todo" } } : { date };
}

export const dayName = (date, today) =>
  date === today ? "Dnes" : date === shift(today, 1) ? "Zítra" : fmt(date, { weekday: "long", day: "numeric", month: "numeric" });
export const planChoices = (today) => Array.from({ length: 6 }, (_, i) => shift(today, i)).map((date) => ({ date, label: dayName(date, today) }));

// Krátký údaj „kdy“ na řádku a kartě.
export function whenLabel(t, at, today, start) {
  const short = (d) => (d === shift(today, 1) ? "Zítra" : fmt(d, { weekday: "short", day: "numeric" }));
  if (at.kind === "done" || at.kind === "none") return "";
  if (at.kind === "wait") return waitingDays(t) ? plural(waitingDays(t), "den", "dny", "dní") : "";
  if (at.kind === "late") return fmt(at.date);
  if (at.kind === "today") return at.at != null ? clock(at.at) : start != null ? clock(start) : "Dnes";
  return at.at != null ? `${short(at.date)} ${clock(at.at)}` : at.date > shift(today, 6) ? fmt(at.date) : short(at.date);
}

const plain = (text) => String(text || "").replace(/<[^>]*>/g, " ").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
  .replace(/^\s*(?:[-*+]|\d+\.|#+|>)\s+/gm, "").replace(/[*_`~]/g, "").replace(/\s+/g, " ").trim();
// Jedna nejužitečnější věc na kartu: na co čekám, jinak další krok, jinak začátek popisu.
export function cardContext(t) {
  if (t.status === "done") return null;
  if (t.status === "waiting" && t.waitingFor) return { kind: "wait", text: t.waitingFor };
  const step = steps(t).find((s) => !s.done && s.pinnedNext) || steps(t).find((s) => !s.done);
  if (step) return { kind: "step", text: step.text };
  const text = plain(t.description);
  return text ? { kind: "text", text: text.slice(0, 220) } : null;
}
