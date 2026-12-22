import { useEffect, useRef } from "react";
import { supabase } from "../supabase.js";
import { buildSnapshot, storedSession, writeSnapshot } from "./offlineStart.js";

const DELAY = 2500;

/** Průběžně ukládá zobrazený stav do zařízení (viz offlineStart.js); při odchodu z aplikace hned. */
export function useSnapshotSaver(ready, state) {
  const pending = useRef(null);
  const parts = Object.values(state);
  useEffect(() => {
    if (!ready) { pending.current = null; return undefined; }
    pending.current = state;
    const flush = () => {
      if (!pending.current) return;
      const next = pending.current;
      pending.current = null;
      // Po odhlášení už nic neukládat.
      if (storedSession(supabase.auth)?.user.id === next.userId) writeSnapshot(buildSnapshot(next));
    };
    const timer = setTimeout(flush, DELAY);
    const onHide = () => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", onHide);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", onHide); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- stav porovnáváme po částech
  }, [ready, ...parts]);
}
