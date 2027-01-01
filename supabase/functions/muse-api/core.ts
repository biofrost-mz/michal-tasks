import {
  canWriteRole,
  getEffectiveScopes,
  hasScope,
  isMultiWorkspaceApiToken,
  isTokenExpired,
  sha256Hex,
  TOKEN_SCOPES,
} from "../_shared/apiToken.ts";
import { pragueNow } from "../_shared/schedule.ts";
import { clampText, MAX_TEXT, MAX_TITLE } from "../_shared/validate.ts";

export const TASK_STATUSES = new Set(["todo", "doing", "waiting", "done"]);
export const PRIORITIES = new Set(["low", "medium", "high"]);
export const PROJECT_STATUSES = new Set(["idea", "active", "done", "archived"]);

export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 100;
export const OVERVIEW_TASK_LIMIT = 500;
export const OVERVIEW_PROJECT_LIMIT = 100;
export const MAX_SUBTASKS = 50;
export const MAX_TAGS = 30;
export const MAX_NOTE_SNIPPET = 240;
export const MAX_IDEMPOTENCY_KEY = 128;
export const MAX_PROJECT_NAME = 120;
export const MAX_PROJECT_ICON = 64;
export const MAX_WAITING_TEXT = 200;
export const MAX_WAITING_PEOPLE = 20;
export const MAX_WAITING_PERSON_LEN = 120;
export const MAX_WAITING_REASON = 300;
export const MAX_WAITING_SUMMARY = 500;
export const MAX_SEARCH_QUERY = 200;

interface WaitingContext {
  people: string[];
  reason: string;
  summary: string;
}

interface TaskRow {
  id: string;
  workspace_id: string;
  project_id?: string | null;
  title?: string | null;
  description?: string | null;
  status?: string | null;
  priority?: string | null;
  due_date?: string | null;
  remind_at?: string | null;
  estimate_minutes?: number | null;
  starred?: boolean | null;
  waiting_for?: string | null;
  waiting_context?: WaitingContext | null;
  subtasks?: unknown[] | null;
  completed_at?: string | null;
  position?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
}

interface ProjectRow {
  id: string;
  workspace_id: string;
  name: string;
  description?: string | null;
  status: string;
  icon?: string | null;
  position?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface MuseApiResult {
  status: number;
  body: Record<string, unknown>;
}

export interface MuseApiDeps {
  // deno-lint-ignore no-explicit-any
  admin: any;
  checkRateLimit?: (userId: string) => Promise<boolean>;
  now?: () => Date;
  generateId?: () => string;
}

interface WorkspaceAccess {
  workspaceId: string;
  name: string;
  role: string;
}

interface AuthContext {
  tokenId: string;
  userId: string;
  scopes: string[];
  workspaces: WorkspaceAccess[];
  workspaceMap: Map<string, WorkspaceAccess>;
}

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function isValidUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v.trim());
}

function requireUuid(v: unknown, field: string): string {
  if (!isValidUuid(v)) {
    throw new ApiError(400, `Invalid ${field}: expected UUID`);
  }
  return v.trim();
}

function optionalUuid(v: unknown, field: string): string | null {
  if (v === undefined || v === null || v === "") return null;
  return requireUuid(v, field);
}

function isValidCalendarDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function optionalDate(v: unknown, field: string): string | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  if (typeof v !== "string") throw new ApiError(400, `Invalid ${field}: expected YYYY-MM-DD`);
  const trimmed = v.trim();
  if (!isValidCalendarDate(trimmed)) {
    throw new ApiError(400, `Invalid ${field}: expected YYYY-MM-DD`);
  }
  return trimmed;
}

function optionalIsoTimestamp(v: unknown, field: string): string | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  if (typeof v !== "string") throw new ApiError(400, `Invalid ${field}: expected ISO timestamp`);
  const trimmed = v.trim();
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) {
    throw new ApiError(400, `Invalid ${field}: expected valid ISO timestamp`);
  }
  return new Date(ms).toISOString();
}

function optionalEnum(v: unknown, allowed: Set<string>, field: string, allowNull = false): string | null | undefined {
  if (v === undefined) return undefined;
  if (allowNull && (v === null || v === "")) return null;
  if (typeof v !== "string" || !allowed.has(v.trim())) {
    throw new ApiError(400, `Invalid ${field}: allowed values are ${Array.from(allowed).join(", ")}`);
  }
  return v.trim();
}

function parsePagination(body: Record<string, unknown>): { limit: number; offset: number } {
  let limit = DEFAULT_LIMIT;
  if (body.limit !== undefined && body.limit !== null) {
    if (typeof body.limit !== "number" || !Number.isInteger(body.limit) || body.limit < 1) {
      throw new ApiError(400, "Invalid limit: expected positive integer");
    }
    limit = Math.min(body.limit, MAX_LIMIT);
  }
  let offset = 0;
  if (body.offset !== undefined && body.offset !== null) {
    if (typeof body.offset !== "number" || !Number.isInteger(body.offset) || body.offset < 0) {
      throw new ApiError(400, "Invalid offset: expected non-negative integer");
    }
    offset = body.offset;
  }
  return { limit, offset };
}

function parseOptionalInt(v: unknown, field: string, min: number, max: number): number | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) {
    throw new ApiError(400, `Invalid ${field}: expected integer between ${min} and ${max}`);
  }
  return v;
}

function parseOptionalBool(v: unknown, field: string): boolean | undefined {
  if (v === undefined) return undefined;
  if (typeof v !== "boolean") {
    throw new ApiError(400, `Invalid ${field}: expected boolean`);
  }
  return v;
}

function parseSubtasks(v: unknown, generateId: () => string): Array<{ id: string; text: string; done: boolean }> {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new ApiError(400, "Invalid subtasks: expected array");
  if (v.length > MAX_SUBTASKS) {
    throw new ApiError(400, `Invalid subtasks: maximum ${MAX_SUBTASKS} items`);
  }
  return v.map((item) => {
    if (typeof item === "string") {
      const text = clampText(item, MAX_TITLE).trim();
      if (!text) throw new ApiError(400, "Subtask text cannot be empty");
      return { id: generateId(), text, done: false };
    }
    if (isPlainObject(item)) {
      const text = clampText(item.text ?? item.title, MAX_TITLE).trim();
      if (!text) throw new ApiError(400, "Subtask text cannot be empty");
      const done = item.done === undefined ? false : Boolean(item.done);
      const id = isValidUuid(item.id) || (typeof item.id === "string" && item.id.trim().length > 0 && item.id.length <= 80)
        ? String(item.id).trim()
        : generateId();
      return { id, text, done };
    }
    throw new ApiError(400, "Invalid subtask item");
  });
}

