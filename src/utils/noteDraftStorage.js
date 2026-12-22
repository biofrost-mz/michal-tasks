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
    // Verze poznámky na serveru, ze které koncept vychází.
    if (typeof draft.baseRevision === "string") record.baseRevision = draft.baseRevision;
    if (typeof draft.status === "string") record.status = draft.status;
    if (typeof draft.icon === "string") record.icon = draft.icon;
    if (Array.isArray(draft.tags)) record.tags = draft.tags;
    if (draft.primaryProjectId !== undefined) record.primaryProjectId = draft.primaryProjectId;
    if (draft.primaryTaskId !== undefined) record.primaryTaskId = draft.primaryTaskId;
    if (Array.isArray(draft.extraProjectIds)) record.extraProjectIds = draft.extraProjectIds;
    if (Array.isArray(draft.extraTaskIds)) record.extraTaskIds = draft.extraTaskIds;
    localStorage.setItem(key, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

function parseDraftRecord(parsed) {
  return {
    id: typeof parsed.id === "string" ? parsed.id : "",
    title: typeof parsed.title === "string" ? parsed.title : "",
    content: typeof parsed.content === "string" ? parsed.content : "",
    updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0,
    ...(typeof parsed.baseRevision === "string" ? { baseRevision: parsed.baseRevision } : {}),
    ...(typeof parsed.status === "string" ? { status: parsed.status } : {}),
    ...(typeof parsed.icon === "string" ? { icon: parsed.icon } : {}),
    ...(Array.isArray(parsed.tags) ? { tags: parsed.tags } : {}),
    ...(parsed.primaryProjectId !== undefined ? { primaryProjectId: parsed.primaryProjectId } : {}),
    ...(parsed.primaryTaskId !== undefined ? { primaryTaskId: parsed.primaryTaskId } : {}),
    ...(Array.isArray(parsed.extraProjectIds) ? { extraProjectIds: parsed.extraProjectIds } : {}),
    ...(Array.isArray(parsed.extraTaskIds) ? { extraTaskIds: parsed.extraTaskIds } : {}),
  };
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
    return parseDraftRecord(parsed);
  } catch {
    return null;
  }
}

export function listNoteDrafts(userId, workspaceId) {
  if (typeof localStorage === "undefined") return [];
  const prefix = `${DRAFT_PREFIX}:${userId || "anon"}:${workspaceId || "local"}:`;
  const results = [];
  const expiredOrCorruptKeys = [];
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(prefix)) continue;
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== "object") {
          expiredOrCorruptKeys.push(key);
          continue;
        }
        if (typeof parsed.expiresAt === "number" && Date.now() > parsed.expiresAt) {
          expiredOrCorruptKeys.push(key);
          continue;
        }
        if ((parsed.userId ?? null) !== (userId || null) || (parsed.workspaceId ?? null) !== (workspaceId || null)) {
          continue;
        }
        const record = parseDraftRecord(parsed);
        if (!record.id) record.id = key.slice(prefix.length);
        results.push(record);
      } catch {
        expiredOrCorruptKeys.push(key);
      }
    }
    for (const badKey of expiredOrCorruptKeys) {
      try {
        localStorage.removeItem(badKey);
      } catch {
        // ignore storage errors
      }
    }
  } catch {
    return [];
  }
  results.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return results;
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
