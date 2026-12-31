import { czechStem } from "../components/quickadd/czechHistory.js";
import {
  getPragueDateKey,
  shiftDateKey,
} from "../services/taskStatsService.js";
import { checkOn } from "../communication/review.js";

const fold = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const words = (s) =>
  new Set(
    fold(s)
      .split(" ")
      .filter(
        (w) =>
          w.length >= 4 &&
          !/^(prosim|potreba|podle|tento|tato|tady|dnes|zitra|projekt|ukol|novy|nove|dalsi)$/.test(
            w,
          ),
      )
      .map(czechStem),
  );
const overlap = (a, b) => [...a].filter((x) => b.has(x)).length;
const open = (t) => t.status === "todo" || t.status === "doing";
const time = (x) => +new Date(x) || 0;
const order = (a, b) =>
  (a.dueDate || "9999").localeCompare(b.dueDate || "9999") ||
  Number(!!b.starred) - Number(!!a.starred) ||
  a.title.localeCompare(b.title, "cs");
export function nextTasks(task, graph) {
  if (!graph.loaded || graph.error) return [];
  return (graph.after.get(task.id) || [])
    .filter(
      (t) =>
        t.workspaceId === task.workspaceId &&
        open(t) &&
        graph.before
          .get(t.id)
          ?.every((p) => p.id === task.id || p.status === "done"),
    )
    .sort(order);
}
export function readyReason(t, graph, today) {
  if (!open(t) || !graph.loaded || graph.error || graph.blocked.has(t.id))
    return "";
  const recent = shiftDateKey(today, -7);
  const last = (t.phases || [])
    .filter((p) => p.reply)
    .sort((a, b) => time(b.date) - time(a.date))[0];
  if (
    last?.reply.action === "received" &&
    getPragueDateKey(last.date) >= recent
  )
    return "Dorazila odpověď";
  const prior = (graph.before.get(t.id) || [])
    .filter(
      (p) => p.status === "done" && getPragueDateKey(p.completedAt) >= recent,
    )
    .sort((a, b) => time(b.completedAt) - time(a.completedAt))[0];
  return prior ? "Hotovo · " + prior.title : "";
}
export function promises(t, user) {
  const mine = (t.phases || [])
    .filter((p) => p.pledge?.owner === user && user && !p.pledge.closed)
    .map((p) => ({
      id: p.id,
      text: p.text,
      day: typeof p.pledge.day === "string" ? p.pledge.day : "",
      mine: true,
    }));
  if (t.status === "waiting") {
    const due =
      t.waitingContext?.summary === t.waitingFor && t.waitingContext?.promised;
    const promised = typeof due === "string" && /^\d{4}-\d{2}-\d{2}$/.test(due);
    mine.push({
      id: "waiting",
      text: t.waitingFor || "Čekám na odpověď",
      day: promised ? due : checkOn(t) || "",
      review: !promised,
      mine: false,
    });
  }
  return mine;
}
export function overview(tasks, graph, today, user) {
  const ready = tasks.filter((t) => readyReason(t, graph, today)).sort(order);
  const list = tasks
    .flatMap((task) => promises(task, user).map((p) => ({ ...p, task })))
    .sort((a, b) => (a.day || "9999").localeCompare(b.day || "9999"));
  return { ready, list };
}
export function reviewFinish(t, graph, user) {
  const count = t.subtasks?.filter((s) => !s.done).length;
  const blocked =
    graph.before.get(t.id)?.filter((p) => p.status !== "done") || [];
  const after = nextTasks(t, graph);
  const mine = promises(t, user).filter((p) => p.mine);
  return [
    count && "Zbývá podúkolů: " + count,
    t.status === "waiting" &&
      "Stále čekáš · " + (t.waitingFor || "bez upřesnění"),
    mine.length && "Nesplněné sliby: " + mine.length,
    blocked.length && "Chybí předpoklad · " + blocked[0].title,
    after.length &&
      "Odblokuješ · " +
        after[0].title +
        (after.length > 1 ? " a další " + (after.length - 1) : ""),
    graph.error && "Návaznosti se nepodařilo ověřit.",
  ]
    .filter(Boolean)
    .join(" • ");
}
// Suggest only a predecessor. Similarity alone cannot determine direction.
const stage = (s) =>
  /^(ziskat|dodat|shromazdit|pripravit|sepsat|vyrobit|vytvorit|navrhnout|napsat)\b/.test(
    s,
  )
    ? 1
    : /^(zkontrolovat|schvalit|overit|otestovat|revidovat)\b/.test(s)
      ? 2
      : /^(odeslat|poslat|publikovat|nasadit|zverejnit|predat)\b/.test(s)
        ? 3
        : 0;
export function predecessor(task, tasks, graph) {
  if (!graph.loaded || graph.error || !open(task)) return null;
  const excluded = graph.excluded(task.id);
  const title = fold(task.title);
  const terms = words(title.split(" ").slice(1).join(" "));
  const description = " " + fold(task.description) + " ";
  let best = null;
  for (const t of tasks) {
    if (t.workspaceId !== task.workspaceId || excluded.has(t.id) || !open(t))
      continue;
    const key = fold(t.title);
    const named =
      key.length >= 8 &&
      ["po dokonceni ", "nejdriv ", "az po ", "navazuje na "].some((prefix) =>
        description.includes(" " + prefix + key + " "),
      );
    const shared = overlap(terms, words(key.split(" ").slice(1).join(" ")));
    if (!named && !(shared >= 2 && stage(key) && stage(key) < stage(title)))
      continue;
    const score = named ? 100 : shared * 3 + stage(key);
    if (!best || score > best.score)
      best = {
        task: t,
        score,
        reason: named ? "Zmíněno v popisu" : "Podobné zadání a pořadí kroků",
      };
  }
  return best;
}
export function routine(task, tasks) {
  if (!open(task) || !task.projectId) return null;
  const terms = words(task.title),
    seen = new Set(),
    counts = new Map();
  for (const t of tasks) {
    if (
      t.workspaceId !== task.workspaceId ||
      t.projectId !== task.projectId ||
      t.status !== "done" ||
      seen.has(t.id) ||
      t.id === task.id
    )
      continue;
    if (
      fold(task.title) !== fold(t.title) &&
      overlap(terms, words(t.title)) < 2
    )
      continue;
    seen.add(t.id);
    const unique = new Set();
    for (const s of t.subtasks || []) {
      const key = fold(s.text);
      if (!s.done || key.length < 4 || unique.has(key) || s.text.length > 160)
        continue;
      unique.add(key);
      const item = counts.get(key) || { text: s.text, count: 0 };
      item.count++;
      counts.set(key, item);
    }
  }
  const steps = [...counts.values()]
    .filter(
      (i) =>
        i.count >= 2 &&
        !task.subtasks?.some((s) => fold(s.text) === fold(i.text)),
    )
    .slice(0, 6);
  return steps.length ? steps : null;
}
export function appendSteps(task, items) {
  const existing = task.subtasks || [];
  const keys = new Set(existing.map((s) => fold(s.text)));
  const fresh = items.filter((s) => !keys.has(fold(s.text)));
  return open(task) && fresh.length
    ? { subtasks: [...existing, ...fresh] }
    : {};
}
