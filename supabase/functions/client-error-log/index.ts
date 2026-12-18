import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  clampText,
  isPayloadTooLargeError,
  readJsonLimited,
} from "../_shared/validate.ts";
import { buildCorsHeaders, checkDbRateLimit, createServiceClient, jsonResponse } from "../_shared/ai.ts";
import { redactSecrets, safeUrl } from "./redact.ts";

const SEVERITIES = new Set(["debug", "info", "warning", "error", "fatal"]);

function numberOrNull(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function sanitizeMetadata(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const json = redactSecrets(JSON.stringify(value)).slice(0, 2000);
  try {
    return JSON.parse(json);
  } catch {
    return {};
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: buildCorsHeaders(req) });
  if (req.method !== "POST") {
    return jsonResponse(req, { error: "Method not allowed" }, 405);
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return jsonResponse(req, { error: "Unauthorized" }, 401);
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_ANON_KEY") ?? "",
    { global: { headers: { Authorization: authHeader } } },
  );

  const { data: { user }, error: authErr } = await supabase.auth.getUser();
  if (authErr || !user) {
    console.warn("client-error-log unauthorized request:", { hasAuthError: Boolean(authErr), hasUser: Boolean(user) });
    return jsonResponse(req, { error: "Unauthorized" }, 401);
  }

  const allowed = await checkDbRateLimit(createServiceClient(), user.id, "client-error-log", 60);
  if (!allowed) {
    return jsonResponse(req, { error: "Rate limit exceeded" }, 429);
  }

  let body;
  try {
    body = await readJsonLimited(req);
  } catch (parseErr) {
    if (isPayloadTooLargeError(parseErr)) {
      return jsonResponse(req, { error: "Payload too large" }, 413);
    }
    return jsonResponse(req, { error: "Invalid JSON body" }, 400);
  }

  const severity = SEVERITIES.has(body?.severity) ? body.severity : "error";
  const message = redactSecrets(clampText(body?.message, 1200)).trim();
  if (!message) {
    return jsonResponse(req, { error: "message is required" }, 400);
  }

  const payload = {
    user_id: user.id,
    severity,
    type: clampText(body?.type, 80) || "client_error",
    message,
    filename: clampText(body?.filename, 500) || null,
    lineno: numberOrNull(body?.lineno),
    colno: numberOrNull(body?.colno),
    stack: redactSecrets(clampText(body?.stack, 6000)) || null,
    url: safeUrl(clampText(body?.url, 1000)) || null,
    user_agent: clampText(req.headers.get("user-agent"), 500) || null,
    app_version: clampText(body?.appVersion ?? body?.app_version, 80) || null,
    metadata: sanitizeMetadata(body?.metadata),
  };

  const { error } = await supabase.from("app_error_logs").insert(payload);
  if (error) {
    console.error("client-error-log insert failed:", error);
    return jsonResponse(req, { error: "Failed to save error log" }, 500);
  }

  return jsonResponse(req, { ok: true });
});
