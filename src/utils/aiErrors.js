import { isCzech, isNetworkError } from "../services/errorMessageService.js";

const RETRY = "Zkus to za chvíli znovu.";
const has = (text, ...parts) => parts.some((part) => text.includes(part));

// Pořadí rozhoduje: první shoda vyhrává.
const KINDS = [
  { type: "network", severity: "warning", title: "AI teď není dostupná", message: "Zkontroluj připojení a zkus to znovu.",
    match: (s, t, e) => isNetworkError(e) || has(t, "failed to send a request") },
  { type: "auth", severity: "error", title: "AI vyžaduje nové přihlášení", message: "Odhlas se a znovu přihlas.",
    match: (s, t) => s === 401 || has(t, "unauthorized", "invalid token", "jwt") },
  { type: "not_deployed", severity: "error", title: "Tahle funkce AI není dostupná", message: RETRY,
    match: (s, t) => s === 404 || has(t, "not found", "není nasazena", "neni nasazena") },
  { type: "too_long", severity: "warning", title: "Na AI je toho najednou moc", message: "Zkus kratší text.",
    match: (s, t) => s === 413 || has(t, "payload too large") },
  { type: "rate_limit", severity: "warning", title: "AI má pro teď vyčerpaný limit", message: "Zkus to za hodinu.",
    match: (s, t) => s === 429 || has(t, "rate limit", "quota", "too many", "limit překročen") },
  { type: "model_overloaded", severity: "warning", title: "AI je teď přetížená", message: RETRY,
    match: (s, t) => s === 503 || has(t, "503", "unavailable", "high demand", "přetížen", "pretizen") },
  { type: "configuration", severity: "error", title: "AI není správně nastavená", message: "Pomůže správce aplikace.",
    match: (s, t) => has(t, "api key", "x-api-key", "server configuration", "chybí api", "chybi api", "chybí klíč", "chybi klic", "chybí konfigurace", "chybi konfigurace", "není nastaven", "neni nastaven") },
  { type: "parse", severity: "warning", title: "Odpověď AI nejde použít", message: "Zkus to znovu nebo zadání zjednoduš.",
    match: (s, t) => has(t, "json", "parse", "neočekávanou strukturu") },
  { type: "server", severity: "error", title: "AI se to nepovedlo", message: RETRY,
    match: (s, t) => s >= 500 || has(t, "non-2xx", "internal") },
];

/** Chyba AI pro uživatele: { type, severity, title, message }. Původní text zůstává v `raw` jen pro log. */
export function getAiErrorMessage(error, data = {}) {
  const raw = [data?.error, error?.message, error?.details, error?.hint, typeof error === "string" ? error : ""]
    .filter(Boolean).map(String).join(" ");
  // Edge funkce vrací stav v context (Response), ne přímo na chybě.
  const status = error?.status || error?.context?.status || data?.status;
  const kind = KINDS.find((item) => item.match(status, raw.toLowerCase(), error));
  if (kind) return { type: kind.type, severity: kind.severity, title: kind.title, message: kind.message, raw };
  const own = isCzech(raw) ? raw : RETRY;
  return { type: "unknown", severity: "error", title: "AI se to nepovedlo", message: own.length > 220 ? `${own.slice(0, 220)}…` : own, raw };
}

/** Totéž rovnou jako hláška pro toast(). */
export function aiToast(error, data) {
  const { title, message, severity } = getAiErrorMessage(error, data);
  return { title, description: message, type: severity };
}

export function parseAiJsonResult(raw) {
  if (typeof raw !== "string") return raw;
  const cleaned = raw.trim().replace(/^```[a-z]*\n?/i, "").replace(/```$/i, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch (error) {
    const enhanced = new Error("AI odpověď není validní JSON.");
    enhanced.cause = error;
    enhanced.raw = raw;
    throw enhanced;
  }
}
