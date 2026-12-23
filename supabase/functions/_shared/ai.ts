import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { CLAUDE_MODELS, GEMINI_MODELS, THINKING_ROOM, claudeBody, readClaude, readGemini } from "./aiModels.ts";

const DEFAULT_ALLOWED_ORIGINS = [
  "https://tasks.zichmichal.cz",
  "https://zentero.cz",
];

function isLocalOrigin(origin: string): boolean {
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
}

export function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  const envOrigin = Deno.env.get("APP_URL")?.replace(/\/+$/, "") || "";
  const allowed = new Set(DEFAULT_ALLOWED_ORIGINS);
  if (envOrigin) allowed.add(envOrigin);

  let allowOrigin = envOrigin || DEFAULT_ALLOWED_ORIGINS[0];
  if (origin && (allowed.has(origin) || isLocalOrigin(origin))) {
    allowOrigin = origin;
  }

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-api-key",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

export async function isValidCronRequest(req: Request): Promise<boolean> {
  const expected = Deno.env.get("CRON_SECRET") || "";
  const provided = req.headers.get("x-cron-secret") || "";
  if (!expected || !provided) return false;

  const encoder = new TextEncoder();
  const [expectedHash, providedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
  ]);
  const a = new Uint8Array(expectedHash);
  const b = new Uint8Array(providedHash);
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export function jsonResponse(
  req: Request,
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      "Content-Type": "application/json",
      ...extraHeaders,
    },
  });
}

const memoryRateLimitMap = new Map<string, { count: number; windowStart: number }>();

function checkMemoryRateLimit(key: string, maxPerHour: number): boolean {
  const now = Date.now();
  const entry = memoryRateLimitMap.get(key);
  if (!entry || now - entry.windowStart > 60 * 60 * 1000) {
    memoryRateLimitMap.set(key, { count: 1, windowStart: now });
    return true;
  }
  if (entry.count >= maxPerHour) return false;
  entry.count += 1;
  return true;
}