function parseWaitingContext(v: unknown): WaitingContext | null | undefined {
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (!isPlainObject(v)) {
    throw new ApiError(400, "Invalid waiting_context: expected object with people (string[]), reason (string), summary (string)");
  }
  if (!Array.isArray(v.people) || typeof v.reason !== "string" || typeof v.summary !== "string") {
    throw new ApiError(400, "Invalid waiting_context: expected object with people (string[]), reason (string), summary (string)");
  }
  const people = v.people
    .slice(0, MAX_WAITING_PEOPLE)
    .map((item) => {
      if (typeof item !== "string") {
        throw new ApiError(400, "Invalid waiting_context.people: expected array of strings");
      }
      return clampText(item, MAX_WAITING_PERSON_LEN).trim();
    })
    .filter(Boolean);
  return {
    people,
    reason: clampText(v.reason, MAX_WAITING_REASON).trim(),
    summary: clampText(v.summary, MAX_WAITING_SUMMARY).trim(),
  };
}

function escapePostgrestIlike(value: string): string {
  // Strip PostgREST .or() delimiters (, ( )) so user input cannot break or extend the filter expression.
  return value.replace(/[,()]/g, " ").replace(/[%_\\]/g, "\\$&").trim();
}

function snippetFromText(text: string | null | undefined, max = MAX_NOTE_SNIPPET): string {
  if (!text) return "";
  const plain = text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  if (plain.length <= max) return plain;
  return plain.slice(0, max).trimEnd() + "…";
}

function assertScope(ctx: AuthContext, required: string): void {
  if (!hasScope(ctx.scopes, required)) {
    throw new ApiError(403, `Missing required scope: ${required}`);
  }
}

function resolveAllowedWorkspaceIds(ctx: AuthContext, requestedWorkspaceId: unknown): string[] {
  if (requestedWorkspaceId === undefined || requestedWorkspaceId === null || requestedWorkspaceId === "") {
    return ctx.workspaces.map((w) => w.workspaceId);
  }
  const wsId = requireUuid(requestedWorkspaceId, "workspace_id");
  if (!ctx.workspaceMap.has(wsId)) {
    throw new ApiError(404, "Workspace not found");
  }
  return [wsId];
}

function requireWriteWorkspace(ctx: AuthContext, workspaceId: string): WorkspaceAccess {
  assertScope(ctx, TOKEN_SCOPES.WORKSPACE_WRITE);
  const ws = ctx.workspaceMap.get(workspaceId);
  if (!ws) {
    throw new ApiError(404, "Workspace not found");
  }
  if (!canWriteRole(ws.role)) {
    throw new ApiError(403, "Insufficient role in workspace");
  }
  return ws;
}

async function authenticateRequest(
  rawToken: string,
  deps: MuseApiDeps,
): Promise<AuthContext> {
  if (!rawToken || !rawToken.startsWith("znt_")) {
    throw new ApiError(401, "Missing or invalid API token");
  }

  const now = deps.now ? deps.now() : new Date();
  const tokenHash = await sha256Hex(rawToken);
  const { data: tokenRow, error: tokenErr } = await deps.admin
    .from("user_api_tokens")
    .select("id, user_id, workspace_id, token_type, scopes, expires_at, revoked_at")
    .eq("token_hash", tokenHash)
    .is("revoked_at", null)
    .maybeSingle();

  if (tokenErr) {
    throw new ApiError(500, "Token verification failed");
  }
  if (!tokenRow || isTokenExpired(tokenRow, now)) {
    throw new ApiError(401, "Unauthorized");
  }
  if (!isMultiWorkspaceApiToken(tokenRow)) {
    throw new ApiError(403, "Token type not permitted for muse-api");
  }

  const scopes = getEffectiveScopes(tokenRow);
  if (scopes.length === 0) {
    throw new ApiError(403, "Token has no scopes");
  }

  // Load workspaces assigned to token
  const { data: tokenWsRows, error: tokenWsErr } = await deps.admin
    .from("user_api_token_workspaces")
    .select("workspace_id")
    .eq("token_id", tokenRow.id);

  if (tokenWsErr) {
    throw new ApiError(500, "Failed to verify token workspaces");
  }

  const allowedIds = (tokenWsRows ?? []).map((r: { workspace_id: string }) => r.workspace_id);
  if (allowedIds.length === 0) {
    return {
      tokenId: tokenRow.id,
      userId: tokenRow.user_id,
      scopes,
      workspaces: [],
      workspaceMap: new Map(),
    };
  }

  // Re-verify live workspace membership & roles (revoking membership immediately ends access)
  const { data: memberships, error: memErr } = await deps.admin
    .from("workspace_members")
    .select("workspace_id, role")
    .eq("user_id", tokenRow.user_id)
    .in("workspace_id", allowedIds);

  if (memErr) {
    throw new ApiError(500, "Failed to verify workspace membership");
  }

  const activeWsIds = (memberships ?? []).map((m: { workspace_id: string }) => m.workspace_id);
  if (activeWsIds.length === 0) {
    return {
      tokenId: tokenRow.id,
      userId: tokenRow.user_id,
      scopes,
      workspaces: [],
      workspaceMap: new Map(),
    };
  }

  const { data: wsRows, error: wsErr } = await deps.admin
    .from("workspaces")
    .select("id, name")
    .in("id", activeWsIds);

  if (wsErr) {
    throw new ApiError(500, "Failed to load workspaces");
  }

  const wsNameMap = new Map<string, string>();
  for (const w of wsRows ?? []) {
    wsNameMap.set(w.id, w.name ?? "");
  }

  const workspaces: WorkspaceAccess[] = (memberships ?? []).map(
    (m: { workspace_id: string; role: string }) => ({
      workspaceId: m.workspace_id,
      name: wsNameMap.get(m.workspace_id) ?? "",
      role: m.role,
    }),
  );

  const workspaceMap = new Map<string, WorkspaceAccess>();
  for (const w of workspaces) workspaceMap.set(w.workspaceId, w);

  return {
    tokenId: tokenRow.id,
    userId: tokenRow.user_id,
    scopes,
    workspaces,
    workspaceMap,
  };
}

async function fetchTaskTagsMap(
  // deno-lint-ignore no-explicit-any
  admin: any,
  taskIds: string[],
  allowedWorkspaceIds: string[],
): Promise<Map<string, Array<{ id: string; name: string }>>> {
  const result = new Map<string, Array<{ id: string; name: string }>>();
  if (taskIds.length === 0 || allowedWorkspaceIds.length === 0) return result;

  const { data: links, error: linkErr } = await admin
    .from("task_tags")
    .select("task_id, tag_id")
    .in("task_id", taskIds);

  if (linkErr || !links?.length) return result;

  const tagIds = Array.from(new Set(links.map((l: { tag_id: string }) => l.tag_id)));
  const { data: tags, error: tagErr } = await admin
    .from("tags")
    .select("id, name, workspace_id")
    .in("id", tagIds)
    .in("workspace_id", allowedWorkspaceIds);

  if (tagErr || !tags?.length) return result;

  const tagMap = new Map<string, { id: string; name: string }>();
  for (const t of tags) {
    tagMap.set(t.id, { id: t.id, name: t.name });
  }

  for (const l of links) {
    const tag = tagMap.get(l.tag_id);
    if (!tag) continue;
    const list = result.get(l.task_id) ?? [];
    list.push(tag);
    result.set(l.task_id, list);
  }
  return result;
}

