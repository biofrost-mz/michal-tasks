// Pilot nového obalu (etapa 3). Ve vývoji zapnutý (vypnout ?nav=0),
// v produkci jen s VITE_NAV_PILOT=true – stejně jako ostatní piloty design systému.
export const navPilot =
  import.meta.env.VITE_NAV_PILOT === "true" ||
  (import.meta.env.DEV &&
    import.meta.env.VITE_NAV_PILOT !== "false" &&
    new URLSearchParams(globalThis.location?.search).get("nav") !== "0");
