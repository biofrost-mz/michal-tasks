// Render only. Never write normalized values back to mt3:settings.
export const accents = {
  green: "Zelená",
  yellow: "Žlutá",
  blue: "Modrá",
  violet: "Fialová",
  amber: "Jantarová",
  emerald: "Smaragdová",
  rose: "Malinová",
  slate: "Břidlicová",
};
export const fonts = {
  space: "Space Grotesk",
  inter: "Inter",
  outfit: "Outfit",
};

export function themeAttributes(settings = {}, prefersDark = false) {
  const { accent, font, density, reducedMotion, reducedTransparency, dk } =
    settings ?? {};
  const legacyMode =
    typeof dk === "boolean" ? (dk ? "dark" : "light") : "system";
  const mode = settings?.themeMode ?? legacyMode;
  return {
    "data-zt": "",
    "data-mode":
      mode === "dark" || (mode !== "light" && prefersDark) ? "dark" : "light",
    "data-accent":
      accent === "sky"
        ? "blue"
        : ["peach", "mono", "custom"].includes(accent) ||
            Object.hasOwn(accents, accent)
          ? accent
          : "green",
    "data-font":
      font === "original" || Object.hasOwn(fonts, font) ? font : "space",
    "data-density": density === "compact" ? "compact" : "comfortable",
    "data-motion": reducedMotion === true ? "reduced" : "full",
    "data-transparency": reducedTransparency === true ? "reduced" : "full",
  };
}
