// Přístup k účtu (etapa 7): čisté funkce pro přihlášení, registraci, obnovu hesla,
// pozvánky a návrat na původní odkaz. Bez Supabase a bez Reactu.

export const RESEND_COOLDOWN_SECONDS = 45;

export function normalizeEmail(value) {
  return String(value || "").trim().toLowerCase();
}

export function isValidEmail(value) {
  return /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(value);
}

export function passwordChecklist(password) {
  const value = password || "";
  return [
    { label: "alespoň 10 znaků", ok: value.length >= 10 },
    { label: "malé i velké písmeno", ok: /[a-z]/.test(value) && /[A-Z]/.test(value) },
    { label: "číslo nebo symbol", ok: /[\d\W_]/.test(value) },
  ];
}

export function isPasswordStrongEnough(password) {
  return passwordChecklist(password).every((item) => item.ok);
}

/** Česká hláška pro chybu Supabase Auth. Nikdy nevrací surový anglický text. */
export function authErrorMessage(error, mode = "signin") {
  const message = String(error?.message || "").toLowerCase();
  const code = String(error?.code || "").toLowerCase();
  const status = error?.status;

  if (message.includes("rate limit") || message.includes("too many") || status === 429 || code.includes("rate_limit")) {
    return "Příliš mnoho pokusů. Zkus to prosím za chvíli znovu.";
  }
  if (message.includes("failed to fetch") || message.includes("network")) {
    return "Nepodařilo se spojit se serverem. Zkontroluj připojení a zkus to znovu.";
  }
  if (message.includes("email not confirmed") || code === "email_not_confirmed") {
    return "E-mail ještě není potvrzený. Otevři potvrzovací odkaz ze schránky.";
  }
  if (message.includes("already registered") || code === "user_already_exists") {
    return "Účet s tímto e-mailem už existuje. Přihlas se.";
  }
  if (message.includes("signups not allowed") || code === "otp_disabled") {
    return "K tomuto e-mailu nemáme účet. Zkontroluj adresu, nebo si vytvoř účet.";
  }
  if (message.includes("same password") || code === "same_password") {
    return "Nové heslo musí být jiné než dosavadní.";
  }
  if (message.includes("session missing") || message.includes("session_not_found") || code === "session_not_found") {
    return "Odkaz pro obnovu hesla vypršel. Pošli si nový.";
  }
  if (message.includes("weak") || code === "weak_password") {
    return "Heslo je příliš slabé. Zvol delší nebo méně běžné heslo.";
  }
  if (
    status === 400 ||
    message.includes("invalid login credentials") ||
    message.includes("invalid credentials") ||
    code === "invalid_credentials"
  ) {
    return mode === "signin" ? "Chybný e-mail nebo heslo." : "Údaje se nepodařilo ověřit. Zkontroluj je a zkus to znovu.";
  }
  if (mode === "signup") return "Registrace se nepodařila. Zkontroluj údaje a zkus to znovu.";
  if (mode === "magic") return "Odkaz se nepodařilo odeslat. Zkus to prosím znovu.";
  if (mode === "reset") return "Heslo se nepodařilo změnit. Zkus to prosím znovu.";
  return "Přihlášení se nepodařilo. Zkontroluj e-mail a heslo.";
}

// Stránky, na které se smí vrátit po přihlášení z e-mailu (#tasks, #project-detail?id=…).
const NEXT_RE = /^[a-z][a-z0-9-]{0,40}(\?id=[A-Za-z0-9-]{1,64})?$/;

/** Bezpečný cíl návratu z hashe aplikace, jinak null. */
export function safeNext(value) {
  const v = String(value || "").replace(/^#/, "");
  if (!NEXT_RE.test(v)) return null;
  return v === "dashboard" ? null : v;
}

function linkErrorMessage(code, description) {
  const text = `${code} ${description}`.toLowerCase();
  if (text.includes("expired") || text.includes("invalid")) return "Odkaz z e-mailu vypršel nebo už byl použit. Pošli si nový.";
  return "Odkaz z e-mailu se nepodařilo použít. Pošli si nový.";
}

/**
 * Co přinesla adresa při otevření: obnova hesla, pozvánka, chyba odkazu, cíl návratu.
 * Čte se hned při načtení modulu, dřív než Supabase nebo směrování adresu přepíše.
 */
export function parseAuthUrl(href) {
  let url;
  try { url = new URL(href); } catch { return { reset: false, invite: null, linkError: null, next: null }; }
  const query = url.searchParams;
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  const errorCode = hash.get("error_code") || hash.get("error") || query.get("error_code") || query.get("error");
  const errorDescription = hash.get("error_description") || query.get("error_description") || "";
  return {
    reset: query.get("reset") === "1" || hash.get("type") === "recovery",
    invite: query.get("invite") || null,
    linkError: errorCode ? linkErrorMessage(errorCode, errorDescription) : null,
    next: safeNext(query.get("next")),
  };
}

/** Adresa pro odkaz z e-mailu: zachová pozvánku a stránku, na kterou se má vrátit. */
export function authRedirectUrl(href, { reset = false } = {}) {
  const current = new URL(href);
  const url = new URL(current.origin + "/");
  if (reset) url.searchParams.set("reset", "1");
  const invite = current.searchParams.get("invite");
  if (invite) url.searchParams.set("invite", invite);
  const next = safeNext(current.searchParams.get("next")) || safeNext(current.hash);
  if (next) url.searchParams.set("next", next);
  return url.toString();
}

/** Adresa po přihlášení: bez auth parametrů, se stránkou z `next`. */
export function cleanedAfterLogin(href) {
  const url = new URL(href);
  const next = safeNext(url.searchParams.get("next"));
  url.searchParams.delete("next");
  url.searchParams.delete("reset");
  url.searchParams.delete("error");
  url.searchParams.delete("error_code");
  url.searchParams.delete("error_description");
  const search = url.searchParams.toString();
  const hash = next ? `#${next}` : (/^#(error|access_token)=/.test(url.hash) || url.hash.includes("error_code=") ? "" : url.hash);
  return { url: `${url.pathname}${search ? `?${search}` : ""}${hash}`, next };
}
