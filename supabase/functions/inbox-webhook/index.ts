import {
  buildCorsHeaders,
  checkDbRateLimit,
  createServiceClient,
  jsonResponse,
} from "../_shared/ai.ts";
import {
  clampText,
  isPayloadTooLargeError,
  MAX_TEXT,
  MAX_TITLE,
  readJsonLimited,
} from "../_shared/validate.ts";

const VALID_PRIORITIES = new Set(["low", "medium", "high"]);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// Stejné role jako v create_inbox_webhook_token a v pravidlech pro zápis obsahu.
const WRITER_ROLES = new Set(["owner", "admin", "member"]);

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function extractToken(req: Request): string {
  const apiKey = req.headers.get("x-api-key")?.trim();
  if (apiKey) return apiKey;
  const auth = req.headers.get("authorization") || "";
  if (auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return "";
}

function parseDueDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return DATE_RE.test(trimmed) ? trimmed : null;
}

function parseRemindAt(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const ts = Date.parse(trimmed);
  return Number.isNaN(ts) ? null : new Date(ts).toISOString();
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: buildCorsHeaders(req) });
  }

  if (req.method !== "POST") {
    return jsonResponse(req, { error: "Method not allowed" }, 405);
  }

  const rawToken = extractToken(req);
  if (!rawToken || !rawToken.startsWith("znt_")) {
    return jsonResponse(req, { error: "Missing or invalid API token" }, 401);
  }

  const admin = createServiceClient();
  if (!admin) {
    return jsonResponse(req, { error: "Service unavailable" }, 500);
  }

  const tokenHash = await sha256Hex(rawToken);
  const { data: tokenRow, error: tokenErr } = await admin
    .from("user_api_tokens")
    .select("id, user_id, workspace_id")
    .eq("token_hash", tokenHash)
    .is("revoked_at", null)
    .maybeSingle();

  if (tokenErr) {
    return jsonResponse(req, { error: "Token verification failed" }, 500);
  }
  if (!tokenRow) {
    return jsonResponse(req, { error: "Unauthorized" }, 401);
  }

  // Role se ověřuje jen při vytvoření tokenu (create_inbox_webhook_token).
  // Servisní klient obchází RLS, proto při každém požadavku znovu ověř aktuální
  // členství: odebraný člen ani pozorovatel nesmí přes starý token zapisovat.
  const { data: membership, error: membershipErr } = await admin
    .from("workspace_members")
    .select("role")
    .eq("workspace_id", tokenRow.workspace_id)
    .eq("user_id", tokenRow.user_id)
    .maybeSingle();

  if (membershipErr) {
    return jsonResponse(req, { error: "Token verification failed" }, 500);
  }
  if (!membership || !WRITER_ROLES.has(membership.role)) {
    return jsonResponse(req, { error: "Workspace access denied" }, 403);
  }

  const allowed = await checkDbRateLimit(admin, tokenRow.user_id, "inbox-webhook", 120);
  if (!allowed) {
    return jsonResponse(req, { error: "Rate limit exceeded" }, 429);
  }

  let body: Record<string, unknown>;
  try {
    body = (await readJsonLimited(req)) as Record<string, unknown>;
  } catch (err) {
    if (isPayloadTooLargeError(err)) {
      return jsonResponse(req, { error: "Payload too large" }, 413);
    }
    return jsonResponse(req, { error: "Invalid JSON body" }, 400);
  }

  const title = clampText(body?.title ?? body?.text, MAX_TITLE).trim();
  if (!title) {
    return jsonResponse(req, { error: "Task title is required" }, 400);
  }

  const description = clampText(body?.description ?? body?.notes ?? "", MAX_TEXT).trim();
  const rawPriority = typeof body?.priority === "string" ? body.priority.trim().toLowerCase() : "";
  const priority = VALID_PRIORITIES.has(rawPriority) ? rawPriority : null;
  const dueDate = parseDueDate(body?.dueDate ?? body?.due_date);
  const remindAt = parseRemindAt(body?.remindAt ?? body?.remind_at);

  const target = typeof body?.target === "string" && body.target.trim().toLowerCase() === "task"
    ? "task"
    : "quick";

  let responsePayload: Record<string, unknown>;

  if (target === "task") {
    const taskId = crypto.randomUUID();
    const { data: inserted, error: insertErr } = await admin
      .from("tasks")
      .insert({
        id: taskId,
        owner: tokenRow.user_id,
        created_by: tokenRow.user_id,
        workspace_id: tokenRow.workspace_id,
        title,
        description,
        status: "todo",
        priority,
        due_date: dueDate,
        remind_at: remindAt,
        position: Date.now(),
        starred: false,
        phases: [],
        subtasks: [],
      })
      .select("id, title, workspace_id, due_date, priority, status")
      .single();

    if (insertErr) {
      return jsonResponse(req, { error: "Failed to create task" }, 500);
    }
    responsePayload = { ok: true, target: "task", task: inserted };
  } else {
    const qtId = crypto.randomUUID();
    const { data: inserted, error: insertErr } = await admin
      .from("quick_todos")
      .insert({
        id: qtId,
        owner: tokenRow.user_id,
        workspace_id: tokenRow.workspace_id,
        text: title,
        done: false,
        priority,
        due_date: dueDate,
        description: description || null,
      })
      .select("id, text, workspace_id, due_date, priority, done")
      .single();

    if (insertErr) {
      return jsonResponse(req, { error: "Failed to create quick todo" }, 500);
    }
    responsePayload = { ok: true, target: "quick", quickTodo: inserted };
  }

  await admin
    .from("user_api_tokens")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", tokenRow.id);

  return jsonResponse(req, responsePayload, 201);
});
