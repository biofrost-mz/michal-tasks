// Bezpečný dvoufázový převod položky Rychlého seznamu (QuickTodo) na plný úkol:
// 1. Vytvoří úkol v databázi a počká na potvrzení (`persistPromise`).
// 2. Pokud je vybraný den práce, uloží úkol do osobního plánu.
// 3. Teprve po potvrzeném vytvoření a naplánování archivuje původní QuickTodo a ověří výsledek.
// Při částečném selhání (úkol vytvořen, archivace selhala) uloží ID vytvořeného
// úkolu a stav plánování do lokální zotavovací stopy (per user+workspace+todoId).
// Opakovaný pokus dokončí zbývající kroky bez duplicitního úkolu.

const PROMOTE_PREFIX = "zentero:qt-promoted";
const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function getPromotedQuickTodoKey(userId, workspaceId, todoId) {
  if (!todoId) return null;
  return `${PROMOTE_PREFIX}:${userId || "anon"}:${workspaceId || "local"}:${todoId}`;
}

export function savePromotedQuickTodoRecord(userId, workspaceId, todoId, taskId, ttlMs = DEFAULT_TTL_MS, progress = {}) {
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
      ...progress,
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
      ...(parsed.planDate ? { planDate: parsed.planDate, planSaved: parsed.planSaved === true } : {}),
      ...(parsed.tagsSynced === false ? { tagsSynced: false } : {}),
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

function fnv1a32(input, seed) {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * Odvodí stabilní deterministické UUIDv5-formátované ID cílového úkolu z `todoId` a `workspaceId`.
 * Umožní opakovanému pokusu po ztrátě odpovědi nebo při nedostupném localStorage
 * dohledat stejný řádek v DB (PK `tasks.id`) a zabránit duplicitnímu insertu.
 */
export function derivePromotedTaskId(todoId, workspaceId = null) {
  const input = `${workspaceId || "local"}:${String(todoId || "")}`;
  const p1 = fnv1a32(`0:${input}`, 0x811c9dc5);
  const p2 = fnv1a32(`1:${input}`, 0x9e3779b1);
  const p3 = fnv1a32(`2:${input}`, 0x85ebca6b);
  const p4 = fnv1a32(`3:${input}`, 0xc2b2ae35);

  const bytes = new Uint8Array(16);
  const parts = [p1, p2, p3, p4];
  parts.forEach((val, idx) => {
    bytes[idx * 4] = (val >>> 24) & 0xff;
    bytes[idx * 4 + 1] = (val >>> 16) & 0xff;
    bytes[idx * 4 + 2] = (val >>> 8) & 0xff;
    bytes[idx * 4 + 3] = val & 0xff;
  });

  // UUID v5 verze (0101xxxx) a RFC 4122 varianta (10xxxxxx)
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function normalizeTagName(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export async function promoteQuickTodoToTask({
  todo,
  taskOptions = null,
  tags = [],
  userId = null,
  activeWorkspaceId = null,
  canEditContent = false,
  addTask,
  archiveQuickTodo,
  scheduleTask,
  findTaskById = null,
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
    const deterministicTaskId = derivePromotedTaskId(todo.id, activeWorkspaceId);
    const existingRecord = loadPromotedQuickTodoRecord(userId, activeWorkspaceId, todo.id);
    let taskId = existingRecord?.taskId ?? null;
    let resumedFromPartial = Boolean(taskId);
    let tagsSynced = existingRecord?.tagsSynced ?? true;
    const planDate = existingRecord?.planDate || taskOptions?.planDate || "";
    let planSaved = existingRecord?.planSaved === true;
    const progress = () => ({
      ...(planDate ? { planDate, planSaved } : {}),
      ...(tagsSynced === false ? { tagsSynced: false } : {}),
    });
    const remember = () => savePromotedQuickTodoRecord(
      userId, activeWorkspaceId, todo.id, taskId, DEFAULT_TTL_MS, progress(),
    );

    const isValidTargetTask = (row) => (
      Boolean(row?.id)
      && row.status !== "deleted"
      && (!activeWorkspaceId || !row.workspace_id || row.workspace_id === activeWorkspaceId)
    );

    if (typeof findTaskById === "function") {
      const lookupId = taskId || deterministicTaskId;
      let existingTask = null;
      try {
        existingTask = await findTaskById(lookupId, activeWorkspaceId);
      } catch (verifyError) {
        // Při nejasném výsledku ověření v DB nearchivujeme původní QuickTodo ani nezakládáme duplicitní úkol.
        return {
          ok: false,
          partial: Boolean(taskId),
          stage: "verify_task",
          ...(taskId ? { taskId } : {}),
          error: verifyError,
        };
      }

      if (isStillActive && !isStillActive()) {
        return { ok: false, reason: "stale" };
      }

      if (isValidTargetTask(existingTask)) {
        taskId = existingTask.id;
        resumedFromPartial = true;
        remember();
      } else {
        // Stale recovery záznam (úkol v DB neexistuje nebo byl smazán) vyčistíme před založením nového.
        if (taskId) {
          clearPromotedQuickTodoRecord(userId, activeWorkspaceId, todo.id);
        }
        taskId = null;
        resumedFromPartial = false;
        tagsSynced = true;
        planSaved = false;
      }
    }

    if (!taskId) {
      if (isStillActive && !isStillActive()) {
        return { ok: false, reason: "stale" };
      }
      const todoTagsNorm = new Set((todo.tags || []).map(normalizeTagName));
      const matchedTagIds = (tags || [])
        .filter((tg) => todoTagsNorm.has(normalizeTagName(tg.name)))
        .map((tg) => tg.id);

      const created = addTask(
        {
          id: deterministicTaskId,
          title: todo.text,
          description: todo.description || "",
          priority: todo.priority || null,
          dueDate: todo.dueDate || null,
          tagIds: matchedTagIds,
          status: "todo",
          ...(taskOptions ? {
            projectId: taskOptions.projectId || null,
            estimateMinutes: taskOptions.estimateMinutes || null,
            assigneeUserId: taskOptions.assigneeUserId || null,
            status: ["doing", "waiting"].includes(taskOptions.status) ? taskOptions.status : "todo",
            ...(taskOptions.status === "waiting" && taskOptions.waitingFor ? { waitingFor: taskOptions.waitingFor } : {}),
            ...(taskOptions.tagIds ? { tagIds: taskOptions.tagIds } : {}),
            ...(taskOptions.remindAt ? { remindAt: taskOptions.remindAt } : {}),
            ...(taskOptions.recurrence ? { recurrence: taskOptions.recurrence } : {}),
          } : {}),
        },
        { silent: true, skipUndo: true },
      );

      if (!created?.id) {
        return { ok: false, stage: "create_task", reason: "create_failed" };
      }

      const createRes = created.persistPromise ? await created.persistPromise : { ok: true };
      if (!createRes?.ok) {
        // Zkontrolujeme, zda insert v DB přesto neproběhl (např. ztracená odpověď nebo 23505 duplicate).
        if (typeof findTaskById === "function") {
          try {
            const recoveredTask = await findTaskById(created.id, activeWorkspaceId);
            if (isValidTargetTask(recoveredTask)) {
              taskId = recoveredTask.id;
              resumedFromPartial = true;
            }
          } catch {
            // DB potvrzení se nepodařilo získat -> nearchivujeme QuickTodo, ať nedojde ke ztrátě.
          }
        }
        if (!taskId) {
          return { ok: false, stage: "create_task", error: createRes?.error };
        }
      } else {
        taskId = created.id;
        if (createRes?.data?.tagsPersisted === false) {
          tagsSynced = false;
        }
      }

      remember();
    }

    if (isStillActive && !isStillActive()) {
      return {
        ok: false,
        partial: true,
        stage: "archive_quick_todo",
        reason: "stale",
        taskId,
        resumedFromPartial,
        ...(tagsSynced === false ? { tagsSynced: false } : {}),
      };
    }

    if (planDate && !planSaved) {
      try {
        planSaved = (await scheduleTask?.(taskId, planDate)) === true;
      } catch {
        planSaved = false;
      }
      if (!planSaved) {
        return { ok: false, partial: true, stage: "schedule_task", taskId };
      }
      remember();
      if (!isStillActive()) {
        return { ok: false, partial: true, stage: "archive_quick_todo", reason: "stale", taskId };
      }
    }

    const archiveRes = await archiveQuickTodo(todo.id, { silent: true });
    if (!archiveRes?.ok) {
      return {
        ok: false,
        partial: true,
        stage: "archive_quick_todo",
        taskId,
        resumedFromPartial,
        ...(tagsSynced === false ? { tagsSynced: false } : {}),
        error: archiveRes?.error,
      };
    }

    clearPromotedQuickTodoRecord(userId, activeWorkspaceId, todo.id);
    return {
      ok: true,
      taskId,
      ...(planDate ? { planDate } : {}),
      resumedFromPartial,
      ...(tagsSynced === false ? { tagsSynced: false } : {}),
    };
  } finally {
    inFlightSet?.delete(todo.id);
  }
}
