import { isIconImage } from "../design/iconImage.js";
import { supabase } from "../supabase.js";
import { canChangeMemberRole, canEditWorkspace, canInviteMembers } from "./permissionService.js";
import { uuid4 } from "../utils.js";
import { derivePromotedTaskId } from "./quickTodoPromoteService.js";

const WORKSPACE_ROLES = new Set(["owner", "admin", "member", "viewer"]);
const INVITE_ROLES = new Set(["admin", "member", "viewer"]);

function sanitizeWorkspaceName(name) {
  const trimmed = String(name ?? "").trim();
  if (!trimmed) throw new Error("Doplň název prostoru.");
  return trimmed;
}

function normalizeWorkspaceRoleLocal(role) {
  return WORKSPACE_ROLES.has(role) ? role : "viewer";
}

function assertInviteRole(role) {
  if (!INVITE_ROLES.has(role)) throw new Error("Neplatná role pozvánky.");
  return role;
}

function assertMemberWriteRole(role) {
  if (!WORKSPACE_ROLES.has(role) || role === "owner") throw new Error("Neplatná role člena.");
  return role;
}

function isRpcMissing(error, fnName) {
  return error?.code === "42883" || error?.code === "PGRST202" ||
    new RegExp(`could not find.*${fnName}`, "i").test(error?.message || "");
}

export function normalizeWorkspace(m) {
  return {
    id: m.workspaces.id,
    name: m.workspaces.name,
    role: m.role,
    identity: m.workspaces.identity ?? null,
    createdAt: m.workspaces.created_at ? new Date(m.workspaces.created_at).getTime() : Date.now(),
  };
}

export async function fetchWorkspaces(userId) {
  const { data, error } = await supabase
    .from("workspace_members")
    .select("role, joined_at, workspaces(id, name, created_at, created_by, identity)")
    .eq("user_id", userId);
  if (error) throw error;
  return (data || []).map((m) => ({
    id: m.workspaces.id,
    name: m.workspaces.name,
    role: m.role,
    identity: m.workspaces.identity ?? null,
    joinedAt: m.joined_at ? new Date(m.joined_at).getTime() : 0,
    createdAt: m.workspaces.created_at ? new Date(m.workspaces.created_at).getTime() : Date.now(),
  }));
}

export async function fetchMembers(wsId) {
  const { data: members, error } = await supabase
    .from("workspace_members")
    .select("user_id, role, joined_at")
    .eq("workspace_id", wsId);
  if (error) throw error;
  const list = members || [];
  let profileMap = {};
  if (list.length > 0) {
    try {
      const { data: profiles } = await supabase
        .from("user_profiles")
        .select("id, email, display_name")
        .in("id", list.map((m) => m.user_id));
      (profiles || []).forEach((p) => { profileMap[p.id] = p; });
    } catch (_) { /* user_profiles not created yet */ }
  }
  return list.map((m) => ({
    userId: m.user_id,
    role: m.role,
    joinedAt: m.joined_at,
    email: profileMap[m.user_id]?.email ?? null,
    displayName: profileMap[m.user_id]?.display_name ?? null,
  }));
}

export async function renameWorkspace(workspaceId, name, currentUserRole = "viewer") {
  if (!canEditWorkspace(currentUserRole)) throw new Error("Prostor může přejmenovat jen vlastník.");
  const trimmed = sanitizeWorkspaceName(name);
  const { error } = await supabase.from("workspaces").update({ name: trimmed }).eq("id", workspaceId);
  if (error) throw error;
  return trimmed;
}

function isMissingColumnError(error) {
  return error?.code === "42703" || error?.code === "PGRST204" ||
    /column .*identity/i.test(error?.message || "");
}

export async function updateWorkspaceIdentity(workspaceId, identity, currentUserRole = "viewer") {
  if (!canEditWorkspace(currentUserRole)) throw new Error("Vzhled prostoru může měnit jen vlastník.");
  if (!identity || typeof identity !== "object") throw new Error("Neplatný vzhled prostoru.");
  const payload = {
    theme: Number.isInteger(identity.theme) && identity.theme >= 0 && identity.theme < 6 ? identity.theme : 0,
    ...(isIconImage(identity.image) ? { image: identity.image } : {}),
    mark: Number.isInteger(identity.mark) && identity.mark >= 0 && identity.mark < 18 ? identity.mark : 0,
    pattern: [0, 1, 2].includes(identity.pattern) ? identity.pattern : 0,
    hex: typeof identity.hex === "string" && /^#[a-f0-9]{6}$/i.test(identity.hex) ? identity.hex : "",
    description: typeof identity.description === "string" ? identity.description.slice(0, 120) : "",
  };
  const { error } = await supabase.from("workspaces").update({ identity: payload }).eq("id", workspaceId);
  if (error) {
    if (isMissingColumnError(error)) return { synced: false, identity: payload };
    throw error;
  }
  return { synced: true, identity: payload };
}

