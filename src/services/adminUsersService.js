// Globální správa účtů přes Edge funkci admin-users (jen systémový správce).
import { supabase } from "../supabase.js";

export const ROLE_LABEL = { owner: "Vlastník", admin: "Správce", member: "Člen", viewer: "Pozorovatel" };
export const ASSIGNABLE_ROLES = ["admin", "member", "viewer"];

export class AdminUsersError extends Error {
  constructor(message, reasons = [], status = 0) {
    super(message);
    this.name = "AdminUsersError";
    this.reasons = reasons;
    this.status = status;
  }
}

/** Z chyby supabase.functions.invoke vytáhne text a důvody odmítnutí (409). */
export async function readFunctionError(error, data) {
  if (data?.error) return new AdminUsersError(data.error, data.reasons || [], 200);
  const res = error?.context;
  if (res && typeof res.json === "function") {
    try {
      const body = await res.clone().json();
      if (body?.error) return new AdminUsersError(body.error, body.reasons || [], res.status);
    } catch {
      // tělo nebylo JSON
    }
    if (res.status === 403) return new AdminUsersError("Na správu účtů nemáš oprávnění.", [], 403);
  }
  return new AdminUsersError(error?.message || String(error || "Neznámá chyba"), [], res?.status || 0);
}

async function call(body, client) {
  const { data: { session } } = await client.auth.getSession();
  const { data, error } = await client.functions.invoke("admin-users", {
    headers: { Authorization: `Bearer ${session?.access_token}` },
    body,
  });
  if (error || data?.error) throw await readFunctionError(error, data);
  return data;
}

export async function listAdminUsers({ client = supabase } = {}) {
  const data = await call({ action: "list" }, client);
  return { users: data?.users ?? [], workspaces: data?.workspaces ?? [], me: data?.me ?? null };
}

export function adminUserAction(action, userId, extra = {}, { client = supabase } = {}) {
  return call({ action, user_id: userId, ...extra }, client);
}

/** Prostory, do kterých jde účet ještě přidat. */
export function addableWorkspaces(user, workspaces = []) {
  const member = new Set((user?.memberships || []).map((m) => m.workspace_id));
  return workspaces.filter((w) => !member.has(w.id));
}

export function matchesUser(user, query) {
  const fold = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const q = fold(query.trim());
  if (!q) return true;
  return [user.email, user.display_name, ...(user.memberships || []).map((m) => m.workspace_name)].some((v) => fold(v).includes(q));
}
