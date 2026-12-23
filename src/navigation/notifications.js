// Centrum upozornění (etapa 3): upozornění se odvozují z dat aktivního prostoru,
// na server se neposílají. Ukládá se jen jejich stav (přečteno, odloženo, vyřízeno, ztlumeno):
// v zařízení a přes src/sync/preferences.js i do účtu. Patří vždy jednomu účtu a prostoru.

const DAY = 86400000;
const VERSION = "zentero-notifications-v1";
const KEEP_MS = 30 * DAY;
const MUTE = "mute";


export function dateKey(d) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}

const keyToTime = (key) => {
  const [y, m, d] = String(key).slice(0, 10).split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1).getTime();
};

// Aplikace zapisuje „…000Z“, databáze vrací „…+00:00“. Bez sjednocení by se stav připomínky ztratil.
const momentKey = (at) => new Date(at).toISOString().replace(/(\.000)?Z$/, "+00:00");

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
          id: `remind:${t.id}:${momentKey(at)}`, kind: "remind", group: "due", severity: "high",
          title: t.title || "Úkol bez názvu", reason: "Připomínka", meta: project, at, taskId: t.id, projectId: t.projectId || null,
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
          title: t.title || "Úkol bez názvu", reason, meta: project, at: keyToTime(key), taskId: t.id, projectId: t.projectId || null, dueKey: key,
        });
      }
    }
    if (userId && t.assigneeUserId === userId && t.createdBy && t.createdBy !== userId) {
      out.push({
        id: `assigned:${t.id}:${userId}`, kind: "assigned", group: "assigned", severity: "normal",
        title: t.title || "Úkol bez názvu", reason: "Přiřazeno tobě", meta: project, at: t.updatedAt || t.createdAt || now, taskId: t.id, projectId: t.projectId || null,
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

export const SNOOZE_OPTIONS = [
  { id: "1h", label: "Za hodinu" },
  { id: "3h", label: "Za 3 hodiny" },
  { id: "am", label: "Zítra ráno", when: "8:00" },
  { id: "mon", label: "V pondělí", when: "8:00" },
];

/** Spojí odvozená upozornění se stavem; vyřízená a odložená (do času) skryje z `visible`, ale vrátí je v `all`. */
export function applyNotificationState(list, state, now = Date.now()) {
  const s = state || {};
  const visible = [];
  const all = [];
  for (const n of list) {
    const st = s[n.id];
    const resolved = Boolean(st?.resolved);
    const snoozedUntil = st?.snoozedUntil && st.snoozedUntil > now ? st.snoozedUntil : 0;
    const item = { ...n, read: Boolean(st?.read), resolved, snoozedUntil };
    all.push(item);
    if (resolved || snoozedUntil) continue;
    visible.push(item);
  }
  return { visible, all, unread: visible.filter((n) => !n.read).length };
}

export function needsAction(n) {
  if (!n || n.resolved || n.snoozedUntil) return false;
  if (n.kind === "remind" || n.kind === "assigned" || n.kind === "quick") return true;
  if (n.kind === "due" && (n.severity === "high" || n.severity === "medium")) return true;
  return false;
}

export function relativeLabel(at, now = Date.now()) {
  const diffMin = Math.max(0, Math.floor((now - (at || now)) / 60000));
  if (diffMin < 1) return "právě teď";
  if (diffMin < 60) return `před ${diffMin} min`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `před ${h} h`;
  const d = Math.floor(h / 24);
  if (d === 1) return "včera";
  return `před ${d} d`;
}

export function daySection(n, now = Date.now()) {
  if (n.severity === "high" && !n.read) return "HNED";
  const todayStart = keyToTime(dateKey(now));
  const at = n.at || now;
  if (at >= todayStart) return "DNES";
  if (at >= todayStart - DAY) return "VČERA";
  if (at >= todayStart - 7 * DAY) return "TENTO TÝDEN";
  return "STARŠÍ";
}

export function muteKey(userId, workspaceId) {
  return userId && workspaceId ? `${VERSION}:mute:${userId}:${workspaceId}` : null;
}

export function readMuteUntil(userId, workspaceId, storage = globalThis.localStorage) {
  const shared = readNotifState(userId, workspaceId, storage)[MUTE];
  if (shared) return Number(shared.until) || 0;
  const key = muteKey(userId, workspaceId);
  if (!key || !storage) return 0;
  try {
    const val = Number(storage.getItem(key) || 0);
    return Number.isFinite(val) ? val : 0;
  } catch {
    return 0;
  }
}

export function writeMuteUntil(userId, workspaceId, until, storage = globalThis.localStorage) {
  writeNotifState(userId, workspaceId, [MUTE], { until }, { storage });
  return until;
}

export function nextMorning(now = Date.now()) {
  const d = new Date(now);
  if (d.getHours() >= 7) d.setDate(d.getDate() + 1);
  d.setHours(7, 0, 0, 0);
  return d.getTime();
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

/** Vrátí upozornění do stavu `before` (výsledek readNotifState před akcí). */
export function restoreNotifState(userId, workspaceId, ids, before, { storage = globalThis.localStorage, now = Date.now() } = {}) {
  for (const id of ids) {
    const { read = false, resolved = false, snoozedUntil = 0 } = before[id] || {};
    writeNotifState(userId, workspaceId, [id], { read, resolved, snoozedUntil }, { storage, now });
  }
}

/** Stav ze dvou zařízení: u každého upozornění platí poslední akce. */
export function mergeNotifState(a, b, now = Date.now()) {
  const out = {};
  for (const side of [a, b]) {
    for (const [id, st] of Object.entries(side)) {
      if (!st || typeof st !== "object" || !(now - (st.t || 0) < KEEP_MS)) continue;
      if (!out[id] || st.t > out[id].t) out[id] = st;
    }
  }
  return out;
}

/** Odložení: „za hodinu“, „za 3 hodiny“, „zítra v 8:00“, nebo „v pondělí v 8:00“. */
export function snoozeUntil(option, now = Date.now()) {
  if (option === "1h") return now + 3600000;
  if (option === "3h") return now + 3 * 3600000;
  if (option === "pm") {
    const d = new Date(now);
    d.setHours(15, 0, 0, 0);
    if (d.getTime() <= now) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  if (option === "mon") {
    const d = new Date(now);
    const day = d.getDay();
    const add = (8 - day) % 7 || 7;
    d.setDate(d.getDate() + add);
    d.setHours(8, 0, 0, 0);
    return d.getTime();
  }
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(8, 0, 0, 0);
  return d.getTime();
}
