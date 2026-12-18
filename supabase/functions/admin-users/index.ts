import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildCorsHeaders, jsonResponse } from "../_shared/ai.ts";
import { isPayloadTooLargeError, readJsonLimited } from "../_shared/validate.ts";
import {
  deleteBlockers,
  disableBlockers,
  membershipChangeError,
  membershipRemoveError,
  type Membership,
  type OwnedCounts,
} from "./policy.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function assertAdmin(req: Request): Promise<string | null> {
  const token = req.headers.get("Authorization")?.replace("Bearer ", "");
  if (!token) return null;
  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user) return null;
  const { data } = await supabase.from("app_admins").select("user_id").eq("user_id", user.id).maybeSingle();
  return data ? user.id : null;
}

async function isSystemAdmin(userId: string): Promise<boolean> {
  const { data } = await supabase.from("app_admins").select("user_id").eq("user_id", userId).maybeSingle();
  return Boolean(data);
}

async function allMemberships(): Promise<Membership[]> {
  const { data, error } = await supabase.from("workspace_members").select("workspace_id, user_id, role");
  if (error) throw error;
  return (data ?? []) as Membership[];
}

async function countWhere(table: string, column: string, value: string): Promise<number> {
  const { count, error } = await supabase.from(table).select("id", { count: "exact", head: true }).eq(column, value);
  if (error) throw error;
  return count ?? 0;
}

async function ownedCounts(userId: string): Promise<OwnedCounts> {
  const [tasks, projects, notes, quick_todos, attachments, assigned] = await Promise.all([
    countWhere("tasks", "owner", userId),
    countWhere("projects", "owner", userId),
    countWhere("notes", "owner", userId),
    countWhere("quick_todos", "owner", userId),
    countWhere("attachments", "owner", userId),
    countWhere("tasks", "assignee_user_id", userId),
  ]);
  return { tasks, projects, notes, quick_todos, attachments, assigned };
}

