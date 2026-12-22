// Úkoly, které se nepodařilo odeslat na server (bez signálu, zavřená aplikace).
// Zůstávají v tomto zařízení oddělené podle uživatele a prostoru, dokud je server
// nepotvrdí nebo je uživatel nezahodí.
const keyOf = (userId, workspaceId) => `zentero:unsaved-tasks:${userId}:${workspaceId}`;

export function listUnsavedTasks(userId, workspaceId) {
  try {
    const items = JSON.parse(localStorage.getItem(keyOf(userId, workspaceId)));
    return Array.isArray(items) ? items.filter((t) => t?.id) : [];
  } catch {
    return [];
  }
}

function write(userId, workspaceId, items) {
  try {
    const key = keyOf(userId, workspaceId);
    if (items.length) localStorage.setItem(key, JSON.stringify(items));
    else localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/** Vrací false, když se do úložiště prohlížeče nepodařilo zapsat. */
export function putUnsavedTask(userId, workspaceId, task) {
  return write(userId, workspaceId, [
    ...listUnsavedTasks(userId, workspaceId).filter((t) => t.id !== task.id),
    task,
  ]);
}

export function removeUnsavedTask(userId, workspaceId, id) {
  return write(userId, workspaceId, listUnsavedTasks(userId, workspaceId).filter((t) => t.id !== id));
}
