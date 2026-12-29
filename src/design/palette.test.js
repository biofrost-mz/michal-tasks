import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACCENT_THEMES } from "../context/appearance.js";
import { paletteFor } from "../theme.js";
import { accentVars, actionColor, luminance } from "./themeOptions.js";

const VOLBY = ["green", "yellow", "sky", "violet", "amber", "emerald", "rose", "slate", "peach", "mono"];
const kontrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

describe("zvolená barva je v celé aplikaci stejná", () => {
  const boot = readFileSync("index.html", "utf8");
  it.each(VOLBY)("%s", accent => {
    for (const dark of [false, true]) {
      const barva = actionColor(accent, undefined, dark);
      expect(barva).toMatch(/^#[0-9a-f]{6}$/);
      expect(paletteFor(dark, accent).accent).toBe(barva);
      if (ACCENT_THEMES[accent]) expect(ACCENT_THEMES[accent][dark ? "dark" : "light"].accent).toBe(barva);
      const klic = accent === "sky" ? "blue" : accent;
      expect(boot).toContain(`html.${dark ? "dark" : "light"}[data-boot-accent="${klic}"] { --boot-action: ${barva}; }`);
    }
  });
  it("vlastní barva projde stejnou cestou", () => {
    expect(paletteFor(true, "custom", "#3366ff").accent).toBe(actionColor("custom", "#3366ff", true));
  });
});

it.each([...VOLBY, "custom"])("text na barvě %s je čitelný ve světlém i tmavém režimu", accent => {
  for (const dark of [false, true]) {
    const v = accentVars(accent, "#db427a", dark);
    expect(kontrast(v["--accent"], v["--on-accent"])).toBeGreaterThanOrEqual(4.5);
    // Hlavní plochy mají kontrastní text. Žlutý akcent používá tmavý text,
    // aby zůstal skutečně žlutý i ve světlém režimu.
    expect(kontrast(v["--accent-deep"], "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(kontrast(v["--accent-ink"], dark ? "#1d2123" : "#ffffff")).toBeGreaterThanOrEqual(4.5);
  }
});
