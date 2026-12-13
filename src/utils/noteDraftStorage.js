// Lokální dočasná záchrana rozepsaných/neuložených poznámek, oddělená podle
// uživatele, pracovního prostoru a ID poznámky. Po potvrzeném DB uložení
// se automaticky maže.

const DRAFT_PREFIX = "zentero:note-draft";
const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 dní

export function getNoteDraftKey(userId, workspaceId, noteId) {
  if (!noteId) return null;
  const u = userId || "anon";
  const w = workspaceId || "local";
  return `${DRAFT_PREFIX}:${u}:${w}:${noteId}`;
}

export function saveNoteDraft(userId, workspaceId, noteId, draft, ttlMs = DEFAULT_TTL_MS) {
  const key = getNoteDraftKey(userId, workspaceId, noteId);
  if (!key || !draft || typeof localStorage === "undefined") return false;
  try {
    const now = Date.now();
    const record = {
      id: noteId,
      userId: userId || null,
      workspaceId: workspaceId || null,
      title: typeof draft.title === "string" ? draft.title : "",
      content: typeof draft.content === "string" ? draft.content : "",
      updatedAt: typeof draft.updatedAt === "number" ? draft.updatedAt : now,
      expiresAt: now + ttlMs,
    };
    localStorage.setItem(key, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function loadNoteDraft(userId, workspaceId, noteId) {
  const key = getNoteDraftKey(userId, workspaceId, noteId);
  if (!key || typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      localStorage.removeItem(key);
      return null;
    }
    if (typeof parsed.expiresAt === "number" && Date.now() > parsed.expiresAt) {
      localStorage.removeItem(key);
      return null;
    }
    if ((parsed.userId ?? null) !== (userId || null) || (parsed.workspaceId ?? null) !== (workspaceId || null)) {
      return null;
    }
    return {
      title: typeof parsed.title === "string" ? parsed.title : "",
      content: typeof parsed.content === "string" ? parsed.content : "",
      updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0,
    };
  } catch {
    return null;
  }
}

export function clearNoteDraft(userId, workspaceId, noteId) {
  const key = getNoteDraftKey(userId, workspaceId, noteId);
  if (!key || typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}
