export const tagsPilot =
  import.meta.env.VITE_TAGS_PILOT === "true" ||
  (import.meta.env.DEV &&
    import.meta.env.VITE_TAGS_PILOT !== "false" &&
    new URLSearchParams(globalThis.location?.search).get("tags") !== "0");
export const tagsTitle = tagsPilot ? "Štítky" : "Tagy";
