import { useEffect, useRef } from "react";

export const PREFS_APPLIED = "zentero:prefs-applied";
const EVERY_MS = 20_000;

/** Obrazovka, která drží nastavení ve stavu, ho po stažení z jiného zařízení načte znovu. */
export function usePrefsReload(storageKey, reload) {
  const latest = useRef(reload);
  useEffect(() => { latest.current = reload; });
  useEffect(() => {
    const onApplied = (event) => { if (event.detail.includes(storageKey)) latest.current(); };
    window.addEventListener(PREFS_APPLIED, onApplied);
    return () => window.removeEventListener(PREFS_APPLIED, onApplied);
  }, [storageKey]);
}

function announce(applied) {
  if (!applied.length) return;
  window.dispatchEvent(new CustomEvent(PREFS_APPLIED, { detail: applied }));
  for (const name of ["zentero:space-preferences", "zentero:profile-updated", "zentero:tag-preferences"]) window.dispatchEvent(new Event(name));
}

/** Slučuje nastavení po načtení dat, po návratu do aplikace, při odchodu a průběžně, když je vidět. */
export function usePreferenceSync({ userId, workspaceId, ready }) {
  useEffect(() => {
    if (!userId || !workspaceId || !ready) return undefined;
    let active = true, running = false;
    const run = async () => {
      if (!active || running || !navigator.onLine) return;
      running = true;
      try {
        const [{ syncPreferences }, api] = await Promise.all([import("./preferences.js"), import("../services/userPreferencesService.js")]);
        const sync = () => syncPreferences({ userId, workspaceId, api: { fetchAll: api.fetchUserPreferences, save: api.saveUserPreference } });
        const result = await (navigator.locks?.request ? navigator.locks.request("zentero:pref-sync", sync) : sync());
        announce(result.applied);
        if (result.unavailable) stop();
      } catch (error) {
        console.warn("nastavení:", error?.message || error);
      } finally {
        running = false;
      }
    };
    const timer = setInterval(() => { if (document.visibilityState === "visible") run(); }, EVERY_MS);
    function stop() {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", run);
      window.removeEventListener("online", run);
    }
    document.addEventListener("visibilitychange", run);
    window.addEventListener("online", run);
    run();
    return stop;
  }, [userId, workspaceId, ready]);
}