export async function updateMemberRole(workspaceId, memberUserId, role, currentUserRole = "viewer", currentTargetRole = "viewer") {
  const nextRole = assertMemberWriteRole(role);
  if (!canChangeMemberRole(currentUserRole, currentTargetRole) || !canChangeMemberRole(currentUserRole, nextRole)) {
    throw new Error("Na tuto změnu role nemáš oprávnění.");
  }
  const { error } = await supabase.from("workspace_members")
    .update({ role: nextRole })
    .eq("workspace_id", workspaceId)
    .eq("user_id", memberUserId)
    .eq("role", currentTargetRole)
    .select("user_id").single();
  if (error) throw error;
  return nextRole;
}

export async function removeWorkspaceMember(workspaceId, memberUserId, expectedRole) {
  let query = supabase.from("workspace_members")
    .delete()
    .eq("workspace_id", workspaceId)
    .eq("user_id", memberUserId);
  if (expectedRole) query = query.eq("role", expectedRole).select("user_id").single();
  const { error } = await query;
  if (error) throw error;
}

export async function leaveWorkspace(workspaceId, userId) {
  await removeWorkspaceMember(workspaceId, userId);
}

export async function checkOpenAssignments(workspaceId, userId) {
  const { data, error } = await supabase.from("tasks").select("id")
    .eq("workspace_id", workspaceId).eq("assignee_user_id", userId)
    .neq("status", "done").neq("status", "deleted").limit(1);
  if (error) throw error;
  if (!Array.isArray(data)) throw new Error("Otevřené úkoly se nepodařilo ověřit.");
  if (data.length) {
    const pending = new Error("Zkontroluj otevřené úkoly člena.");
    pending.code = "OPEN_ASSIGNMENTS";
    throw pending;
  }
}