const refuse = (req: Request, reasons: string[]) =>
  jsonResponse(req, { error: reasons.join(" "), reasons }, 409);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        ...buildCorsHeaders(req),
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      },
    });
  }
  if (req.method !== "GET" && req.method !== "POST") {
    return jsonResponse(req, { error: "Method not allowed" }, 405);
  }

  const adminId = await assertAdmin(req);
  if (!adminId) return jsonResponse(req, { error: "Forbidden" }, 403);

  const url = new URL(req.url);
  const action = url.searchParams.get("action");

  try {
    // ── LIST ───────────────────────────────────────────────────────────────
    // supabase.functions.invoke posílá bez těla POST; seznam je GET nebo POST bez akce.
    let body: Record<string, unknown> = {};
    if (req.method === "POST") {
      try {
        body = ((await readJsonLimited(req)) ?? {}) as Record<string, unknown>;
      } catch (err) {
        if (isPayloadTooLargeError(err)) return jsonResponse(req, { error: "Payload too large" }, 413);
        body = {};
      }
    }
    const effectiveAction = action || (typeof body.action === "string" ? body.action : undefined);

    if (!effectiveAction || effectiveAction === "list") {
      const { data: authUsers, error: authErr } = await supabase.auth.admin.listUsers({ perPage: 1000 });
      if (authErr) return jsonResponse(req, { error: authErr.message }, 500);
      const userIds = authUsers.users.map((u) => u.id);

      const [profilesRes, memberships, workspacesRes, taskCountsRes, adminsRes] = await Promise.all([
        supabase.from("user_profiles").select("id, display_name, email, last_seen_at").in("id", userIds),
        allMemberships(),
        supabase.from("workspaces").select("id, name"),
        supabase.rpc("get_admin_task_counts"),
        supabase.from("app_admins").select("user_id"),
      ]);

      const taskCounts = new Map<string, number>();
      for (const row of taskCountsRes.data ?? []) {
        if (row?.user_id) taskCounts.set(row.user_id, Number(row.task_count) || 0);
      }
      const profileMap = new Map((profilesRes.data ?? []).map((p) => [p.id, p]));
      const wsName = new Map((workspacesRes.data ?? []).map((w) => [w.id, w.name]));
      const admins = new Set((adminsRes.data ?? []).map((a) => a.user_id));

      const workspaces = (workspacesRes.data ?? []).map((w) => ({
        id: w.id,
        name: w.name,
        member_count: memberships.filter((m) => m.workspace_id === w.id).length,
      })).sort((a, b) => String(a.name).localeCompare(String(b.name), "cs"));

      const users = authUsers.users.map((u) => {
        const profile = profileMap.get(u.id);
        const own = memberships
          .filter((m) => m.user_id === u.id)
          .map((m) => ({ workspace_id: m.workspace_id, workspace_name: wsName.get(m.workspace_id) ?? "Neznámý prostor", role: m.role }));
        return {
          id: u.id,
          email: u.email ?? profile?.email ?? "",
          display_name: profile?.display_name ?? null,
          created_at: u.created_at,
          last_seen_at: profile?.last_seen_at ?? null,
          last_sign_in_at: u.last_sign_in_at ?? null,
          task_count: taskCounts.get(u.id) ?? 0,
          workspace_count: own.length,
          memberships: own,
          is_system_admin: admins.has(u.id),
          is_banned: u.banned_until ? new Date(u.banned_until) > new Date() : false,
        };
      });

      return jsonResponse(req, { users, workspaces, me: adminId });
    }

    // ── ACTIONS ────────────────────────────────────────────────────────────
    if (req.method !== "POST") return jsonResponse(req, { error: "Method not allowed" }, 405);
    const targetId = typeof body.user_id === "string" ? body.user_id : "";
    if (!targetId) return jsonResponse(req, { error: "user_id required" }, 400);
    if (targetId === adminId) return jsonResponse(req, { error: "Na vlastní účet tady akce nelze použít." }, 400);
    const targetIsAdmin = await isSystemAdmin(targetId);

    if (effectiveAction === "disable") {
      const reasons = disableBlockers({ targetIsAdmin });
      if (reasons.length) return refuse(req, reasons);
      const { error } = await supabase.auth.admin.updateUserById(targetId, { ban_duration: "87600h" });
      if (error) return jsonResponse(req, { error: error.message }, 500);
      return jsonResponse(req, { ok: true });
    }

    if (effectiveAction === "enable") {
      const { error } = await supabase.auth.admin.updateUserById(targetId, { ban_duration: "none" });
      if (error) return jsonResponse(req, { error: error.message }, 500);
      return jsonResponse(req, { ok: true });
    }

    if (effectiveAction === "delete") {
      // Smazání účtu kaskádou maže jeho úkoly, projekty a přílohy i ve sdílených prostorech
      // (FK owner → auth.users ON DELETE CASCADE). Proto jen prázdný účet bez vlastnictví.
      const [memberships, owned] = await Promise.all([allMemberships(), ownedCounts(targetId)]);
      const reasons = deleteBlockers({ targetIsAdmin, memberships, userId: targetId, owned });
      if (reasons.length) return refuse(req, reasons);
      const { error } = await supabase.auth.admin.deleteUser(targetId);
      if (error) return jsonResponse(req, { error: error.message }, 500);
      return jsonResponse(req, { ok: true });
    }

    if (effectiveAction === "add_to_workspace" || effectiveAction === "remove_from_workspace") {
      const workspaceId = typeof body.workspace_id === "string" ? body.workspace_id : "";
      if (!workspaceId) return jsonResponse(req, { error: "workspace_id required" }, 400);
      const [{ data: ws }, { data: current }] = await Promise.all([
        supabase.from("workspaces").select("id").eq("id", workspaceId).maybeSingle(),
        supabase.from("workspace_members").select("workspace_id, user_id, role")
          .eq("workspace_id", workspaceId).eq("user_id", targetId).maybeSingle(),
      ]);

      if (effectiveAction === "remove_from_workspace") {
        const err = membershipRemoveError({ current: (current as Membership) ?? null });
        if (err) return refuse(req, [err]);
        const { error } = await supabase.from("workspace_members").delete()
          .eq("workspace_id", workspaceId).eq("user_id", targetId).neq("role", "owner");
        if (error) return jsonResponse(req, { error: error.message }, 500);
        return jsonResponse(req, { ok: true });
      }

      const role = body.role ?? "member";
      const err = membershipChangeError({ role, current: (current as Membership) ?? null, workspaceExists: Boolean(ws) });
      if (err) return refuse(req, [err]);
      const { error } = await supabase.from("workspace_members").upsert(
        { user_id: targetId, workspace_id: workspaceId, role },
        { onConflict: "user_id,workspace_id" },
      );
      if (error) return jsonResponse(req, { error: error.message }, 500);
      return jsonResponse(req, { ok: true });
    }

    return jsonResponse(req, { error: `Unknown action: ${effectiveAction}` }, 400);
  } catch (err) {
    console.error("admin-users:", err instanceof Error ? err.message : err);
    return jsonResponse(req, { error: "Interní chyba správy uživatelů." }, 500);
  }
});
