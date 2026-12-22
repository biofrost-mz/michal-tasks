import { accentPalette } from "./design/themeOptions.js";

// Barvy akcentu mají jediný zdroj v design/themeOptions.js.
export const paletteFor = (dk, key, customHex) => accentPalette(key, customHex, dk);

const theme = (dk, accentKey = "amber", customHex) => {
  const p = accentPalette(accentKey, customHex, dk);
  const accent = { accent: p.accent, accentH: p.accent2, accentBg: p.accent + "18", borderH: p.accent + "40" };
  return dk
    ? {
        bg: "#141719",
        bg2: "#181b1d",
        card: "#1d2123",
        cardH: "#272c2e",
        input: "#23282a",
        ...accent,
        text: "#eef2f0",
        text2: "#aab5b1",
        text3: "#8b9792",
        border: "#2e3436",
        shadow: "0 2px 8px #0005",
        kanban: "#0f1113",
        toast: "#272c2e",
      }
    : {
        bg: "#f8faf9",
        bg2: "#ffffff",
        card: "#ffffff",
        cardH: "#f0f4f2",
        input: "#f0f4f2",
        ...accent,
        text: "#13221c",
        text2: "#4e6058",
        text3: "#54655d",
        border: "#dde4e0",
        shadow: "0 2px 8px #0001",
        kanban: "#ebf0ed",
        toast: "#13221c",
      };
};

export default theme;
