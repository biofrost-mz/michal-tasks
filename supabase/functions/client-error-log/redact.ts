// Odstranění tajemství z chybových logů (obrana i proti starším klientům).
// Stejná pravidla jako src/utils/redact.js; test: redact.test.ts (Vitest).

const PARAM = /\b(access_token|refresh_token|provider_token|id_token|token|token_hash|invite|code|apikey|api_key|key|password|secret)=([^&#\s"']+)/gi;
const JWT = /\beyJ[\w-]{6,}\.[\w-]{6,}\.[\w-]{6,}/g;
const ZNT = /\bznt_[A-Za-z0-9_-]{6,}/g;
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi;

export function redactSecrets(text: string): string {
  return String(text)
    .replace(PARAM, (_m, k) => `${k}=[skryto]`)
    .replace(BEARER, "Bearer [skryto]")
    .replace(JWT, "[jwt]")
    .replace(ZNT, "znt_[skryto]");
}

export function safeUrl(href: string): string {
  if (!href) return href;
  try {
    const u = new URL(href);
    const hash = /^#[a-z][a-z0-9-]{0,40}$/i.test(u.hash) ? u.hash : "";
    return `${u.origin}${u.pathname}${hash}`;
  } catch {
    return redactSecrets(String(href).split(/[?#]/)[0]).slice(0, 300);
  }
}
