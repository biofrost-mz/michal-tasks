// Centrum upozornění (etapa 3): upozornění se odvozují z dat aktivního prostoru,
// nic nového se neukládá na server. Stav (přečteno, odloženo, vyřízeno) je lokální
// a patří vždy jednomu účtu a prostoru.

const DAY = 86400000;
const VERSION = "zentero-notifications-v1";
const KEEP_MS = 30 * DAY;

export const NOTIF_FILTERS = [
  { id: "all", label: "Vše" },
  { id: "unread", label: "Nepřečtené" },
  { id: "due", label: "Termíny" },
  { id: "assigned", label: "Přiřazené mně" },
  { id: "quick", label: "Rychlý seznam" },
];

export function dateKey(d) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}

const keyToTime = (key) => {
  const [y, m, d] = String(key).slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1).getTime();
};

const open = (t) => t && t.status !== "done" && t.status !== "deleted";

/**
 * Odvozená upozornění. Každé má stabilní id, takže se stav (přečteno…) drží,
 * dokud se nezmění podstata (nový termín = nové upozornění).
 */
export function deriveNotifications({ tasks = [], quickTodos = [], projects = [], userId, now = Date.now() }) {
  const today = dateKey(now);
  const todayStart = keyToTime(today);
  const tomorrow = dateKey(todayStart + DAY + 3600000);
  const projectName = new Map(projects.map((p) => [p.id, p.name]));
  const out = [];

  for (const t of tasks) {
    if (!open(t)) continue;
    const project = projectName.get(t.projectId) || "";
    if (t.remindAt) {
      const at = new Date(t.remindAt).getTime();
      if (Number.isFinite(at) && at <= now) {
        out.push({
          id: `remind:${t.id}:${t.remindAt}`, kind: "remind", group: "due", severity: "high",
          title: t.title || "Úkol bez názvu", reason: "Připomínka", meta: project, at, taskId: t.id,
        });
      }
    }
    if (t.dueDate) {
      const key = String(t.dueDate).slice(0, 10);
      let reason = null;
      let severity = "normal";
      if (key < today) { reason = "Po termínu"; severity = "high"; }
      else if (key === today) { reason = "Termín dnes"; severity = "medium"; }
      else if (key === tomorrow) { reason = "Termín zítra"; }
      if (reason) {
        out.push({
          id: `due:${t.id}:${key}`, kind: "due", group: "due", severity,
          title: t.title || "Úkol bez názvu", reason, meta: project, at: keyToTime(key), taskId: t.id, dueKey: key,
        });
      }
    }
    if (userId && t.assigneeUserId === userId && t.createdBy && t.createdBy !== userId) {
      out.push({
        id: `assigned:${t.id}:${userId}`, kind: "assigned", group: "assigned", severity: "normal",
        title: t.title || "Úkol bez názvu", reason: "Přiřazeno tobě", meta: project, at: t.updatedAt || t.createdAt || now, taskId: t.id,
      });
    }
  }

  const pending = quickTodos.filter((q) => !q.done);
  if (pending.length) {
    const oldest = Math.min(...pending.map((q) => q.createdAt || now));
    const stale = pending.filter((q) => (q.createdAt || now) < todayStart).length;
    out.push({
      id: `quick:${today}`, kind: "quick", group: "quick", severity: stale ? "medium" : "normal",
      title: `${pending.length} ${plural(pending.length, "položka", "položky", "položek")} k roztřídění`,
      reason: "Rychlý seznam", meta: stale ? `${stale} ${plural(stale, "čeká", "čekají", "čeká")} déle než den` : "", at: oldest,
    });
  }

  const rank = { high: 0, medium: 1, normal: 2 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity] || b.at - a.at);
}

export function plural(n, one, few, many) {
  if (n === 1) return one;
  if (n >= 2 && n <= 4) return few;
  return many;
}

/** Spojí odvozená upozornění se stavem; vyřízená a odložená (do času) skryje. */
export function applyNotificationState(list, state, now = Date.now()) {
  const s = state || {};
  const visible = [];
  for (const n of list) {
    const st = s[n.id];
    if (st?.resolved) continue;
    if (st?.snoozedUntil && st.snoozedUntil > now) continue;
    visible.push({ ...n, read: Boolean(st?.read) });
  }
  return { visible, unread: visible.filter((n) => !n.read).length };
}

export function filterNotifications(list, filter) {
  if (filter === "unread") return list.filter((n) => !n.read);
  if (filter === "due" || filter === "assigned" || filter === "quick") return list.filter((n) => n.group === filter);
  return list;
}

export function notifKey(userId, workspaceId) {
  return userId && workspaceId ? `${VERSION}:${userId}:${workspaceId}` : null;
}

export function readNotifState(userId, workspaceId, storage = globalThis.localStorage) {
  const key = notifKey(userId, workspaceId);
  if (!key || !storage) return {};
  try {
    const raw = JSON.parse(storage.getItem(key) || "{}");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

/** Zapíše změnu stavu; staré záznamy (30 dní) průběžně maže. */
export function writeNotifState(userId, workspaceId, ids, patch, { storage = globalThis.localStorage, now = Date.now() } = {}) {
  const key = notifKey(userId, workspaceId);
  const cur = readNotifState(userId, workspaceId, storage);
  const next = {};
  for (const [id, st] of Object.entries(cur)) if (st && now - (st.t || 0) < KEEP_MS) next[id] = st;
  for (const id of ids) next[id] = { ...next[id], ...patch, t: now };
  if (key && storage) {
    try { storage.setItem(key, JSON.stringify(next)); } catch { /* jen pohodlí */ }
  }
  return next;
}

/** Odložení: „za 3 hodiny“ nebo „zítra v 8:00“. Po uplynutí se vrátí jako nepřečtené (patch read:false). */
export function snoozeUntil(option, now = Date.now()) {
  if (option === "3h") return now + 3 * 3600000;
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(8, 0, 0, 0);
  return d.getTime();
}