export async function fetchWorkspaceInvites(workspaceId, includeExpired = false) {
  const query = supabase.from("workspace_invites")
    .select("id, workspace_id, role, invited_by, expires_at, created_at, accepted_at, revoked_at")
    .eq("workspace_id", workspaceId)
    .is("accepted_at", null)
    .is("revoked_at", null);
  if (!includeExpired) query.gt("expires_at", new Date().toISOString());
  const { data, error } = await query.order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function revokeWorkspaceInvite(inviteId, workspaceId) {
  const { error } = await supabase.from("workspace_invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", inviteId)
    .eq("workspace_id", workspaceId)
    .is("accepted_at", null).is("revoked_at", null)
    .select("id").single();
  if (error) throw error;
}

export async function createWorkspace(name, userId) {
  const trimmed = sanitizeWorkspaceName(name);
  const wsId = uuid4();
  const { error: wsErr } = await supabase.from("workspaces").insert({
    id: wsId,
    name: trimmed,
    created_by: userId,
  });
  if (wsErr) throw wsErr;
  const { error: memErr } = await supabase.from("workspace_members").insert({
    workspace_id: wsId,
    user_id: userId,
    role: "owner",
  });
  if (memErr) throw memErr;
  return { id: wsId, name: trimmed, role: "owner", createdAt: Date.now() };
}

export async function generateWorkspaceInviteLink({
  workspaceId,
  role = "member",
  currentUserRole = "viewer",
  origin,
}) {
  const inviteRole = assertInviteRole(role);
  const normalizedCurrentRole = normalizeWorkspaceRoleLocal(currentUserRole);
  if (!canInviteMembers(normalizedCurrentRole)) throw new Error("Nemáš oprávnění zvát členy.");
  if (inviteRole === "admin" && normalizedCurrentRole !== "owner") {
    throw new Error("Správce může pozvat jen vlastník prostoru.");
  }

  const { data: rawToken, error: rpcError } = await supabase.rpc("create_workspace_invite", {
    p_workspace_id: workspaceId,
    p_role: inviteRole,
  });
  if (!rpcError && rawToken) return `${origin}?invite=${rawToken}`;

  if (isRpcMissing(rpcError, "create_workspace_invite")) {
    throw new Error("Pozvánky teď nejsou dostupné.");
  }
  throw rpcError;
}

export async function acceptWorkspaceInvite(token) {
  const { data: acceptedWsId, error: rpcError } = await supabase.rpc("accept_workspace_invite", {
    invite_token: token,
  });
  if (!rpcError && acceptedWsId) return acceptedWsId;
  if (isRpcMissing(rpcError, "accept_workspace_invite")) {
    throw new Error("Pozvánky teď nejsou dostupné.");
  }
  throw new Error(rpcError?.message || "Pozvánka není platná nebo vypršela");
}

export async function ensurePersonalWorkspace(userId) {
  const { data: memberships, error: memQueryErr } = await supabase
    .from("workspace_members")
    .select("workspace_id")
    .eq("user_id", userId)
    .order("joined_at", { ascending: true })
    .limit(1);
  if (memQueryErr) throw memQueryErr;
  if (memberships && memberships.length > 0) return memberships[0].workspace_id;
  const wsId = uuid4();
  const { error: wsErr } = await supabase.from("workspaces").insert({
    id: wsId,
    name: "Osobní",
    created_by: userId,
  });
  if (wsErr) throw wsErr;
  const { error: memErr } = await supabase.from("workspace_members").insert({
    workspace_id: wsId,
    user_id: userId,
    role: "owner",
  });
  if (memErr) throw memErr;
  return wsId;
}

// Seed constants
const SEED = {
  PROJ_TEST: "seed-proj-test",
  TAG_URGENT: "seed-tag-urgent",
  TAG_IT: "seed-tag-it",
  TAG_CONTENT: "seed-tag-content",
  TAG_HR: "seed-tag-hr",
  TAG_DESIGN: "seed-tag-design",
  TASK_TEST: "seed-task-test",
};

// Deterministické UUID seedovaných řádků (sloupce id jsou typu uuid). Dřívější
// `${workspaceId.slice(0, 8)}-${key}` nebylo platné UUID → první načtení každého
// prázdného prostoru padalo na 22P02.
export function sid(workspaceId, key) {
  return derivePromotedTaskId(`seed:${key}`, workspaceId);
}

export async function seedIfEmpty(userId, workspaceId) {
  const { count: pCount, error: pCountErr } = await supabase
    .from("projects")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId);
  if (pCountErr) throw pCountErr;

  const projId = sid(workspaceId, SEED.PROJ_TEST);
  const tagItId = sid(workspaceId, SEED.TAG_IT);
  const taskId = sid(workspaceId, SEED.TASK_TEST);
  const projectSeeded = (pCount || 0) === 0;

  if (projectSeeded) {
    const { error } = await supabase.from("projects").insert({
      id: projId,
      owner: userId,
      created_by: userId,
      workspace_id: workspaceId,
      name: "Testovací projekt",
      description: "Ukázkový projekt pro seznámení s aplikací",
      status: "active",
      position: 1000,
    });
    if (error) throw error;
  }

  const { count: tCount, error: tCountErr } = await supabase
    .from("tags")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId);
  if (tCountErr) throw tCountErr;

  const tagsSeeded = (tCount || 0) === 0;
  if (tagsSeeded) {
    const tags = [
      { key: SEED.TAG_URGENT, name: "urgent",  color: "#ef4444" },
      { key: SEED.TAG_IT,     name: "IT",       color: "#3b82f6" },
      { key: SEED.TAG_CONTENT,name: "content",  color: "#8b5cf6" },
      { key: SEED.TAG_HR,     name: "HR",       color: "#f59e0b" },
      { key: SEED.TAG_DESIGN, name: "design",   color: "#ec4899" },
    ];
    const { error } = await supabase.from("tags").insert(
      tags.map((t) => ({ id: sid(workspaceId, t.key), owner: userId, created_by: userId, workspace_id: workspaceId, name: t.name, color: t.color }))
    );
    if (error) throw error;
  }

  const { count: tkCount, error: tkCountErr } = await supabase
    .from("tasks")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", workspaceId);
  if (tkCountErr) throw tkCountErr;

  if ((tkCount || 0) === 0) {
    const { error: tErr } = await supabase.from("tasks").insert({
      id: taskId,
      owner: userId,
      created_by: userId,
      workspace_id: workspaceId,
      project_id: projectSeeded ? projId : null,
      title: "Testovací úkol",
      status: "todo",
      position: 1000,
    });
    if (tErr) throw tErr;
    if (tagsSeeded) {
      const { error: ttErr } = await supabase.from("task_tags").insert({
        owner: userId,
        task_id: taskId,
        tag_id: tagItId,
      });
      if (ttErr) throw ttErr;
    }
  }
}