function formatTask(row: TaskRow, tags: Array<{ id: string; name: string }> = []) {
  return {
    id: row.id,
    workspace_id: row.workspace_id,
    project_id: row.project_id ?? null,
    title: row.title ?? "",
    description: row.description ?? "",
    status: row.status ?? "todo",
    priority: row.priority ?? null,
    due_date: row.due_date ?? null,
    remind_at: row.remind_at ?? null,
    estimate_minutes: row.estimate_minutes ?? null,
    starred: Boolean(row.starred),
    waiting_for: row.waiting_for ?? null,
    waiting_context: row.waiting_context ?? null,
    subtasks: Array.isArray(row.subtasks) ? row.subtasks : [],
    tags: tags.map((t) => t.name),
    tag_ids: tags.map((t) => t.id),
    completed_at: row.completed_at ?? null,
    position: row.position ?? null,
    created_at: row.created_at ?? null,
    updated_at: row.updated_at ?? null,
  };
}

async function resolveWorkspaceTagIds(
  // deno-lint-ignore no-explicit-any
  admin: any,
  workspaceId: string,
  rawTagIds: unknown,
): Promise<string[]> {
  if (rawTagIds === undefined || rawTagIds === null) return [];
  if (!Array.isArray(rawTagIds)) throw new ApiError(400, "Invalid tag_ids: expected array");
  if (rawTagIds.length > MAX_TAGS) {
    throw new ApiError(400, `Invalid tag_ids: maximum ${MAX_TAGS} items`);
  }
  const uniqueIds = Array.from(new Set(rawTagIds.map((id) => requireUuid(id, "tag_id"))));
  if (uniqueIds.length === 0) return [];

  const { data: tags, error } = await admin
    .from("tags")
    .select("id, workspace_id")
    .in("id", uniqueIds)
    .eq("workspace_id", workspaceId);

  if (error) throw new ApiError(500, "Failed to verify tags");
  if (!tags || tags.length !== uniqueIds.length) {
    throw new ApiError(400, "One or more tags do not belong to the target workspace");
  }
  return uniqueIds;
}

async function replaceTaskTags(
  // deno-lint-ignore no-explicit-any
  admin: any,
  taskId: string,
  tagIds: string[],
  ownerUserId: string,
): Promise<void> {
  const { data: existingLinks, error: selErr } = await admin
    .from("task_tags")
    .select("tag_id")
    .eq("task_id", taskId);
  if (selErr) throw new ApiError(500, "Failed to load existing task tags");

  const existingSet = new Set<string>(
    (existingLinks ?? []).map((l: { tag_id: string }) => l.tag_id),
  );
  const desiredSet = new Set<string>(tagIds);

  const toInsert = tagIds
    .filter((tagId) => !existingSet.has(tagId))
    .map((tagId) => ({ task_id: taskId, tag_id: tagId, owner: ownerUserId }));
  const toDelete = Array.from(existingSet).filter((tagId) => !desiredSet.has(tagId));

  // Insert new links BEFORE removing old ones so an insert failure preserves previous tags.
  if (toInsert.length > 0) {
    const { error: insErr } = await admin.from("task_tags").insert(toInsert);
    if (insErr) throw new ApiError(500, "Failed to attach task tags");
  }

  for (const tagId of toDelete) {
    const { error: delErr } = await admin
      .from("task_tags")
      .delete()
      .eq("task_id", taskId)
      .eq("tag_id", tagId);
    if (delErr) throw new ApiError(500, "Failed to remove old task tags");
  }
}

async function verifyProjectInWorkspace(
  // deno-lint-ignore no-explicit-any
  admin: any,
  projectId: string,
  workspaceId: string,
): Promise<void> {
  const { data: proj, error } = await admin
    .from("projects")
    .select("id, workspace_id, status")
    .eq("id", projectId)
    .eq("workspace_id", workspaceId)
    .neq("status", "deleted")
    .maybeSingle();

  if (error) throw new ApiError(500, "Failed to verify project");
  if (!proj) {
    throw new ApiError(404, "Project not found in target workspace");
  }
}

async function reserveIdempotency(
  // deno-lint-ignore no-explicit-any
  admin: any,
  tokenId: string,
  action: string,
  key: string,
): Promise<{ hit: MuseApiResult | null; reserved: boolean }> {
  const { error: insErr } = await admin.from("api_idempotency_keys").insert({
    token_id: tokenId,
    action,
    idempotency_key: key,
    status_code: 0,
    response_body: {},
  });

  if (!insErr) {
    return { hit: null, reserved: true };
  }

  // Unique violation (23505): another request already holds or completed this key.
  if (insErr.code === "23505") {
    const { data, error } = await admin
      .from("api_idempotency_keys")
      .select("status_code, response_body")
      .eq("token_id", tokenId)
      .eq("action", action)
      .eq("idempotency_key", key)
      .maybeSingle();

    if (error) {
      throw new ApiError(500, "Failed to verify idempotency key");
    }
    if (data && data.status_code > 0) {
      return { hit: { status: data.status_code, body: data.response_body }, reserved: false };
    }
    throw new ApiError(409, "Request with this idempotency_key is already in progress");
  }

  throw new ApiError(500, "Failed to reserve idempotency key");
}

async function finalizeIdempotency(
  // deno-lint-ignore no-explicit-any
  admin: any,
  tokenId: string,
  action: string,
  key: string,
  result: MuseApiResult,
): Promise<void> {
  const { error } = await admin
    .from("api_idempotency_keys")
    .update({
      status_code: result.status,
      response_body: result.body,
    })
    .eq("token_id", tokenId)
    .eq("action", action)
    .eq("idempotency_key", key);
  if (error) {
    throw new ApiError(500, "Failed to save idempotency result");
  }
}

async function releaseIdempotency(
  // deno-lint-ignore no-explicit-any
  admin: any,
  tokenId: string,
  action: string,
  key: string,
): Promise<void> {
  await admin
    .from("api_idempotency_keys")
    .delete()
    .eq("token_id", tokenId)
    .eq("action", action)
    .eq("idempotency_key", key)
    .eq("status_code", 0);
}

