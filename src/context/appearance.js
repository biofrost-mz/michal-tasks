import {
  surfaceDefaults,
  normalizeSurfaces,
  visualSettings,
} from "../design/themeOptions.js";
import { fonts } from "../design/theme.js";
import { readSettings, writeSettings } from "./settingsStorage.js";

/* ─────────────────────────────────────────────
   Storage keys
───────────────────────────────────────────── */
export const SETTINGS_KEY = "mt3:settings";

const DEFAULT_UI_SETTINGS = {
  themeMode: "dark",
  accent: "amber",
  density: "comfortable",
  reducedMotion: false,
  defaultPage: "dashboard",
};

export const ACCENT_THEMES = {
  amber: {
    label: "Amber",
    dark: {
      accent: "#e3a850",
      accent2: "#d4923a",
      rgb: "227, 168, 80",
      soft: "rgba(227, 168, 80, 0.10)",
      glow: "rgba(227, 168, 80, 0.25)",
    },
    light: {
      accent: "#c58a36",
      accent2: "#b07a2d",
      rgb: "197, 138, 54",
      soft: "rgba(197, 138, 54, 0.08)",
      glow: "rgba(197, 138, 54, 0.20)",
    },
  },
  emerald: {
    label: "Emerald",
    dark: {
      accent: "#34d399",
      accent2: "#10b981",
      rgb: "52, 211, 153",
      soft: "rgba(52, 211, 153, 0.11)",
      glow: "rgba(52, 211, 153, 0.24)",
    },
    light: {
      accent: "#059669",
      accent2: "#047857",
      rgb: "5, 150, 105",
      soft: "rgba(5, 150, 105, 0.09)",
      glow: "rgba(5, 150, 105, 0.18)",
    },
  },
  sky: {
    label: "Sky",
    dark: {
      accent: "#38bdf8",
      accent2: "#0ea5e9",
      rgb: "56, 189, 248",
      soft: "rgba(56, 189, 248, 0.12)",
      glow: "rgba(56, 189, 248, 0.24)",
    },
    light: {
      accent: "#0284c7",
      accent2: "#0369a1",
      rgb: "2, 132, 199",
      soft: "rgba(2, 132, 199, 0.09)",
      glow: "rgba(2, 132, 199, 0.18)",
    },
  },
  rose: {
    label: "Rose",
    dark: {
      accent: "#fb7185",
      accent2: "#f43f5e",
      rgb: "251, 113, 133",
      soft: "rgba(251, 113, 133, 0.11)",
      glow: "rgba(251, 113, 133, 0.23)",
    },
    light: {
      accent: "#e11d48",
      accent2: "#be123c",
      rgb: "225, 29, 72",
      soft: "rgba(225, 29, 72, 0.08)",
      glow: "rgba(225, 29, 72, 0.16)",
    },
  },
  violet: {
    label: "Violet",
    dark: {
      accent: "#a78bfa",
      accent2: "#8b5cf6",
      rgb: "167, 139, 250",
      soft: "rgba(167, 139, 250, 0.11)",
      glow: "rgba(167, 139, 250, 0.22)",
    },
    light: {
      accent: "#7c3aed",
      accent2: "#6d28d9",
      rgb: "124, 58, 237",
      soft: "rgba(124, 58, 237, 0.08)",
      glow: "rgba(124, 58, 237, 0.16)",
    },
  },
  slate: {
    label: "Slate",
    dark: {
      accent: "#cbd5e1",
      accent2: "#94a3b8",
      rgb: "203, 213, 225",
      soft: "rgba(203, 213, 225, 0.10)",
      glow: "rgba(203, 213, 225, 0.16)",
    },
    light: {
      accent: "#475569",
      accent2: "#334155",
      rgb: "71, 85, 105",
      soft: "rgba(71, 85, 105, 0.08)",
      glow: "rgba(71, 85, 105, 0.12)",
    },
  },
};

const VALID_PAGES = new Set([
  "dashboard",
  "tasks",
  "quick-todos",
  "projects",
  "timeline",
  "notes",
]);

function normalizeUiSettings(raw) {
  const migratedTheme =
    raw?.themeMode ||
    (typeof raw?.dk === "boolean"
      ? raw.dk
        ? "dark"
        : "light"
      : DEFAULT_UI_SETTINGS.themeMode);
  return {
    ...DEFAULT_UI_SETTINGS,
    ...raw,
    themeMode: ["dark", "light", "system"].includes(migratedTheme)
      ? migratedTheme
      : DEFAULT_UI_SETTINGS.themeMode,
    accent: Object.hasOwn(ACCENT_THEMES, raw?.accent)
      ? raw.accent
      : DEFAULT_UI_SETTINGS.accent,
    density: ["comfortable", "compact"].includes(raw?.density)
      ? raw.density
      : DEFAULT_UI_SETTINGS.density,
    reducedMotion: !!raw?.reducedMotion,
    defaultPage: VALID_PAGES.has(raw?.defaultPage)
      ? raw.defaultPage
      : DEFAULT_UI_SETTINGS.defaultPage,
  };
}

const EXT = "zentero.ui.v1";
export const APPEARANCE_PILOT =
  import.meta.env.VITE_APPEARANCE_PILOT === "true" ||
  (import.meta.env.DEV &&
    import.meta.env.VITE_APPEARANCE_PILOT !== "false" &&
    new URLSearchParams(globalThis.location?.search).get("appearance") !== "0");

