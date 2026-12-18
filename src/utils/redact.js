// Odstranění tajemství z textů, které opouštějí aplikaci (chybové logy, exporty).
// Stejná pravidla má server v supabase/functions/client-error-log/redact.ts.

const PARAM = /\b(access_token|refresh_token|provider_token|id_token|token|token_hash|invite|code|apikey|api_key|key|password|secret)=([^&#\s"']+)/gi;
const JWT = /\beyJ[\w-]{6,}\.[\w-]{6,}\.[\w-]{6,}/g;
const ZNT = /\bznt_[A-Za-z0-9_-]{6,}/g;
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi;

/** Skryje tokeny v libovolném textu. */
export function redactSecrets(text) {
  if (text == null) return text;
  return String(text)
    .replace(PARAM, (_, k) => `${k}=[skryto]`)
    .replace(BEARER, "Bearer [skryto]")
    .replace(JWT, "[jwt]")
    .replace(ZNT, "znt_[skryto]");
}

/** Adresa bez dotazu; z hashe zůstane jen název stránky aplikace (#tasks). */
export function safeUrl(href) {
  if (!href) return null;
  try {
    const u = new URL(href);
    const hash = /^#[a-z][a-z0-9-]{0,40}$/i.test(u.hash) ? u.hash : "";
    return `${u.origin}${u.pathname}${hash}`;
  } catch {
    return redactSecrets(String(href).split(/[?#]/)[0]).slice(0, 300);
  }
}
