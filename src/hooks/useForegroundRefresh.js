import { useEffect, useRef } from "react";

const MIN_INTERVAL_MS = 10_000;

/**
 * Po návratu do aplikace potichu obnoví data. iOS aplikaci na pozadí uspí a živé
 * spojení mezitím změny z druhého zařízení nepředá.
 */
export function useForegroundRefresh(enabled, refresh) {
  const refreshRef = useRef(refresh);
  const lastRef = useRef(0);
  useEffect(() => { refreshRef.current = refresh; }, [refresh]);

  useEffect(() => {
    if (!enabled) return undefined;
    lastRef.current = Date.now();
    const run = () => {
      lastRef.current = Date.now();
      refreshRef.current();
    };
    const onReturn = () => {
      if (document.visibilityState === "visible" && Date.now() - lastRef.current >= MIN_INTERVAL_MS) run();
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    window.addEventListener("pageshow", onReturn);
    window.addEventListener("online", run);
    return () => {
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("pageshow", onReturn);
      window.removeEventListener("online", run);
    };
  }, [enabled]);
}
