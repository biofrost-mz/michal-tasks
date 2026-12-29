import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { supabase } from "../supabase.js";
import { requireSession } from "../boot/offlineStart.js";
import * as quickTodoService from "../services/quickTodoService.js";
import * as taskService from "../services/taskService.js";
import { flushOutbox, onOutboxChange, waitingOps } from "./outbox.js";

const RETRY_MS = 30_000;
const LONG_WAIT_MS = 5_000;

export function sendOp(op, { userId, workspaceId }) {
  if (op.table === "quick_todos") {
    if (op.type === "insert") return quickTodoService.insertQuickTodo(op.payload, userId, workspaceId);
    if (op.type === "delete") return quickTodoService.deleteQuickTodoDB(op.id, workspaceId, { allowMissing: true });
    return quickTodoService.updateQuickTodoDB(op.id, op.payload, workspaceId);
  }
  if (op.type === "tags") return taskService.syncTaskTags(op.id, op.payload.prev, op.payload.next, userId);
  return taskService.updateTaskDB(op.id, op.payload, null, workspaceId, op.before);
}

/** Odesílá čekající změny: po načtení dat, po připojení a pak každých 30 s. Nové úkoly jdou první. */
export function useOutbox({ pendingCreates = 0, userId, workspaceId, dataLoadedAt, enabled, retryUnsavedTasks, refreshSilently, reportError, toast }) {
  const stored = useSyncExternalStore(onOutboxChange, () =>
    (userId && workspaceId ? JSON.stringify(waitingOps({ userId, workspaceId })) : "[]"));
  const waiting = useMemo(() => JSON.parse(stored), [stored]);
  const running = useRef(null);
  const latest = useRef({});
  useEffect(() => { latest.current = { userId, workspaceId, enabled, retryUnsavedTasks, refreshSilently, reportError, toast }; });

  const flush = useCallback(({ silent = true } = {}) => {
    if (running.current) return running.current;
    const { userId: user, workspaceId: space, enabled: allowed } = latest.current;
    if (!user || !space || !allowed) return Promise.resolve();
    const scope = { userId: user, workspaceId: space };
    const same = () => latest.current.userId === user && latest.current.workspaceId === space;
    running.current = (async () => {
      try {
        await requireSession(supabase.auth, user);
        await latest.current.retryUnsavedTasks({ silent });
        if (!same()) return;
        const waited = waitingOps(scope).some((op) => Date.now() - op.at > LONG_WAIT_MS);
        const { saved, dropped, left } = await flushOutbox(scope, (op) => sendOp(op, scope));
        if (!same()) return;
        if (dropped.length) {
          latest.current.reportError("Některé změny už nešlo uložit, položka se mezitím změnila jinde.");
          latest.current.refreshSilently();
        } else if (saved && !left && waited) latest.current.toast("Změny jsou odeslané", "success");
      } catch (error) {
        console.warn("outbox:", error?.message || error);
      }
    })().finally(() => { running.current = null; });
    return running.current;
  }, []);

  useEffect(() => { if (dataLoadedAt && enabled) flush(); }, [dataLoadedAt, enabled, flush]);

  // Změna, která čekala jen na předchozí zápis téže položky, odejde hned; jinak zkoušet po 30 s.
  const count = waiting.length;
  const tried = useRef(false);
  useEffect(() => {
    if (!count && !pendingCreates) { tried.current = false; return undefined; }
    const attempt = () => { if (navigator.onLine) flush(); };
    const first = count && !tried.current ? setTimeout(attempt, 0) : undefined;
    tried.current = count > 0;
    const timer = setInterval(attempt, RETRY_MS);
    window.addEventListener("online", attempt);
    return () => { clearTimeout(first); clearInterval(timer); window.removeEventListener("online", attempt); };
  }, [count, pendingCreates, flush]);

  return { waitingChanges: waiting, flushChanges: flush };
}