export function createServiceClient(): SupabaseClient | null {
  const url = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function checkDbRateLimit(
  serviceClient: SupabaseClient | null,
  userId: string,
  functionName: string,
  maxPerHour: number,
): Promise<boolean> {
  const memKey = `${userId}:${functionName}`;
  if (!serviceClient) {
    return checkMemoryRateLimit(memKey, maxPerHour);
  }

  try {
    const { data, error } = await serviceClient.rpc("check_and_increment_rate_limit", {
      p_user_id: userId,
      p_function_name: functionName,
      p_max_per_hour: maxPerHour,
    });

    if (error) {
      console.warn(`${functionName}: check_and_increment_rate_limit failed, falling back to memory:`, error.message);
      return checkMemoryRateLimit(memKey, maxPerHour);
    }

    return Boolean(data);
  } catch (err) {
    console.warn(`${functionName}: rate limit DB fallback:`, err);
    return checkMemoryRateLimit(memKey, maxPerHour);
  }
}

export type AiTier = "flash" | "pro";

export interface AiMessage {
  role: "user" | "model";
  text: string;
}

export interface CallAiOptions {
  tier: AiTier;
  system: string;
  messages: AiMessage[];
  jsonMode?: boolean;
  responseSchema?: Record<string, unknown>;
  temperature?: number;
  maxOutputTokens?: number;
  claudeMaxTokens?: number;
  logPrefix: string;
}

export interface CallAiResult {
  text: string;
  model: string;
  provider: "gemini" | "claude";
  errorDetails: string;
}

// Dva pokusy u Googlu a jeden u záložního modelu se musí vejít do limitu Edge funkce.
const GEMINI_TIMEOUT_MS = 45_000;
const CLAUDE_TIMEOUT_MS = 50_000;

export async function callAi(options: CallAiOptions): Promise<CallAiResult> {
  const {
    tier,
    system,
    messages,
    jsonMode = false,
    responseSchema,
    temperature = 0.4,
    maxOutputTokens = 8192,
    claudeMaxTokens = 2048,
    logPrefix,
  } = options;

  let errorDetails = "";

  const geminiKey = Deno.env.get("GOOGLE_GENERATIVE_AI_API_KEY");
  if (geminiKey) {
    const geminiContents = messages.map((m) => ({
      role: m.role === "model" ? "model" : "user",
      parts: [{ text: m.text }],
    }));

    const generationConfig: Record<string, unknown> = {
      temperature,
      maxOutputTokens: maxOutputTokens + THINKING_ROOM,
    };
    if (jsonMode || responseSchema) {
      generationConfig.responseMimeType = "application/json";
    }
    if (responseSchema) {
      generationConfig.responseSchema = responseSchema;
    }

    for (const modelName of GEMINI_MODELS[tier]) {
      try {
        console.log(`${logPrefix}: Volám Google Gemini API (${modelName})...`);
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": geminiKey,
            },
            body: JSON.stringify({
              contents: geminiContents,
              systemInstruction: { parts: [{ text: system }] },
              generationConfig,
            }),
            signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
          },
        );

        if (resp.ok) {
          const data = await resp.json();
          const { text, problem } = readGemini(data);
          if (text) {
            console.log(`${logPrefix}: Google Gemini API (${modelName}) úspěšně odpověděl.`);
            return { text, model: modelName, provider: "gemini", errorDetails };
          }
          console.warn(`${logPrefix}: Gemini (${modelName}) nevrátil použitelnou odpověď: ${problem}.`);
          errorDetails += `[Gemini ${modelName}: ${problem}] `;
        } else {
          const errText = await resp.text();
          console.warn(`${logPrefix}: Gemini (${modelName}) chyba ${resp.status}: ${errText.slice(0, 300)}`);
          errorDetails += `[Gemini ${modelName} status ${resp.status}: ${errText.slice(0, 150)}] `;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`${logPrefix}: Gemini (${modelName}) výjimka:`, msg);
        errorDetails += `[Gemini ${modelName} výjimka: ${msg}] `;
      }
    }
  } else {
    console.warn(`${logPrefix}: Chybí GOOGLE_GENERATIVE_AI_API_KEY, přecházím na zálohu (Claude).`);
    errorDetails += "[Gemini: chybí API klíč] ";
  }

  // Záložní Anthropic Claude
  const anthropicKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!anthropicKey) {
    throw new Error(`AI není dostupné. Detaily chyb: ${errorDetails} + [Claude: chybí API klíč]`);
  }

  const claudeModel = CLAUDE_MODELS[tier];
  console.log(`${logPrefix}: Spouštím záložní volání Anthropic Claude (${claudeModel.id})...`);

  const claudeResp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": anthropicKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify(claudeBody(tier, { system, messages, maxTokens: claudeMaxTokens })),
    signal: AbortSignal.timeout(CLAUDE_TIMEOUT_MS),
  }).catch((err) => {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`AI není dostupné. Detaily chyb: ${errorDetails}[Claude výjimka: ${msg}]`);
  });

  if (!claudeResp.ok) {
    const errText = await claudeResp.text();
    console.error(`${logPrefix}: Claude API error:`, errText);
    errorDetails += `[Claude status ${claudeResp.status}: ${errText.slice(0, 150)}]`;
    throw new Error(`AI není dostupné. Detaily chyb: ${errorDetails}`);
  }

  const claudeData = await claudeResp.json();
  const { text: claudeText, problem } = readClaude(claudeData);
  if (!claudeText) {
    errorDetails += `[Claude: ${problem}]`;
    throw new Error(`AI není dostupné. Detaily chyb: ${errorDetails}`);
  }

  console.log(`${logPrefix}: Anthropic Claude (${claudeModel.label}) úspěšně odpověděl.`);
  return { text: claudeText, model: claudeModel.label, provider: "claude", errorDetails };
}
