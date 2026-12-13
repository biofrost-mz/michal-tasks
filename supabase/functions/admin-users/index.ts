import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildCorsHeaders, jsonResponse } from "../_shared/ai.ts";
import { isPayloadTooLargeError, readJsonLimited } from "../_shared/validate.ts";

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

  const adminId = await assertAdmin(req);
  if (!adminId) return jsonResponse(req, { error: "Forbidden" }, 403);

  const url = new URL(req.url);
  const action = url.searchParams.get("action");

  // ── LIST ─────────────────────────────────────────────────────────────────
  if (req.method === "GET" && !action) {
    const { data: authUsers, error: authErr } = await supabase.auth.admin.listUsers({ perPage: 1000 });
    if (authErr) return jsonResponse(req, { error: authErr.message }, 500);

    const userIds = authUsers.users.map((u) => u.id);

    const [profilesRes, wsCountsRes, taskCountsRes] = await Promise.all([
      supabase.from("user_profiles").select("id, display_name, email, last_seen_at").in("id", userIds),
      supabase.from("workspace_members").select("user_id").in("user_id", userIds),
      supabase.rpc("get_admin_task_counts"),
    ]);

    const taskCounts = new Map<string, number>();
    for (const row of taskCountsRes.data ?? []) {
      if (row?.user_id) {
        taskCounts.set(row.user_id, Number(row.task_count) || 0);
      }
    }

    const profileMap = new Map((profilesRes.data ?? []).map((p) => [p.id, p]));
    const wsCounts = new Map<string, number>();
    for (const w of wsCountsRes.data ?? []) {
      wsCounts.set(w.user_id, (wsCounts.get(w.user_id) ?? 0) + 1);
    }

    const users = authUsers.users.map((u) => {
      const profile = profileMap.get(u.id);
      return {
        id: u.id,
        email: u.email ?? profile?.email ?? "",
        display_name: profile?.display_name ?? null,
        created_at: u.created_at,
        last_seen_at: profile?.last_seen_at ?? null,
        last_sign_in_at: u.last_sign_in_at ?? null,
        task_count: taskCounts.get(u.id) ?? 0,
        workspace_count: wsCounts.get(u.id) ?? 0,
        is_banned: u.banned_until ? new Date(u.banned_until) > new Date() : false,
      };
    });

    return jsonResponse(req, { users });
  }

  // ── ACTIONS ──────────────────────────────────────────────────────────────
  if (req.method === "POST") {
    let body: Record<string, unknown>;
    try {
      body = (await readJsonLimited(req)) as Record<string, unknown>;
    } catch (err) {
      if (isPayloadTooLargeError(err)) {
        return jsonResponse(req, { error: "Payload too large" }, 413);
      }
      return jsonResponse(req, { error: "Invalid JSON body" }, 400);
    }
    const effectiveAction = action || (typeof body.action === "string" ? body.action : undefined);
    const targetId = typeof body.user_id === "string" ? body.user_id : "";
    if (!targetId) return jsonResponse(req, { error: "user_id required" }, 400);
    if (targetId === adminId) return jsonResponse(req, { error: "Cannot act on yourself" }, 400);

    if (effectiveAction === "disable") {
      const { error } = await supabase.auth.admin.updateUserById(targetId, {
        ban_duration: "87600h", // 10 years = effectively permanent
      });
      if (error) return jsonResponse(req, { error: error.message }, 500);
      return jsonResponse(req, { ok: true });
    }

    if (effectiveAction === "enable") {
      const { error } = await supabase.auth.admin.updateUserById(targetId, {
        ban_duration: "none",
      });
      if (error) return jsonResponse(req, { error: error.message }, 500);
      return jsonResponse(req, { ok: true });
    }

    if (effectiveAction === "delete") {
      const { error } = await supabase.auth.admin.deleteUser(targetId);
      if (error) return jsonResponse(req, { error: error.message }, 500);
      return jsonResponse(req, { ok: true });
    }

    if (effectiveAction === "add_to_workspace") {
      const { workspace_id, role = "member" } = body;
      const allowedRoles = new Set(["owner", "admin", "member", "viewer"]);
      if (typeof workspace_id !== "string" || !workspace_id) return jsonResponse(req, { error: "workspace_id required" }, 400);
      if (typeof role !== "string" || !allowedRoles.has(role)) {
        return jsonResponse(req, { error: "Invalid role" }, 400);
      }
      const { error } = await supabase.from("workspace_members").upsert(
        { user_id: targetId, workspace_id, role },
        { onConflict: "user_id,workspace_id" }
      );
      if (error) return jsonResponse(req, { error: error.message }, 500);
      return jsonResponse(req, { ok: true });
    }

    return jsonResponse(req, { error: `Unknown action: ${effectiveAction}` }, 400);
  }

  return jsonResponse(req, { error: "Method not allowed" }, 405);
});
