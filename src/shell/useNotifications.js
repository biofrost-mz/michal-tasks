import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useApp } from "../context/AppContext.jsx";
import {
  applyNotificationState, deriveNotifications, nextMorning, readMuteUntil,
  readNotifState, writeMuteUntil, writeNotifState,
} from "../navigation/notifications.js";

// Zvonek i stránka Upozornění sdílejí stav přes jednoduchý odběr (a přes `storage` mezi okny).
let version = 0;
const listeners = new Set();
const bump = () => { version += 1; listeners.forEach((fn) => fn()); };
const subscribe = (fn) => {
  listeners.add(fn);
  const onStorage = (e) => { if (e.key?.startsWith("zentero-notifications-v1:")) bump(); };
  window.addEventListener("storage", onStorage);
  return () => { listeners.delete(fn); window.removeEventListener("storage", onStorage); };
};

/** Upozornění aktivního prostoru se stavem přihlášeného účtu. */
export function useNotifications() {
  const { tasks, quickTodos, projects, userId, activeWorkspaceId, loaded } = useApp();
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

  const toggleMute = useCallback(() => {
    writeMuteUntil(userId, activeWorkspaceId, muted ? 0 : nextMorning(Date.now()));
    bump();
  }, [userId, activeWorkspaceId, muted]);

  return { items: visible, all, unread, muted, muteUntil, toggleMute, update, now };
}
