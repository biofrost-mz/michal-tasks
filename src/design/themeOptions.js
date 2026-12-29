export const patterns = {
  waves: "Vlny",
  contour: "Vrstevnice",
  dots: "Tečky",
  grid: "Mřížka",
  rays: "Paprsky",
  none: "Bez vzoru",
};
export const materials = {
  plain: "Plný",
  matte: "Matný",
  glass: "Liquid Glass",
};
export const backgrounds = {
  neutral: "Neutrální",
  warm: "Teplé",
  cool: "Studené",
  tint: "Tónované",
  ink: "Kontrastní",
};
export const themes = {
  Forest: ["system", "green", "space", "glass", "waves", "neutral"],
  Solar: ["dark", "yellow", "outfit", "matte", "rays", "neutral"],
  Ocean: ["light", "sky", "inter", "glass", "contour", "cool"],
  Midnight: ["dark", "violet", "space", "glass", "dots", "ink"],
  Paper: ["light", "amber", "inter", "plain", "grid", "warm"],
  Peach: ["light", "peach", "outfit", "matte", "waves", "warm"],
  Mono: ["system", "mono", "inter", "plain", "none", "ink"],
};
// Klíče zůstávají kvůli uloženým nastavením, v aplikaci se ukazují tyhle názvy.
export const themeNames = {
  Forest: "Les",
  Solar: "Slunce",
  Ocean: "Oceán",
  Midnight: "Půlnoc",
  Paper: "Papír",
  Peach: "Broskev",
  Mono: "Černobílý",
};
export function preset(name) {
  const [themeMode, accent, font, material, pattern, background] = themes[name];
  return {
    themeMode,
    accent,
    font,
    material,
    pattern,
    background,
    intensity: 50,
  };
}
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export function luminance(hex) {
  const [r, g, b] = rgb(hex)
    .map((v) => v / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function readable(hex, dark) {
  const values = rgb(hex);
  for (let i = 0; i <= 100; i += 2) {
    const c =
      "#" +
      values
        .map((n) =>
          Math.round(n + (((dark ? 255 : 0) - n) * i) / 100)
            .toString(16)
            .padStart(2, "0"),
        )
        .join("");
    if (dark ? luminance(c) >= 0.38 : luminance(c) <= 0.115) return c;
  }
}

export const surfaceDefaults = {
  material: "glass",
  pattern: "waves",
  intensity: 50,
  background: "neutral",
  size: 100,
  customHex: "#db427a",
};
export const isHex = (value) =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
// Jediný zdroj zvolené barvy pro celou aplikaci: [světlý režim, tmavý režim].
// Stejné hodnoty používá úvodní obrazovka v index.html (hlídá palette.test.js).
const accentColors = {
  green: ["#00783d", "#49e68a"],
  // Yellow stays visibly yellow in the light theme. The previous brown fallback
  // made the selected swatch and primary actions look like amber.
  yellow: ["#e6cc00", "#ffdb37"],
  sky: ["#03649c", "#52caff"],
  blue: ["#03649c", "#52caff"],
  violet: ["#6536c9", "#c9a1ff"],
  amber: ["#92560b", "#f9b555"],
  emerald: ["#007258", "#40deb0"],
  rose: ["#b71448", "#ff8fad"],
  slate: ["#455268", "#c5d0dc"],
  peach: ["#ac4229", "#ff9f87"],
  mono: ["#181a1e", "#f4f4f5"],
};
export function actionColor(accent, hex, dark) {
  if (accent === "custom" && isHex(hex)) return readable(hex, dark);
  return Object.hasOwn(accentColors, accent)
    ? accentColors[accent][Number(dark)]
    : undefined;
}
const toHex = (values) =>
  "#" + values.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("");
export function accentPalette(accent, hex, dark) {
  const known = actionColor(accent, hex, dark) ? accent : "green";
  const color = actionColor(known, hex, dark);
  const triplet = rgb(color).join(", ");
  return {
    accent: color,
    accent2: toHex(rgb(color).map((n) => n * 0.88)),
    rgb: triplet,
    soft: `rgba(${triplet}, ${dark ? 0.12 : 0.09})`,
    glow: `rgba(${triplet}, ${dark ? 0.24 : 0.18})`,
    on: dark ? "#060a09" : luminance(color) > 0.35 ? "#172016" : "#ffffff",
    // Hlavní plochy jsou v obou režimech tmavé: sytý podklad a světlá kresba.
    // Keep large hero surfaces dark enough for white text while controls use
    // the saturated yellow above.
    deep: known === "yellow" ? "#806d00" : actionColor(known, hex, false),
    bright: actionColor(known, hex, true),
  };
}
export function accentVars(accent, hex, dark) {
  const p = accentPalette(accent, hex, dark);
  return {
    "--accent": p.accent,
    "--accent-ink": accent === "yellow" && !dark ? "#594b00" : p.accent,
    "--accent-2": p.accent2,
    "--accent-rgb": p.rgb,
    "--accent-soft": p.soft,
    "--accent-glow": p.glow,
    "--on-accent": p.on,
    "--accent-deep": p.deep,
    "--accent-bright": p.bright,
  };
}
function bounded(value, min, max, fallback) {
  return Number.isInteger(value) && value >= min && value <= max
    ? value
    : fallback;
}
export function normalizeSurfaces(raw) {
  return {
    material: Object.hasOwn(materials, raw.material)
      ? raw.material
      : surfaceDefaults.material,
    pattern: Object.hasOwn(patterns, raw.pattern)
      ? raw.pattern
      : surfaceDefaults.pattern,
    background: Object.hasOwn(backgrounds, raw.background)
      ? raw.background
      : surfaceDefaults.background,
    size: bounded(raw.size, 90, 125, 100),
    intensity: bounded(raw.intensity, 0, 100, 50),
    customHex: isHex(raw.customHex)
      ? raw.customHex.toLowerCase()
      : surfaceDefaults.customHex,
  };
}
export function visualSettings(settings) {
  const { accent, density, font, themeMode } = settings;
  return { accent, density, font, themeMode, ...normalizeSurfaces(settings) };
}
export function matchesTheme(settings, values) {
  return Object.entries(values).every(
    ([key, v]) =>
      (key === "customHex" && values.accent !== "custom") ||
      settings[key] === v,
  );
}
export function validateName(name, library, id) {
  const normalized = name.trim().normalize("NFC");
  if (!normalized) return "Doplň název motivu.";
  if (normalized.length > 48) return "Použij nejvýše 48 znaků.";
  const names = [
    ...Object.keys(themes),
    ...Object.values(themeNames),
    ...library.filter((t) => t.id !== id).map((t) => t.name),
  ];
  return names.some(
    (existing) =>
      existing.localeCompare(normalized, "cs", { sensitivity: "accent" }) === 0,
  )
    ? "Tento název už používáš."
    : "";
}
