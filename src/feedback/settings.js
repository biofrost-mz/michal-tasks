// Oznámení a potvrzení (etapa 9) leží nad AppProvider (AppContext je sám používá),
// proto si vzhled čtou přímo z uloženého nastavení (motiv a akcent bez účtu).
import { resolveSettings } from "../context/appearance.js";

export function readFeedbackSettings() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem("mt3:settings") || "null"); } catch { raw = null; }
  return resolveSettings(raw, null, false);
}
