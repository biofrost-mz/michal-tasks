// Shared API token verification helpers (no Deno globals so Vitest can test directly).

export const WRITER_ROLES = new Set(["owner", "admin", "member"]);

export const TOKEN_SCOPES = {
  INBOX_WRITE: "inbox:write",
  WORKSPACE_READ: "workspace:read",
  WORKSPACE_WRITE: "workspace:write",
  NOTES_READ: "notes:read",
} as const;

export const API_SCOPES = [
  TOKEN_SCOPES.WORKSPACE_READ,
  TOKEN_SCOPES.WORKSPACE_WRITE,
  TOKEN_SCOPES.NOTES_READ,
] as const;

export type ApiScope = (typeof API_SCOPES)[number];

export interface TokenRow {
  id: string;
  user_id: string;
  workspace_id: string | null;
  token_type?: string | null;
  scopes?: string[] | null;
  expires_at?: string | null;
  revoked_at?: string | null;
}

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function extractToken(req: Request, { allowBearer = false } = {}): string {
  const apiKey = req.headers.get("x-api-key")?.trim();
  if (apiKey) return apiKey;
  if (allowBearer) {
    const auth = req.headers.get("authorization") || "";
    if (auth.toLowerCase().startsWith("bearer ")) {
      return auth.slice(7).trim();
    }
  }
  return "";
}

export function isTokenExpired(tokenRow: Pick<TokenRow, "expires_at">, now = new Date()): boolean {
  if (!tokenRow.expires_at) return false;
  const expMs = Date.parse(tokenRow.expires_at);
  if (Number.isNaN(expMs)) return true;
  return expMs <= now.getTime();
}

export function getEffectiveScopes(tokenRow: Pick<TokenRow, "token_type" | "scopes">): string[] {
  if (Array.isArray(tokenRow.scopes) && tokenRow.scopes.length > 0) {
    return tokenRow.scopes;
  }
  // Backward compatibility for legacy rows created before scopes existed.
  if (!tokenRow.token_type || tokenRow.token_type === "inbox_webhook") {
    return [TOKEN_SCOPES.INBOX_WRITE];
  }
  return [];
}

export function isInboxWebhookToken(tokenRow: Pick<TokenRow, "token_type" | "scopes">): boolean {
  const tokenType = tokenRow.token_type ?? "inbox_webhook";
  if (tokenType !== "inbox_webhook") return false;
  return getEffectiveScopes(tokenRow).includes(TOKEN_SCOPES.INBOX_WRITE);
}

export function isMultiWorkspaceApiToken(tokenRow: Pick<TokenRow, "token_type" | "scopes">): boolean {
  return tokenRow.token_type === "api";
}

export function hasScope(scopes: readonly string[], required: string): boolean {
  return scopes.includes(required);
}

export function canWriteRole(role: string | null | undefined): boolean {
  return typeof role === "string" && WRITER_ROLES.has(role);
}