async function handleAction(
  ctx: AuthContext,
  action: string,
  body: Record<string, unknown>,
  deps: MuseApiDeps,
): Promise<MuseApiResult> {
  const { admin } = deps;
  const now = deps.now ? deps.now() : new Date();
  const generateId = deps.generateId ?? (() => crypto.randomUUID());

  switch (action) {
    case "list_workspaces": {
      assertScope(ctx, TOKEN_SCOPES.WORKSPACE_READ);
      return {
        status: 200,
        body: {
          ok: true,
          workspaces: ctx.workspaces.map((w) => ({
            id: w.workspaceId,
            name: w.name,
            role: w.role,
          })),
        },
      };
    }

    case "overview": {
      assertScope(ctx, TOKEN_SCOPES.WORKSPACE_READ);
      const wsIds = resolveAllowedWorkspaceIds(ctx, body.workspace_id);
      const { date: today } = pragueNow(now);

      if (wsIds.length === 0) {
        return {
          status: 200,
          body: {
            ok: true,
            timezone: "Europe/Prague",
            today,
            workspaces: [],
            summary: {
              open_tasks: 0,
              overdue: 0,
              due_today: 0,
              waiting: 0,
              starred: 0,
              active_projects: 0,
            },
            projects: [],
            overdue_tasks: [],
            today_tasks: [],
            waiting_tasks: [],
            starred_tasks: [],
            next_steps: [],
          },
        };
      }

      const [{ data: rawProjects, error: pErr }, { data: rawTasks, error: tErr }] = await Promise.all([
        admin
          .from("projects")
          .select("id, workspace_id, name, description, status, icon, position")
          .in("workspace_id", wsIds)
          .neq("status", "deleted")
          .order("position", { ascending: true })
          .limit(OVERVIEW_PROJECT_LIMIT + 1),
        admin
          .from("tasks")
          .select(
            "id, workspace_id, project_id, title, description, status, priority, due_date, remind_at, estimate_minutes, starred, waiting_for, waiting_context, subtasks, completed_at, position, created_at, updated_at",
          )
          .in("workspace_id", wsIds)
          .neq("status", "done")
          .neq("status", "deleted")
          .order("due_date", { ascending: true, nullsFirst: false })
          .order("position", { ascending: true })
          .limit(OVERVIEW_TASK_LIMIT + 1),
      ]);

      if (pErr || tErr) {
        throw new ApiError(500, "Failed to load overview");
      }

      const allProjects: ProjectRow[] = rawProjects ?? [];
      const allOpenTasks: TaskRow[] = rawTasks ?? [];
      const truncatedProjects = allProjects.length > OVERVIEW_PROJECT_LIMIT;
      const truncatedTasks = allOpenTasks.length > OVERVIEW_TASK_LIMIT;
      const projects = truncatedProjects ? allProjects.slice(0, OVERVIEW_PROJECT_LIMIT) : allProjects;
      const openTasks = truncatedTasks ? allOpenTasks.slice(0, OVERVIEW_TASK_LIMIT) : allOpenTasks;

      const overdue = openTasks.filter((t: TaskRow) => Boolean(t.due_date && t.due_date < today));
      const dueToday = openTasks.filter((t: TaskRow) => t.due_date === today);
      const waiting = openTasks.filter((t: TaskRow) => t.status === "waiting");
      const starred = openTasks.filter((t: TaskRow) => Boolean(t.starred));

      const projectCounts = new Map<string, number>();
      for (const t of openTasks) {
        if (t.project_id) {
          projectCounts.set(t.project_id, (projectCounts.get(t.project_id) ?? 0) + 1);
        }
      }

      const nextSteps = [...openTasks]
        .sort((a: TaskRow, b: TaskRow) => {
          const prioScore = (p: string | null | undefined) => (p === "high" ? 0 : p === "medium" ? 1 : p === "low" ? 2 : 3);
          const aOver = a.due_date && a.due_date < today ? 0 : a.due_date === today ? 1 : a.starred ? 2 : 3;
          const bOver = b.due_date && b.due_date < today ? 0 : b.due_date === today ? 1 : b.starred ? 2 : 3;
          if (aOver !== bOver) return aOver - bOver;
          return prioScore(a.priority) - prioScore(b.priority);
        })
        .slice(0, 10);

      const slimTaskIds = Array.from(
        new Set(
          [
            ...overdue.slice(0, 20),
            ...dueToday.slice(0, 20),
            ...waiting.slice(0, 20),
            ...starred.slice(0, 20),
            ...nextSteps,
          ].map((t: TaskRow) => t.id),
        ),
      );
      const tagsMap = await fetchTaskTagsMap(admin, slimTaskIds, wsIds);

      return {
        status: 200,
        body: {
          ok: true,
          timezone: "Europe/Prague",
          today,
          truncated: truncatedProjects || truncatedTasks,
          truncated_projects: truncatedProjects,
          truncated_tasks: truncatedTasks,
          workspaces: ctx.workspaces
            .filter((w) => wsIds.includes(w.workspaceId))
            .map((w) => ({ id: w.workspaceId, name: w.name, role: w.role })),
          summary: {
            open_tasks: openTasks.length,
            overdue: overdue.length,
            due_today: dueToday.length,
            waiting: waiting.length,
            starred: starred.length,
            active_projects: projects.filter((p: ProjectRow) => p.status === "active").length,
          },
          projects: projects.map((p: ProjectRow) => ({
            id: p.id,
            workspace_id: p.workspace_id,
            name: p.name,
            status: p.status,
            icon: p.icon ?? null,
            open_tasks: projectCounts.get(p.id) ?? 0,
          })),
          overdue_tasks: overdue.slice(0, 20).map((t: TaskRow) => formatTask(t, tagsMap.get(t.id))),
          today_tasks: dueToday.slice(0, 20).map((t: TaskRow) => formatTask(t, tagsMap.get(t.id))),
          waiting_tasks: waiting.slice(0, 20).map((t: TaskRow) => formatTask(t, tagsMap.get(t.id))),
          starred_tasks: starred.slice(0, 20).map((t: TaskRow) => formatTask(t, tagsMap.get(t.id))),
          next_steps: nextSteps.map((t: TaskRow) => formatTask(t, tagsMap.get(t.id))),
        },
      };
    }

    case "list_projects": {
      assertScope(ctx, TOKEN_SCOPES.WORKSPACE_READ);
      const wsIds = resolveAllowedWorkspaceIds(ctx, body.workspace_id);
      const { limit, offset } = parsePagination(body);
      const status = optionalEnum(body.status, PROJECT_STATUSES, "status");

      if (wsIds.length === 0) {
        return { status: 200, body: { ok: true, projects: [], pagination: { limit, offset, count: 0 } } };
      }

      let query = admin
        .from("projects")
        .select("id, workspace_id, name, description, status, icon, position, created_at, updated_at")
        .in("workspace_id", wsIds)
        .neq("status", "deleted");

      if (status) query = query.eq("status", status);

      const { data: projects, error } = await query
        .order("position", { ascending: true })
        .order("created_at", { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) throw new ApiError(500, "Failed to list projects");

      const projIds = (projects ?? []).map((p: { id: string }) => p.id);
      const counts = new Map<string, { total: number; open: number; done: number }>();
      if (projIds.length > 0) {
        const { data: taskRows } = await admin
          .from("tasks")
          .select("project_id, status")
          .in("workspace_id", wsIds)
          .in("project_id", projIds)
          .neq("status", "deleted");

        for (const t of taskRows ?? []) {
          const entry = counts.get(t.project_id) ?? { total: 0, open: 0, done: 0 };
          entry.total += 1;
          if (t.status === "done") entry.done += 1;
          else entry.open += 1;
          counts.set(t.project_id, entry);
        }
      }

      const items = (projects ?? []).map((p: Record<string, unknown>) => {
        const c = counts.get(p.id as string) ?? { total: 0, open: 0, done: 0 };
        return {
          id: p.id,
          workspace_id: p.workspace_id,
          name: p.name,
          description: p.description ?? "",
          status: p.status,
          icon: p.icon ?? null,
          position: p.position ?? null,
          task_counts: c,
          created_at: p.created_at ?? null,
          updated_at: p.updated_at ?? null,
        };
      });

      return {
        status: 200,
        body: { ok: true, projects: items, pagination: { limit, offset, count: items.length } },
      };
    }

    case "create_project": {
      const workspaceId = requireUuid(body.workspace_id, "workspace_id");
      requireWriteWorkspace(ctx, workspaceId);

      const name = clampText(body.name, MAX_PROJECT_NAME).trim();
      if (!name) throw new ApiError(400, "Project name is required");
      const description = clampText(body.description ?? "", MAX_TEXT).trim();
      const status = optionalEnum(body.status, PROJECT_STATUSES, "status") ?? "active";
      const icon = body.icon === undefined || body.icon === null || body.icon === ""
        ? null
        : clampText(body.icon, MAX_PROJECT_ICON).trim() || null;

      const projectId = generateId();
      const { data: created, error } = await admin
        .from("projects")
        .insert({
          id: projectId,
          owner: ctx.userId,
          created_by: ctx.userId,
          workspace_id: workspaceId,
          name,
          description,
          status,
          icon,
          position: now.getTime(),
        })
        .select("id, workspace_id, name, description, status, icon, position, created_at, updated_at")
        .single();

      if (error || !created) throw new ApiError(500, "Failed to create project");

      return { status: 201, body: { ok: true, project: created } };
    }

    case "update_project": {
      assertScope(ctx, TOKEN_SCOPES.WORKSPACE_WRITE);
      const projectId = requireUuid(body.project_id ?? body.id, "project_id");
      const wsIds = ctx.workspaces.map((w) => w.workspaceId);
      if (wsIds.length === 0) throw new ApiError(404, "Project not found");

      const { data: existing, error: fetchErr } = await admin
        .from("projects")
        .select("id, workspace_id, status")
        .eq("id", projectId)
        .in("workspace_id", wsIds)
        .neq("status", "deleted")
        .maybeSingle();

      if (fetchErr) throw new ApiError(500, "Failed to load project");
      if (!existing) throw new ApiError(404, "Project not found");

      requireWriteWorkspace(ctx, existing.workspace_id);

      const patch: Record<string, unknown> = { updated_at: now.toISOString() };
      if (body.name !== undefined) {
        const name = clampText(body.name, MAX_PROJECT_NAME).trim();
        if (!name) throw new ApiError(400, "Project name cannot be empty");
        patch.name = name;
      }
      if (body.description !== undefined) {
        patch.description = clampText(body.description ?? "", MAX_TEXT).trim();
      }
      if (body.status !== undefined) {
        patch.status = optionalEnum(body.status, PROJECT_STATUSES, "status");
      }
      if (body.icon !== undefined) {
        patch.icon = body.icon === null || body.icon === ""
          ? null
          : clampText(body.icon, MAX_PROJECT_ICON).trim() || null;
      }

      const { data: updated, error: updErr } = await admin
        .from("projects")
        .update(patch)
        .eq("id", projectId)
        .eq("workspace_id", existing.workspace_id)
        .select("id, workspace_id, name, description, status, icon, position, created_at, updated_at")
        .single();

      if (updErr || !updated) throw new ApiError(500, "Failed to update project");

      return { status: 200, body: { ok: true, project: updated } };
    }

    case "list_tasks":
    case "search": {
      assertScope(ctx, TOKEN_SCOPES.WORKSPACE_READ);
      const wsIds = resolveAllowedWorkspaceIds(ctx, body.workspace_id);
      const { limit, offset } = parsePagination(body);
      const projectId = optionalUuid(body.project_id, "project_id");
      const status = optionalEnum(body.status, TASK_STATUSES, "status");
      const priority = optionalEnum(body.priority, PRIORITIES, "priority");
      const dueFrom = optionalDate(body.due_from, "due_from");
      const dueTo = optionalDate(body.due_to, "due_to");
      const q = typeof body.query === "string" || typeof body.q === "string"
        ? clampText(body.query ?? body.q, MAX_SEARCH_QUERY).trim()
        : "";

      if (wsIds.length === 0) {
        return { status: 200, body: { ok: true, tasks: [], pagination: { limit, offset, count: 0 } } };
      }

      let query = admin
        .from("tasks")
        .select(
          "id, workspace_id, project_id, title, description, status, priority, due_date, remind_at, estimate_minutes, starred, waiting_for, waiting_context, subtasks, completed_at, position, created_at, updated_at",
        )
        .in("workspace_id", wsIds)
        .neq("status", "deleted");

      if (projectId) query = query.eq("project_id", projectId);
      if (status) query = query.eq("status", status);
      if (priority) query = query.eq("priority", priority);
      if (dueFrom) query = query.gte("due_date", dueFrom);
      if (dueTo) query = query.lte("due_date", dueTo);
      if (q) {
        const escaped = escapePostgrestIlike(q);
        query = query.or(`title.ilike.%${escaped}%,description.ilike.%${escaped}%`);
      }

      const { data: rows, error } = await query
        .order("due_date", { ascending: true, nullsFirst: false })
        .order("position", { ascending: true })
        .order("created_at", { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) throw new ApiError(500, "Failed to list tasks");

      const taskRows: TaskRow[] = rows ?? [];
      const taskIds = taskRows.map((t: TaskRow) => t.id);
      const tagsMap = await fetchTaskTagsMap(admin, taskIds, wsIds);
      const tasks = taskRows.map((t: TaskRow) => formatTask(t, tagsMap.get(t.id)));

      return {
        status: 200,
        body: { ok: true, tasks, pagination: { limit, offset, count: tasks.length } },
      };
    }

    case "get_task": {
      assertScope(ctx, TOKEN_SCOPES.WORKSPACE_READ);
      const taskId = requireUuid(body.task_id ?? body.id, "task_id");
      const wsIds = ctx.workspaces.map((w) => w.workspaceId);
      if (wsIds.length === 0) throw new ApiError(404, "Task not found");

      const { data: row, error } = await admin
        .from("tasks")
        .select(
          "id, workspace_id, project_id, title, description, status, priority, due_date, remind_at, estimate_minutes, starred, waiting_for, waiting_context, subtasks, completed_at, position, created_at, updated_at",
        )
        .eq("id", taskId)
        .in("workspace_id", wsIds)
        .neq("status", "deleted")
        .maybeSingle();

      if (error) throw new ApiError(500, "Failed to load task");
      if (!row) throw new ApiError(404, "Task not found");

      const tagsMap = await fetchTaskTagsMap(admin, [row.id], wsIds);
      return { status: 200, body: { ok: true, task: formatTask(row, tagsMap.get(row.id)) } };
    }

    case "create_task": {
      const workspaceId = requireUuid(body.workspace_id, "workspace_id");
      requireWriteWorkspace(ctx, workspaceId);

      const idempotencyKey = typeof body.idempotency_key === "string"
        ? body.idempotency_key.trim().slice(0, MAX_IDEMPOTENCY_KEY)
        : "";
      let reservedIdem = false;
      let taskCreated = false;
      if (idempotencyKey) {
        const res = await reserveIdempotency(admin, ctx.tokenId, action, idempotencyKey);
        if (res.hit) return res.hit;
        reservedIdem = res.reserved;
      }

      try {
        const projectId = requireUuid(body.project_id, "project_id");
        await verifyProjectInWorkspace(admin, projectId, workspaceId);

        const title = clampText(body.title, MAX_TITLE).trim();
        if (!title) throw new ApiError(400, "Task title is required");

        const description = clampText(body.description ?? "", MAX_TEXT).trim();
        const status = optionalEnum(body.status, TASK_STATUSES, "status") ?? "todo";
        const priority = optionalEnum(body.priority, PRIORITIES, "priority", true) ?? null;
        const dueDate = optionalDate(body.due_date, "due_date") ?? null;
        const remindAt = optionalIsoTimestamp(body.remind_at, "remind_at") ?? null;
        const estimateMinutes = parseOptionalInt(body.estimate_minutes, "estimate_minutes", 1, 10080) ?? null;
        const starred = parseOptionalBool(body.starred, "starred") ?? false;
        const waitingFor = body.waiting_for === undefined || body.waiting_for === null
          ? null
          : clampText(body.waiting_for, MAX_WAITING_TEXT).trim() || null;
        const waitingContext = parseWaitingContext(body.waiting_context) ?? null;
        const subtasks = parseSubtasks(body.subtasks, generateId);
        const tagIds = await resolveWorkspaceTagIds(admin, workspaceId, body.tag_ids);

        const taskId = generateId();
        const completedAt = status === "done" ? now.toISOString() : null;

        const { data: created, error } = await admin
          .from("tasks")
          .insert({
            id: taskId,
            owner: ctx.userId,
            created_by: ctx.userId,
            workspace_id: workspaceId,
            project_id: projectId,
            title,
            description,
            status,
            priority,
            due_date: dueDate,
            remind_at: remindAt,
            estimate_minutes: estimateMinutes,
            starred,
            waiting_for: waitingFor,
            waiting_context: waitingContext,
            subtasks,
            phases: [],
            completed_at: completedAt,
            position: now.getTime(),
          })
          .select(
            "id, workspace_id, project_id, title, description, status, priority, due_date, remind_at, estimate_minutes, starred, waiting_for, waiting_context, subtasks, completed_at, position, created_at, updated_at",
          )
          .single();

        if (error || !created) throw new ApiError(500, "Failed to create task");
        taskCreated = true;

        if (tagIds.length > 0) {
          await replaceTaskTags(admin, taskId, tagIds, ctx.userId);
        }

        const tagsMap = await fetchTaskTagsMap(admin, [taskId], [workspaceId]);
        const result: MuseApiResult = {
          status: 201,
          body: { ok: true, task: formatTask(created, tagsMap.get(taskId)) },
        };

        if (reservedIdem) {
          await finalizeIdempotency(admin, ctx.tokenId, action, idempotencyKey, result);
        }
        return result;
      } catch (err) {
        // Never release the reservation after the task row is inserted; otherwise a retry could duplicate it.
        if (reservedIdem && !taskCreated) {
          await releaseIdempotency(admin, ctx.tokenId, action, idempotencyKey);
        }
        throw err;
      }
    }

    case "update_task": {
      assertScope(ctx, TOKEN_SCOPES.WORKSPACE_WRITE);
      const taskId = requireUuid(body.task_id ?? body.id, "task_id");
      const wsIds = ctx.workspaces.map((w) => w.workspaceId);
      if (wsIds.length === 0) throw new ApiError(404, "Task not found");

      const { data: existing, error: fetchErr } = await admin
        .from("tasks")
        .select("id, workspace_id, status, completed_at, subtasks")
        .eq("id", taskId)
        .in("workspace_id", wsIds)
        .neq("status", "deleted")
        .maybeSingle();

      if (fetchErr) throw new ApiError(500, "Failed to load task");
      if (!existing) throw new ApiError(404, "Task not found");

      requireWriteWorkspace(ctx, existing.workspace_id);

      const patch: Record<string, unknown> = { updated_at: now.toISOString() };
      if (body.title !== undefined) {
        const title = clampText(body.title, MAX_TITLE).trim();
        if (!title) throw new ApiError(400, "Task title cannot be empty");
        patch.title = title;
      }
      if (body.description !== undefined) {
        patch.description = clampText(body.description ?? "", MAX_TEXT).trim();
      }
      if (body.status !== undefined) {
        const newStatus = optionalEnum(body.status, TASK_STATUSES, "status") as string;
        patch.status = newStatus;
        if (newStatus === "done" && existing.status !== "done") {
          patch.completed_at = now.toISOString();
        } else if (newStatus !== "done" && existing.status === "done") {
          patch.completed_at = null;
        }
      }
      if (body.priority !== undefined) {
        patch.priority = optionalEnum(body.priority, PRIORITIES, "priority", true);
      }
      if (body.due_date !== undefined) {
        patch.due_date = optionalDate(body.due_date, "due_date");
      }
      if (body.remind_at !== undefined) {
        patch.remind_at = optionalIsoTimestamp(body.remind_at, "remind_at");
      }
      if (body.estimate_minutes !== undefined) {
        patch.estimate_minutes = parseOptionalInt(body.estimate_minutes, "estimate_minutes", 1, 10080);
      }
      if (body.starred !== undefined) {
        patch.starred = parseOptionalBool(body.starred, "starred");
      }
      if (body.waiting_for !== undefined) {
        patch.waiting_for = body.waiting_for === null
          ? null
          : clampText(body.waiting_for, MAX_WAITING_TEXT).trim() || null;
      }
      if (body.waiting_context !== undefined) {
        patch.waiting_context = parseWaitingContext(body.waiting_context);
      }
      if (body.project_id !== undefined) {
        const targetProjectId = optionalUuid(body.project_id, "project_id");
        if (targetProjectId) {
          // Move allowed strictly within the SAME workspace.
          await verifyProjectInWorkspace(admin, targetProjectId, existing.workspace_id);
        }
        patch.project_id = targetProjectId;
      }
      if (body.subtasks !== undefined) {
        patch.subtasks = parseSubtasks(body.subtasks, generateId);
      }

      let nextTagIds: string[] | null = null;
      if (body.tag_ids !== undefined) {
        nextTagIds = await resolveWorkspaceTagIds(admin, existing.workspace_id, body.tag_ids);
      }

      const { data: updated, error: updErr } = await admin
        .from("tasks")
        .update(patch)
        .eq("id", taskId)
        .eq("workspace_id", existing.workspace_id)
        .neq("status", "deleted")
        .select(
          "id, workspace_id, project_id, title, description, status, priority, due_date, remind_at, estimate_minutes, starred, waiting_for, waiting_context, subtasks, completed_at, position, created_at, updated_at",
        )
        .single();

      if (updErr || !updated) throw new ApiError(500, "Failed to update task");

      if (nextTagIds !== null) {
        await replaceTaskTags(admin, taskId, nextTagIds, ctx.userId);
      }

      const tagsMap = await fetchTaskTagsMap(admin, [taskId], [existing.workspace_id]);
      return { status: 200, body: { ok: true, task: formatTask(updated, tagsMap.get(taskId)) } };
    }

    case "complete_task": {
      assertScope(ctx, TOKEN_SCOPES.WORKSPACE_WRITE);
      const taskId = requireUuid(body.task_id ?? body.id, "task_id");
      const wsIds = ctx.workspaces.map((w) => w.workspaceId);
      if (wsIds.length === 0) throw new ApiError(404, "Task not found");

      const { data: existing, error: fetchErr } = await admin
        .from("tasks")
        .select("id, workspace_id")
        .eq("id", taskId)
        .in("workspace_id", wsIds)
        .neq("status", "deleted")
        .maybeSingle();

      if (fetchErr) throw new ApiError(500, "Failed to load task");
      if (!existing) throw new ApiError(404, "Task not found");
      requireWriteWorkspace(ctx, existing.workspace_id);

      const { data: updated, error: updErr } = await admin
        .from("tasks")
        .update({
          status: "done",
          completed_at: now.toISOString(),
          updated_at: now.toISOString(),
        })
        .eq("id", taskId)
        .eq("workspace_id", existing.workspace_id)
        .neq("status", "deleted")
        .select(
          "id, workspace_id, project_id, title, description, status, priority, due_date, remind_at, estimate_minutes, starred, waiting_for, waiting_context, subtasks, completed_at, position, created_at, updated_at",
        )
        .single();

      if (updErr || !updated) throw new ApiError(500, "Failed to complete task");

      const tagsMap = await fetchTaskTagsMap(admin, [taskId], [existing.workspace_id]);
      return { status: 200, body: { ok: true, task: formatTask(updated, tagsMap.get(taskId)) } };
    }

    case "reopen_task": {
      assertScope(ctx, TOKEN_SCOPES.WORKSPACE_WRITE);
      const taskId = requireUuid(body.task_id ?? body.id, "task_id");
      const wsIds = ctx.workspaces.map((w) => w.workspaceId);
      if (wsIds.length === 0) throw new ApiError(404, "Task not found");

      const { data: existing, error: fetchErr } = await admin
        .from("tasks")
        .select("id, workspace_id")
        .eq("id", taskId)
        .in("workspace_id", wsIds)
        .neq("status", "deleted")
        .maybeSingle();

      if (fetchErr) throw new ApiError(500, "Failed to load task");
      if (!existing) throw new ApiError(404, "Task not found");
      requireWriteWorkspace(ctx, existing.workspace_id);

      const nextStatus = optionalEnum(body.status, new Set(["todo", "doing", "waiting"]), "status") ?? "todo";

      const { data: updated, error: updErr } = await admin
        .from("tasks")
        .update({
          status: nextStatus,
          completed_at: null,
          updated_at: now.toISOString(),
        })
        .eq("id", taskId)
        .eq("workspace_id", existing.workspace_id)
        .neq("status", "deleted")
        .select(
          "id, workspace_id, project_id, title, description, status, priority, due_date, remind_at, estimate_minutes, starred, waiting_for, waiting_context, subtasks, completed_at, position, created_at, updated_at",
        )
        .single();

      if (updErr || !updated) throw new ApiError(500, "Failed to reopen task");

      const tagsMap = await fetchTaskTagsMap(admin, [taskId], [existing.workspace_id]);
      return { status: 200, body: { ok: true, task: formatTask(updated, tagsMap.get(taskId)) } };
    }

    case "list_quick": {
      assertScope(ctx, TOKEN_SCOPES.WORKSPACE_READ);
      const wsIds = resolveAllowedWorkspaceIds(ctx, body.workspace_id);
      const { limit, offset } = parsePagination(body);
      const done = parseOptionalBool(body.done, "done");

      if (wsIds.length === 0) {
        return { status: 200, body: { ok: true, items: [], pagination: { limit, offset, count: 0 } } };
      }

      let query = admin
        .from("quick_todos")
        .select("id, workspace_id, text, done, priority, due_date, description, created_at")
        .in("workspace_id", wsIds);

      if (done !== undefined) query = query.eq("done", done);

      const { data: rows, error } = await query
        .order("done", { ascending: true })
        .order("due_date", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) throw new ApiError(500, "Failed to list quick todos");

      const items = rows ?? [];
      return {
        status: 200,
        body: { ok: true, items, pagination: { limit, offset, count: items.length } },
      };
    }

    case "create_quick": {
      const workspaceId = requireUuid(body.workspace_id, "workspace_id");
      requireWriteWorkspace(ctx, workspaceId);

      const text = clampText(body.text ?? body.title, MAX_TITLE).trim();
      if (!text) throw new ApiError(400, "Quick todo text is required");
      const priority = optionalEnum(body.priority, PRIORITIES, "priority", true) ?? null;
      const dueDate = optionalDate(body.due_date, "due_date") ?? null;
      const description = body.description === undefined || body.description === null
        ? null
        : clampText(body.description, MAX_TEXT).trim() || null;

      const qtId = generateId();
      const { data: created, error } = await admin
        .from("quick_todos")
        .insert({
          id: qtId,
          owner: ctx.userId,
          workspace_id: workspaceId,
          text,
          done: false,
          priority,
          due_date: dueDate,
          description,
        })
        .select("id, workspace_id, text, done, priority, due_date, description, created_at")
        .single();

      if (error || !created) throw new ApiError(500, "Failed to create quick todo");

      return { status: 201, body: { ok: true, item: created } };
    }

    case "update_quick": {
      assertScope(ctx, TOKEN_SCOPES.WORKSPACE_WRITE);
      const id = requireUuid(body.id ?? body.quick_id, "id");
      const wsIds = ctx.workspaces.map((w) => w.workspaceId);
      if (wsIds.length === 0) throw new ApiError(404, "Quick todo not found");

      const { data: existing, error: fetchErr } = await admin
        .from("quick_todos")
        .select("id, workspace_id")
        .eq("id", id)
        .in("workspace_id", wsIds)
        .maybeSingle();

      if (fetchErr) throw new ApiError(500, "Failed to load quick todo");
      if (!existing) throw new ApiError(404, "Quick todo not found");
      requireWriteWorkspace(ctx, existing.workspace_id);

      const patch: Record<string, unknown> = {};
      if (body.text !== undefined) {
        const text = clampText(body.text, MAX_TITLE).trim();
        if (!text) throw new ApiError(400, "Quick todo text cannot be empty");
        patch.text = text;
      }
      if (body.done !== undefined) {
        patch.done = parseOptionalBool(body.done, "done");
      }
      if (body.priority !== undefined) {
        patch.priority = optionalEnum(body.priority, PRIORITIES, "priority", true);
      }
      if (body.due_date !== undefined) {
        patch.due_date = optionalDate(body.due_date, "due_date");
      }
      if (body.description !== undefined) {
        patch.description = body.description === null
          ? null
          : clampText(body.description, MAX_TEXT).trim() || null;
      }

      if (Object.keys(patch).length === 0) {
        throw new ApiError(400, "No fields to update");
      }

      const { data: updated, error: updErr } = await admin
        .from("quick_todos")
        .update(patch)
        .eq("id", id)
        .eq("workspace_id", existing.workspace_id)
        .select("id, workspace_id, text, done, priority, due_date, description, created_at")
        .single();

      if (updErr || !updated) throw new ApiError(500, "Failed to update quick todo");

      return { status: 200, body: { ok: true, item: updated } };
    }

    case "search_notes": {
      assertScope(ctx, TOKEN_SCOPES.NOTES_READ);
      const wsIds = resolveAllowedWorkspaceIds(ctx, body.workspace_id);
      const { limit, offset } = parsePagination(body);
      const q = typeof body.query === "string" || typeof body.q === "string"
        ? clampText(body.query ?? body.q, MAX_SEARCH_QUERY).trim()
        : "";

      if (wsIds.length === 0) {
        return { status: 200, body: { ok: true, notes: [], pagination: { limit, offset, count: 0 } } };
      }

      let query = admin
        .from("notes")
        .select("id, workspace_id, title, content, status, pinned, archived, primary_project_id, primary_task_id, updated_at, created_at")
        .in("workspace_id", wsIds)
        .neq("status", "deleted");

      if (q) {
        const escaped = escapePostgrestIlike(q);
        query = query.or(`title.ilike.%${escaped}%,content.ilike.%${escaped}%`);
      }

      const { data: rows, error } = await query
        .order("updated_at", { ascending: false })
        .range(offset, offset + limit - 1);

      if (error) throw new ApiError(500, "Failed to search notes");

      const notes = (rows ?? []).map((n: Record<string, unknown>) => ({
        id: n.id,
        workspace_id: n.workspace_id,
        title: n.title ?? "",
        snippet: snippetFromText(n.content as string | null),
        status: n.status ?? "draft",
        pinned: Boolean(n.pinned),
        archived: Boolean(n.archived),
        primary_project_id: n.primary_project_id ?? null,
        primary_task_id: n.primary_task_id ?? null,
        updated_at: n.updated_at ?? null,
        created_at: n.created_at ?? null,
      }));

      return {
        status: 200,
        body: { ok: true, notes, pagination: { limit, offset, count: notes.length } },
      };
    }

    case "get_note": {
      assertScope(ctx, TOKEN_SCOPES.NOTES_READ);
      const noteId = requireUuid(body.note_id ?? body.id, "note_id");
      const wsIds = ctx.workspaces.map((w) => w.workspaceId);
      if (wsIds.length === 0) throw new ApiError(404, "Note not found");

      const { data: note, error } = await admin
        .from("notes")
        .select("id, workspace_id, title, content, status, pinned, archived, primary_project_id, primary_task_id, tags, updated_at, created_at")
        .eq("id", noteId)
        .in("workspace_id", wsIds)
        .neq("status", "deleted")
        .maybeSingle();

      if (error) throw new ApiError(500, "Failed to load note");
      if (!note) throw new ApiError(404, "Note not found");

      return { status: 200, body: { ok: true, note } };
    }

    default:
      throw new ApiError(400, `Unknown action: ${action}`);
  }
}

export async function processMuseApiRequest(
  rawToken: string,
  rawBody: unknown,
  deps: MuseApiDeps,
): Promise<MuseApiResult> {
  try {
    const ctx = await authenticateRequest(rawToken, deps);

    if (deps.checkRateLimit) {
      const allowed = await deps.checkRateLimit(ctx.userId);
      if (!allowed) {
        return { status: 429, body: { error: "Rate limit exceeded" } };
      }
    }

    if (!isPlainObject(rawBody)) {
      return { status: 400, body: { error: "Invalid JSON body" } };
    }

    const action = typeof rawBody.action === "string" ? rawBody.action.trim() : "";
    if (!action) {
      return { status: 400, body: { error: "Action is required" } };
    }

    const result = await handleAction(ctx, action, rawBody, deps);

    const now = deps.now ? deps.now() : new Date();
    await deps.admin
      .from("user_api_tokens")
      .update({ last_used_at: now.toISOString() })
      .eq("id", ctx.tokenId);

    return result;
  } catch (err) {
    if (err instanceof ApiError) {
      return { status: err.status, body: { error: err.message } };
    }
    return { status: 500, body: { error: "Internal server error" } };
  }
}
