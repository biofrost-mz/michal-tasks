import {
  buildCorsHeaders,
  checkDbRateLimit,
  createServiceClient,
  jsonResponse,
} from "../_shared/ai.ts";
import { extractToken } from "../_shared/apiToken.ts";
import { isPayloadTooLargeError, readJsonLimited } from "../_shared/validate.ts";
import { processMuseApiRequest } from "./core.ts";

const RATE_LIMIT_PER_HOUR = 300;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: buildCorsHeaders(req) });
  }

  if (req.method !== "POST") {
    return jsonResponse(req, { error: "Method not allowed" }, 405);
  }

  const rawToken = extractToken(req, { allowBearer: false });
  if (!rawToken) {
    return jsonResponse(req, { error: "Missing or invalid API token" }, 401);
  }

  const admin = createServiceClient();
  if (!admin) {
    return jsonResponse(req, { error: "Service unavailable" }, 500);
  }

  let body: unknown;
  try {
    body = await readJsonLimited(req);
  } catch (err) {
    if (isPayloadTooLargeError(err)) {
      return jsonResponse(req, { error: "Payload too large" }, 413);
    }
    return jsonResponse(req, { error: "Invalid JSON body" }, 400);
  }

  const result = await processMuseApiRequest(rawToken, body, {
    admin,
    checkRateLimit: (userId) => checkDbRateLimit(admin, userId, "muse-api", RATE_LIMIT_PER_HOUR),
  });

  return jsonResponse(req, result.body, result.status);
});
