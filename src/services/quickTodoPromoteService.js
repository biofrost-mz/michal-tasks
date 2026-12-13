// Bezpečný dvoufázový převod položky Rychlého seznamu (QuickTodo) na plný úkol:
// 1. Vytvoří úkol v databázi a počká na potvrzení (`persistPromise`).
// 2. Teprve po potvrzeném vytvoření archivuje původní QuickTodo a ověří výsledek.
// Při částečném selhání (úkol vytvořen, archivace selhala) uloží ID vytvořeného
// úkolu do lokální zotavovací stopy (per user+workspace+todoId), aby opakovaný pokus
// i po obnovení stránky dokončil pouze archivaci a nikdy nevytvořil duplicitní úkol.

const PROMOTE_PREFIX = "zentero:qt-promoted";
const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function getPromotedQuickTodoKey(userId, workspaceId, todoId) {
  if (!todoId) return null;
  return `${PROMOTE_PREFIX}:${userId || "anon"}:${workspaceId || "local"}:${todoId}`;
}

export function savePromotedQuickTodoRecord(userId, workspaceId, todoId, taskId, ttlMs = DEFAULT_TTL_MS) {
  const key = getPromotedQuickTodoKey(userId, workspaceId, todoId);
  if (!key || !taskId || typeof localStorage === "undefined") return false;
  try {
    const now = Date.now();
    localStorage.setItem(key, JSON.stringify({
      todoId,
      taskId,
      userId: userId || null,
      workspaceId: workspaceId || null,
      createdAt: now,
      expiresAt: now + ttlMs,
    }));
    return true;
  } catch {
    return false;
  }
}

export function loadPromotedQuickTodoRecord(userId, workspaceId, todoId) {
  const key = getPromotedQuickTodoKey(userId, workspaceId, todoId);
  if (!key || typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !parsed.taskId) {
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
      taskId: parsed.taskId,
      createdAt: parsed.createdAt || 0,
    };
  } catch {
    return null;
  }
}

export function clearPromotedQuickTodoRecord(userId, workspaceId, todoId) {
  const key = getPromotedQuickTodoKey(userId, workspaceId, todoId);
  if (!key || typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

function normalizeTagName(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export async function promoteQuickTodoToTask({
  todo,
  tags = [],
  userId = null,
  activeWorkspaceId = null,
  canEditContent = false,
  addTask,
  archiveQuickTodo,
  inFlightSet = null,
  isStillActive = () => true,
}) {
  if (!canEditContent) {
    return { ok: false, reason: "forbidden" };
  }
  if (!todo?.id || typeof addTask !== "function" || typeof archiveQuickTodo !== "function") {
    return { ok: false, reason: "invalid" };
  }
  if (inFlightSet?.has(todo.id)) {
    return { ok: false, reason: "in_flight" };
  }
  if (isStillActive && !isStillActive()) {
    return { ok: false, reason: "stale" };
  }

  inFlightSet?.add(todo.id);
  try {
    const existingRecord = loadPromotedQuickTodoRecord(userId, activeWorkspaceId, todo.id);
    let taskId = existingRecord?.taskId ?? null;
    const resumedFromPartial = Boolean(taskId);

    if (!taskId) {
      const todoTagsNorm = new Set((todo.tags || []).map(normalizeTagName));
      const matchedTagIds = (tags || [])
        .filter((tg) => todoTagsNorm.has(normalizeTagName(tg.name)))
        .map((tg) => tg.id);

      const created = addTask(
        {
          title: todo.text,
          description: todo.description || "",
          priority: todo.priority || null,
          dueDate: todo.dueDate || null,
          tagIds: matchedTagIds,
          status: "todo",
        },
        { silent: true, skipUndo: true },
      );

      if (!created?.id) {
        return { ok: false, stage: "create_task", reason: "create_failed" };
      }

      const createRes = created.persistPromise ? await created.persistPromise : { ok: true };
      if (!createRes?.ok) {
        return { ok: false, stage: "create_task", error: createRes?.error };
      }

      taskId = created.id;
      savePromotedQuickTodoRecord(userId, activeWorkspaceId, todo.id, taskId);
    }

    if (isStillActive && !isStillActive()) {
      return {
        ok: false,
        partial: true,
        stage: "archive_quick_todo",
        reason: "stale",
        taskId,
        resumedFromPartial,
      };
    }

    const archiveRes = await archiveQuickTodo(todo.id, { silent: true });
    if (!archiveRes?.ok) {
      return {
        ok: false,
        partial: true,
        stage: "archive_quick_todo",
        taskId,
        resumedFromPartial,
        error: archiveRes?.error,
      };
    }

    clearPromotedQuickTodoRecord(userId, activeWorkspaceId, todo.id);
    return { ok: true, taskId, resumedFromPartial };
  } finally {
    inFlightSet?.delete(todo.id);
  }
}
