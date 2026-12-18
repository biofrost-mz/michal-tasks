// Nový obal (etapa 3). Zapnutý všude, včetně produkce (schváleno 18. 12. 2026).
// Nouzové vypnutí: VITE_NAV_PILOT=false (build) nebo ?nav=0 (jedno okno).
export const navPilot =
  import.meta.env.VITE_NAV_PILOT !== "false" &&
  new URLSearchParams(globalThis.location?.search).get("nav") !== "0";
