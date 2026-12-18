// Nedávné a uložené hledání. Klíč vždy obsahuje účet i prostor, takže se nic
// nepřelije mezi účty ani prostory (sdílený prohlížeč, přepnutí prostoru).

const VERSION = "zentero-navigation-v1";
const MAX_RECENT = 8;
const MAX_SAVED = 12;

export function memoryKey(userId, workspaceId) {
  if (!userId || !workspaceId) return null;
  return `${VERSION}:${userId}:${workspaceId}`;
}

const empty = () => ({ recent: [], saved: [] });

export function readMemory(userId, workspaceId, storage = globalThis.localStorage) {
  const key = memoryKey(userId, workspaceId);
  if (!key || !storage) return empty();
  try {
    const raw = JSON.parse(storage.getItem(key) || "null");
    if (!raw || typeof raw !== "object") return empty();
    const clean = (list, max) => (Array.isArray(list) ? list : [])
      .filter((x) => x && typeof x.kind === "string" && typeof x.id === "string" && typeof x.title === "string")
      .slice(0, max);
    return {
      recent: clean(raw.recent, MAX_RECENT),
      saved: (Array.isArray(raw.saved) ? raw.saved : []).filter((x) => typeof x === "string" && x.trim()).slice(0, MAX_SAVED),
    };
  } catch {
    return empty();
  }
}

function write(userId, workspaceId, next, storage) {
  const key = memoryKey(userId, workspaceId);
  if (!key || !storage) return next;
  try { storage.setItem(key, JSON.stringify(next)); } catch { /* plné úložiště: paměť je jen pohodlí */ }
  return next;
}

/** Zapamatuje otevřenou položku (bez obsahu, jen druh, id a název). */
export function pushRecent(userId, workspaceId, item, storage = globalThis.localStorage) {
  const cur = readMemory(userId, workspaceId, storage);
  const entry = { kind: item.kind, id: String(item.id), title: String(item.title || "").slice(0, 120) };
  const recent = [entry, ...cur.recent.filter((r) => !(r.kind === entry.kind && r.id === entry.id))].slice(0, MAX_RECENT);
  return write(userId, workspaceId, { ...cur, recent }, storage);
}

export function clearRecent(userId, workspaceId, storage = globalThis.localStorage) {
  return write(userId, workspaceId, { ...readMemory(userId, workspaceId, storage), recent: [] }, storage);
}

export function toggleSaved(userId, workspaceId, query, storage = globalThis.localStorage) {
  const q = String(query || "").trim().slice(0, 80);
  const cur = readMemory(userId, workspaceId, storage);
  if (!q) return cur;
  const saved = cur.saved.includes(q) ? cur.saved.filter((s) => s !== q) : [q, ...cur.saved].slice(0, MAX_SAVED);
  return write(userId, workspaceId, { ...cur, saved }, storage);
}

/** Nedávné jen pro položky, které v aktuálních datech prostoru pořád existují. */
export function liveRecent(recent, items) {
  const have = new Set(items.map((x) => `${x.kind}:${x.id}`));
  return recent.filter((r) => have.has(`${r.kind}:${r.id}`));
}
