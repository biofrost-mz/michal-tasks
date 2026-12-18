import {
  useState,
  useCallback,
  useMemo,
  useEffect,
  useRef,
  useSyncExternalStore,
  useLayoutEffect,
} from "react";
import {
  SETTINGS_KEY,
  APPEARANCE_PILOT,
  readProfile,
  resolveSettings,
  persistSettings,
  ACCENT_THEMES,
} from "./appearance.js";
import { paletteFor } from "../theme.js";

const darkQuery = "(prefers-color-scheme: dark)";
function subscribe(listener) {
  const mq = window.matchMedia?.(darkQuery);
  mq?.addEventListener?.("change", listener);
  return () => mq?.removeEventListener?.("change", listener);
}
function systemPrefersDark() {
  return window.matchMedia?.(darkQuery).matches ?? true;
}

// Sync theme class + CSS tokens to document.documentElement
function applySettings(settings, dk) {
  const root = document.documentElement;
  root.classList.toggle("dark", dk);
  root.classList.toggle("light", !dk);

  // Accent tokeny (přepíší fallback v tokens.css)
  const palette =
    ACCENT_THEMES[settings.accent]?.[dk ? "dark" : "light"] ??
    paletteFor(dk, settings.accent, settings.customHex);
  root.style.setProperty("--accent", palette.accent);
  root.style.setProperty("--accent-2", palette.accent2);
  root.style.setProperty("--accent-rgb", palette.rgb);
  root.style.setProperty("--accent-soft", palette.soft);
  root.style.setProperty("--accent-glow", palette.glow);

  // Color tokeny — nastavíme inline aby přebily tokens.css pro daný mód
  // (tokens.css řeší .dark/.light, tady jen accent-dependent border-h)
  root.style.setProperty(
    "--border-h",
    `color-mix(in srgb, ${palette.accent} ${dk ? 28 : 35}%, transparent)`,
  );
  root.dataset.density = settings.density;
  root.dataset.motion = settings.reducedMotion ? "reduced" : "full";
  if (settings.reducedTransparency) root.dataset.transparency = "reduced";
  else delete root.dataset.transparency;
  if (settings.pilotActive) {
    root.dataset.uiMaterial = settings.material;
    root.dataset.uiBackground = settings.background;
    root.dataset.uiPattern = settings.pattern;
    root.style.setProperty("--ui-intensity", String(settings.intensity / 100));
    root.style.setProperty("--ui-size", String(settings.size / 100));
    if (
      import.meta.env.DEV ||
      import.meta.env.VITE_APPEARANCE_PILOT === "true"
    ) {
      void import("../design/surfaces.css");
    }
  } else {
    delete root.dataset.uiMaterial;
    delete root.dataset.uiBackground;
    delete root.dataset.uiPattern;
    root.style.removeProperty("--ui-size");
    root.style.removeProperty("--ui-intensity");
  }
  if (settings.font === "original") delete root.dataset.uiFont;
  else {
    root.dataset.uiFont = settings.font;
    if (
      import.meta.env.DEV ||
      import.meta.env.VITE_APPEARANCE_PILOT === "true"
    ) {
      void import("../design/fonts.css");
    }
  }
}

export function useUiPreferences(
  userId,
  { key = SETTINGS_KEY, pilot = APPEARANCE_PILOT, onLoad } = {},
) {
  const [profile, setProfile] = useState({ status: "loading", raw: null });
  const serial = useRef({ id: 0 });
  const started = useRef(false);
  const settings = useMemo(
    () =>
      resolveSettings(profile.raw, userId, pilot && profile.status === "ready"),
    [profile, userId, pilot],
  );
  const prefersDark = useSyncExternalStore(
    subscribe,
    systemPrefersDark,
    () => true,
  );
  const dk =
    settings.themeMode === "system"
      ? prefersDark
      : settings.themeMode === "dark";

  useLayoutEffect(() => applySettings(settings, dk), [settings, dk]);

  // Load UI settings
  const reload = useCallback(async () => {
    const id = ++serial.current.id;
    const result = await readProfile(key);
    if (serial.current.id !== id) return;
    if (!result.ok) {
      setProfile((prev) => ({ ...prev, status: "error" }));
      return;
    }
    setProfile({ status: "ready", raw: result.value });
    if (!started.current) {
      started.current = true;
      onLoad?.(resolveSettings(result.value, null, false));
    }
  }, [key, onLoad]);

  useEffect(() => {
    const request = serial.current;
    let active = true;
    queueMicrotask(() => {
      if (active) void reload();
    });
    function sync(event) {
      if (event.key === key || event.key === null) void reload();
    }
    window.addEventListener("storage", sync);
    return () => {
      active = false;
      request.id++;
      window.removeEventListener("storage", sync);
    };
  }, [key, reload]);

  // Save UI preferences
  // Loading defaults after a failed read must not overwrite the stored profile.
  const save = useCallback(
    async (patch, expected) => {
      const id = ++serial.current.id;
      const result = await persistSettings({
        key,
        userId,
        pilot,
        patch,
        expected,
      });
      if (serial.current.id === id) {
        if (result.ok || result.reason === "conflict")
          setProfile({ status: "ready", raw: result.value });
        else if (profile.status === "loading") void reload();
      } else if (result.ok) {
        // An intervening storage event may have read the previous value.
        void reload();
      }
      return result;
    },
    [key, userId, pilot, profile.status, reload],
  );

  const updateUiSettings = useCallback(
    async (patch) => {
      const result = await save(patch);
      if (!result.ok) console.warn("Nastavení se nepodařilo uložit.");
      return result.ok;
    },
    [save],
  );

  const setDk = useCallback(
    (next) =>
      updateUiSettings({
        themeMode: (typeof next === "function" ? next(dk) : next)
          ? "dark"
          : "light",
      }),
    [dk, updateUiSettings],
  );

  return {
    uiSettings: settings,
    dk,
    setDk,
    updateUiSettings,
    saveAppearance: save,
    settingsStatus: profile.status,
    reloadSettings: reload,
  };
}
