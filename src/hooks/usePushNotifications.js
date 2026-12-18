import { useState, useEffect, useRef, useCallback } from "react";
import { useApp } from "../context/AppContext.jsx";
import {
  inspectDevice,
  enableDevice,
  disableDevice,
} from "../services/pushDevice.js";

export function usePushNotifications(active = true) {
  const { userId, activeWorkspaceId } = useApp();
  const [snapshot, setSnapshot] = useState(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const request = useRef(null);
  const scope = JSON.stringify([userId, activeWorkspaceId]);
  const device = snapshot?.scope === scope ? snapshot : { phase: "checking" };
  const refresh = useCallback(async () => {
    if (!active || !userId || !activeWorkspaceId || busy.current) return;
    const id = Symbol();
    request.current = id;
    try {
      const data = await inspectDevice(userId, activeWorkspaceId);
      if (request.current === id) setSnapshot({ ...data, scope });
    } catch {
      if (request.current === id) setSnapshot({ phase: "error", scope });
    }
  }, [active, userId, activeWorkspaceId, scope]);
  useEffect(() => {
    if (!active || pending) return;
    const update = () => {
      if (!document.hidden) void refresh();
    };
    void refresh();
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      request.current = null;
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [active, pending, refresh]);

  async function change(on) {
    if (busy.current || !userId || !activeWorkspaceId || !device.reg) return;
    busy.current = true;
    request.current = null;
    setPending(true);
    try {
      if (on) return await enableDevice(userId, activeWorkspaceId, device.reg);
      await disableDevice(userId, activeWorkspaceId, device);
    } catch {
      throw Error("Změnu odběru se nepodařilo dokončit. Ověř stav zařízení.");
    } finally {
      busy.current = false;
      setSnapshot(null);
      setPending(false);
    }
  }
  return {
    phase: device.phase,
    refresh,
    loading: pending || device.phase === "checking",
    supported: !!device.reg || device.phase === "denied",
    permission:
      device.phase === "denied"
        ? "denied"
        : globalThis.Notification?.permission,
    subscribed: device.phase === "on",
    subscribe: () => change(true),
    unsubscribe: () => change(false),
  };
}
