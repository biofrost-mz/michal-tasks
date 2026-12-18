// Týdenní úklid (etapa 9): čisté funkce pro výběr starých úkolů a čtení rady AI.
export const STALE_DAYS = 14;
const DAY = 86_400_000;
export const VERDICTS = { done: "Dokončit", snooze: "Odložit", split: "Rozdělit", delete: "Do koše" };

const lastActivity = (t) => t.updatedAt || t.createdAt || 0;

export function staleTasks(tasks = [], now = Date.now()) {
  const cutoff = now - STALE_DAYS * DAY;
  return tasks
    .filter((t) => t && t.status !== "done" && t.status !== "deleted" && lastActivity(t) < cutoff)
    .sort((a, b) => lastActivity(a) - lastActivity(b));
}

export function daysAgo(ts, now = Date.now()) {
  return ts ? Math.floor((now - ts) / DAY) : null;
}

export function agoLabel(days) {
  if (days === null || days === undefined) return "";
  if (days <= 0) return "dnes";
  if (days === 1) return "včera";
  if (days < 7) return `před ${days} dny`;
  if (days < 30) { const w = Math.floor(days / 7); return w === 1 ? "před týdnem" : `před ${w} týdny`; }
  const m = Math.floor(days / 30);
  return m === 1 ? "před měsícem" : `před ${m} měsíci`;
}

/** Bezpečně převede odpověď AI na {id: {verdict, reason}}; neznámé id a verdikty zahodí. */
export function adviceMap(parsed, allowedIds) {
  if (!Array.isArray(parsed)) return null;
  const ids = new Set(allowedIds);
  const out = {};
  for (const item of parsed) {
    if (!item || !ids.has(item.id) || !Object.hasOwn(VERDICTS, item.verdict)) continue;
    out[item.id] = { verdict: item.verdict, reason: String(item.reason || "").slice(0, 240) };
  }
  return out;
}

export function cleanupPayload(tasks, now = Date.now()) {
  return tasks.slice(0, 15).map((t) => ({
    id: t.id,
    title: t.title,
    daysAgo: daysAgo(lastActivity(t), now) ?? STALE_DAYS,
    dueDate: t.dueDate || null,
    priority: t.priority || null,
  }));
}
