const PERMISSION_PATTERNS = [
  /permission denied/i,
  /row-level security/i,
  /violates row-level security/i,
  /new row violates row-level security/i,
  /42501/i,
];

const AUTH_PATTERNS = [
  /jwt/i,
  /invalid token/i,
  /expired token/i,
  /not authenticated/i,
  /auth session missing/i,
];

// Znění se liší podle prohlížeče: Chrome, Safari (iPhone), Firefox.
const NETWORK_PATTERN = /failed to fetch|load failed|networkerror|network request failed|fetch failed/i;
const NETWORK_MESSAGE = "Server teď není dostupný. Zkontroluj připojení.";

/** Text s diakritikou je náš. Ostatní bývá anglická nebo technická hláška serveru. */
export const isCzech = (text) => /[ěščřžýáíéúůťďňó]/i.test(text || "");

const KNOWN = [
  [/invite is invalid or expired/i, "Pozvánka už neplatí."],
  [/insufficient permissions|only the workspace owner/i, "Na tohle nemáš v tomto prostoru oprávnění."],
  [/payload too large/i, "Je toho najednou moc, zkus kratší text."],
];

function collectErrorText(error) {
  if (!error) return "";
  if (typeof error === "string") return error;
  return [
    error.code,
    error.message,
    error.details,
    error.hint,
    error.error_description,
    error.status,
  ].filter(Boolean).join(" · ");
}

export function isPermissionError(error) {
  const text = collectErrorText(error);
  return PERMISSION_PATTERNS.some((pattern) => pattern.test(text));
}

export function isNetworkError(error) {
  return NETWORK_PATTERN.test(typeof error === "string" ? error : error?.message || "");
}

export function getFriendlyErrorMessage(error, fallback = "Operaci se nepodařilo dokončit") {
  const text = collectErrorText(error);
  if (!text) return fallback;

  if (isNetworkError(error)) return NETWORK_MESSAGE;
  if (isPermissionError(error)) {
    return "Na tohle nemáš v tomto prostoru oprávnění.";
  }
  if (AUTH_PATTERNS.some((pattern) => pattern.test(text)) || error?.status === 401) {
    return "Přihlášení vypršelo. Odhlas se a přihlas znovu.";
  }
  if (error?.code === "23505" || /duplicate key/i.test(text)) {
    return "Tento záznam už existuje.";
  }
  if (error?.code === "23503" || /foreign key/i.test(text)) {
    return "Navazující záznam už neexistuje nebo není dostupný.";
  }
  const known = KNOWN.find(([pattern]) => pattern.test(text));
  if (known) return known[1];
  const own = typeof error === "string" ? error : error?.message;
  return isCzech(own) ? own : fallback;
}

export function appendFriendlyError(baseMessage, error) {
  const friendly = getFriendlyErrorMessage(error, "");
  if (!friendly || friendly === baseMessage) return baseMessage;
  if (typeof error?.message === "string" && friendly === error.message) return baseMessage;
  if (typeof error === "string" && friendly === error) return baseMessage;
  return `${baseMessage}: ${friendly}`;
}

/** Text chyby pro uživatele. U výpadku sítě musí zůstat i to, co se neuložilo. */
export function reportMessage(message, error) {
  if (!error) return message;
  if (isNetworkError(error)) return message.includes(NETWORK_MESSAGE) ? message : appendFriendlyError(message, error);
  return getFriendlyErrorMessage(error, message);
}
