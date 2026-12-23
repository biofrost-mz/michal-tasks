import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useApp } from "../context/AppContext.jsx";
import { useToast } from "../components/Toast.jsx";
import { PREFS_APPLIED } from "../sync/usePreferenceSync.js";
import {
  applyNotificationState, deriveNotifications, nextMorning, readMuteUntil,
  readNotifState, restoreNotifState, writeMuteUntil, writeNotifState,
} from "../navigation/notifications.js";

// Zvonek i stránka Upozornění sdílejí stav přes jednoduchý odběr (přes `storage` mezi okny, po synchronizaci z jiného zařízení).
let version = 0;
const listeners = new Set();
const bump = () => { version += 1; listeners.forEach((fn) => fn()); };
const subscribe = (fn) => {
  listeners.add(fn);
  const onStorage = (e) => { if (e.key?.startsWith("zentero-notifications-v1:")) bump(); };
  window.addEventListener("storage", onStorage);
  window.addEventListener(PREFS_APPLIED, bump);
  return () => { listeners.delete(fn); window.removeEventListener("storage", onStorage); window.removeEventListener(PREFS_APPLIED, bump); };
};

/** Upozornění aktivního prostoru se stavem přihlášeného účtu. */
export function useNotifications() {
  const { tasks, quickTodos, projects, userId, activeWorkspaceId, loaded, updateTask } = useApp();
  const toast = useToast();
  const v = useSyncExternalStore(subscribe, () => version, () => 0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);

  const derived = useMemo(
    () => (loaded ? deriveNotifications({ tasks, quickTodos, projects, userId, now }) : []),
    [loaded, tasks, quickTodos, projects, userId, now],
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const state = useMemo(() => readNotifState(userId, activeWorkspaceId), [userId, activeWorkspaceId, v]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const muteUntil = useMemo(() => readMuteUntil(userId, activeWorkspaceId), [userId, activeWorkspaceId, v]);
  const muted = muteUntil > now;
  const { visible, all, unread } = useMemo(() => applyNotificationState(derived, state, now), [derived, state, now]);

  const update = useCallback((ids, patch) => {
    if (!ids.length) return;
    writeNotifState(userId, activeWorkspaceId, ids, patch);
    bump();
  }, [userId, activeWorkspaceId]);

  /** Akce, po které upozornění zmizí: ukáže hlášku s Vrátit. `change` = { task, patch } upraví i úkol. */
  const act = useCallback((ids, patch, title, change) => {
    if (!ids.length) return;
    const before = readNotifState(userId, activeWorkspaceId);
    const restore = () => { restoreNotifState(userId, activeWorkspaceId, ids, before); bump(); };
    update(ids, patch);
    let back = null;
    if (change) {
      const { task, patch: next } = change;
      const previous = Object.fromEntries(Object.keys(next).map((k) => [k, task[k] ?? null]));
      Promise.resolve(updateTask(task.id, next, { silent: true })).then((r) => { if (r?.ok === false && r.reason !== "noop") restore(); });
      back = () => updateTask(task.id, previous, { silent: true });
    }
    // Dokončení opakovaného úkolu už založilo další, vrácení by ho zdvojilo.
    const final = change?.patch.status === "done" && change.task.recurrence;
    toast(final ? title : {
      title,
      action: { label: "Vrátit", run: async () => {
        const result = await back?.();
        if (result?.ok === false && result.reason !== "noop") return result;
        restore();
        return { ok: true };
      } },
    }, "success");
  }, [userId, activeWorkspaceId, update, updateTask, toast]);

  const toggleMute = useCallback(() => {
    writeMuteUntil(userId, activeWorkspaceId, muted ? 0 : nextMorning(Date.now()));
    bump();
  }, [userId, activeWorkspaceId, muted]);

  return { items: visible, all, unread, muted, muteUntil, toggleMute, update, act, now };
}
