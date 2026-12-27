import { useMemo, useState, useEffect } from "react";
import { usePrefsReload } from "./usePreferenceSync.js";

// Reload only on a matching preference update, never use another workspace's value.
export function useAppearance(key, read, initial, localEvent) {
  const [snapshot, setSnapshot] = useState(null);
  const refresh = () => setSnapshot({ key, value: read(key, initial) });
  usePrefsReload(key, refresh);
  useEffect(() => {
    if (!localEvent) return;
    const reload = () => setSnapshot({ key, value: read(key, initial) });
    window.addEventListener(localEvent, reload);
    return () => window.removeEventListener(localEvent, reload);
  }, [key, read, initial, localEvent]);
  return useMemo(() => snapshot?.key === key ? snapshot.value : read(key, initial),
    [key, snapshot, read, initial]);
}
