import { isNetworkError } from "../services/errorMessageService.js";

const key = ({ userId, workspaceId }) => `zentero:sync-log:${userId}:${workspaceId}`;
export const transient = (e) => isNetworkError(e) || [408, 429, 502, 503, 504].includes(e?.status)
  || ["40001", "40P01", "55P03", "PGRST003"].includes(e?.code);

export function readSyncLog(scope) {
  try {
    const rows = JSON.parse(localStorage.getItem(key(scope)));
    return Array.isArray(rows) ? rows.filter(r => Number.isFinite(r?.at)).slice(0, 40) : [];
  } catch { return []; }
}

// Žádný obsah změn, ID položek ani chybové zprávy serveru.
export function recordSync(scope, op, error, waiting = false) {
  if (!scope.userId || !scope.workspaceId) return;
  const reason = error?.code === "PT409" ? "Střet změn" : error?.code === "42501" ? "Oprávnění"
    : transient(error) ? "Dočasná chyba" : "Odmítnuto";
  const item = { at: Date.now(), waiting, reason,
    action: op.table === "quick_todos" ? "Rychlý seznam" : op.type === "tags" ? "Štítky" : op.type === "insert" ? "Nový úkol" : "Úkol" };
  try {
    localStorage.setItem(key(scope), JSON.stringify([item, ...readSyncLog(scope)].slice(0, 40)));
    window.dispatchEvent(new Event("zentero-sync-log"));
  } catch { /* Diagnostika nesmí přerušit zápis. */ }
}