export const forest = {
  ...surfaceDefaults,
  themeMode: "system",
  accent: "green",
  density: "comfortable",
  font: "space",
  reducedMotion: false,
  reducedTransparency: false,
};
const fallback = {
  green: "emerald",
  yellow: "amber",
  peach: "rose",
  mono: "slate",
  custom: "emerald",
};
const isRecord = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export function appearanceOf(settings) {
  return Object.fromEntries(
    Object.keys(forest).map((key) => [key, settings[key]]),
  );
}

export function sameAppearance(a, b) {
  return Object.keys(forest).every((key) => a[key] === b[key]);
}

function readLibrary(raw) {
  if (!Array.isArray(raw)) return [];
  const ids = new Set();
  return raw.flatMap((item) => {
    if (
      !isRecord(item) ||
      typeof item.id !== "string" ||
      !item.id ||
      ids.has(item.id) ||
      typeof item.name !== "string" ||
      !item.name.trim() ||
      !isRecord(item.values)
    )
      return [];
    ids.add(item.id);
    const v = item.values;
    const values = visualSettings({
      ...normalizeSurfaces(v),
      font:
        Object.hasOwn(fonts, v.font) || v.font === "original"
          ? v.font
          : forest.font,
      accent:
        Object.hasOwn(ACCENT_THEMES, v.accent) ||
        Object.hasOwn(fallback, v.accent)
          ? v.accent
          : forest.accent,
      themeMode: ["system", "dark", "light"].includes(v.themeMode)
        ? v.themeMode
        : "system",
      density: v.density === "compact" ? "compact" : "comfortable",
    });
    return [{ id: item.id, name: item.name.trim().slice(0, 48), values }];
  });
}
export function resolveSettings(raw, userId, pilot) {
  const { [EXT]: profiles, ...shared } = raw ?? {};
  const legacy = normalizeUiSettings(shared);
  const settings = {
    ...legacy,
    ...surfaceDefaults,
    font: "original",
    reducedTransparency: false,
    themes: [],
    pilotActive: Boolean(pilot && userId),
  };
  if (!pilot || !userId) return settings;
  if (raw == null) return { ...settings, ...forest };
  const extra = profiles?.[userId];
  if (!isRecord(extra)) return settings;
  Object.assign(settings, normalizeSurfaces(extra));
  settings.themes = readLibrary(extra.themes);
  if (Object.hasOwn(fonts, extra.font)) settings.font = extra.font;
  if (extra.reducedTransparency === true) settings.reducedTransparency = true;
  if (
    Object.hasOwn(fallback, extra.accent) &&
    fallback[extra.accent] === legacy.accent
  )
    settings.accent = extra.accent;
  return settings;
}

// One atomic update keeps the old fields readable by older clients. Never replace
// other accounts' extensions or unknown keys when editing just one preference.
function mergeSettings(raw, userId, pilot, patch, current) {
  const next = { ...raw };
  const changes =
    raw == null && pilot && userId
      ? { ...appearanceOf(current), ...patch }
      : patch;
  for (const key of ["themeMode", "density", "reducedMotion", "defaultPage"]) {
    if (Object.hasOwn(changes, key)) next[key] = changes[key];
  }
  if (changes.accent) next.accent = fallback[changes.accent] ?? changes.accent;
  if (
    userId &&
    (changes.accent ||
      changes.font ||
      "reducedTransparency" in changes ||
      changes.themes ||
      Object.keys(surfaceDefaults).some((k) => k in changes))
  ) {
    const extra = { ...next[EXT]?.[userId] };
    if (changes.accent) {
      if (Object.hasOwn(fallback, changes.accent))
        extra.accent = changes.accent;
      else delete extra.accent;
    }
    if (changes.font) extra.font = changes.font;
    if (pilot) {
      if (changes.themes) extra.themes = readLibrary(changes.themes);
      for (const field of Object.keys(surfaceDefaults)) {
        if (Object.hasOwn(changes, field)) extra[field] = changes[field];
      }
    }
    if ("reducedTransparency" in changes)
      extra.reducedTransparency = changes.reducedTransparency;
    if (Object.keys(extra).length || next[EXT]?.[userId])
      next[EXT] = { ...next[EXT], [userId]: extra };
  }
  return next;
}

export async function readProfile(key) {
  const result = await readSettings(key);
  if (
    !result.ok ||
    (result.value != null &&
      (!isRecord(result.value) ||
        (EXT in result.value && !isRecord(result.value[EXT]))))
  ) {
    return { ok: false, reason: "read" };
  }
  return result;
}

// Serialize quick theme toggles and explicit saves. Web Locks also protects
// read/compare/write across tabs that support the API.
let queue = Promise.resolve();
export function persistSettings({ key, userId, pilot, patch, expected }) {
  async function change() {
    const result = await readProfile(key);
    if (!result.ok) return result;
    const current = resolveSettings(result.value, userId, pilot);
    const conflict =
      expected?.themes && patch?.themes
        ? JSON.stringify(current.themes) !== JSON.stringify(expected.themes)
        : expected && !sameAppearance(current, expected);
    if (conflict) return { ok: false, reason: "conflict", value: result.value };
    const changes = typeof patch === "function" ? patch(current) : patch;
    const value = mergeSettings(result.value, userId, pilot, changes, current);
    const saved = await writeSettings(key, value);
    return saved.ok ? { ok: true, value } : { ok: false, reason: "write" };
  }
  queue = queue
    .then(() =>
      globalThis.navigator?.locks?.request
        ? navigator.locks.request(key, change)
        : change(),
    )
    .catch(() => ({ ok: false, reason: "write" }));
  return queue;
}
