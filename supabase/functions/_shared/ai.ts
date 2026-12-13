import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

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
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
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
    const now = new Date();
    const windowDate = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), now.getUTCHours(), 0, 0, 0),
    );
    const windowStart = windowDate.toISOString();

    const { data: existing, error: selErr } = await serviceClient
      .from("ai_rate_limits")
      .select("id, request_count")
      .eq("user_id", userId)
      .eq("function_name", functionName)
      .eq("window_start", windowStart)
      .maybeSingle();

    if (selErr) {
      console.warn(`${functionName}: ai_rate_limits select failed, falling back to memory:`, selErr.message);
      return checkMemoryRateLimit(memKey, maxPerHour);
    }

    if (!existing) {
      const { error: insErr } = await serviceClient.from("ai_rate_limits").insert({
        user_id: userId,
        function_name: functionName,
        window_start: windowStart,
        request_count: 1,
      });
      if (insErr) {
        console.warn(`${functionName}: ai_rate_limits insert failed:`, insErr.message);
        return checkMemoryRateLimit(memKey, maxPerHour);
      }
      return true;
    }

    if (existing.request_count >= maxPerHour) {
      return false;
    }

    const { error: updErr } = await serviceClient
      .from("ai_rate_limits")
      .update({
        request_count: existing.request_count + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id);

    if (updErr) {
      console.warn(`${functionName}: ai_rate_limits update failed:`, updErr.message);
      return checkMemoryRateLimit(memKey, maxPerHour);
    }

    return true;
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

const GEMINI_MODELS: Record<AiTier, string[]> = {
  flash: ["gemini-2.5-flash", "gemini-2.5-flash-lite"],
  pro: ["gemini-2.5-pro", "gemini-2.5-flash"],
};

const CLAUDE_MODELS: Record<AiTier, { id: string; label: string }> = {
  flash: { id: "claude-haiku-4-5-20251001", label: "Claude Haiku 4.5" },
  pro: { id: "claude-sonnet-4-5-20250929", label: "Claude Sonnet 4.5" },
};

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
      maxOutputTokens,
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
          },
        );

        if (resp.ok) {
          const data = await resp.json();
          const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
          if (text) {
            console.log(`${logPrefix}: Google Gemini API (${modelName}) úspěšně odpověděl.`);
            return { text, model: modelName, provider: "gemini", errorDetails };
          }
          console.warn(`${logPrefix}: Gemini (${modelName}) vrátil prázdnou odpověď.`);
          errorDetails += `[Gemini ${modelName}: prázdná odpověď] `;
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

  const claudeMessages = messages.map((m) => ({
    role: m.role === "model" ? "assistant" : "user",
    content: m.text,
  }));

  const claudeResp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": anthropicKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: claudeModel.id,
      max_tokens: claudeMaxTokens,
      system,
      messages: claudeMessages,
    }),
  });

  if (!claudeResp.ok) {
    const errText = await claudeResp.text();
    console.error(`${logPrefix}: Claude API error:`, errText);
    errorDetails += `[Claude status ${claudeResp.status}: ${errText.slice(0, 150)}]`;
    throw new Error(`AI není dostupné. Detaily chyb: ${errorDetails}`);
  }

  const claudeData = await claudeResp.json();
  const claudeText = claudeData.content?.[0]?.text?.trim() || "";
  if (!claudeText) {
    errorDetails += "[Claude: prázdná odpověď]";
    throw new Error(`AI není dostupné. Detaily chyb: ${errorDetails}`);
  }

  console.log(`${logPrefix}: Anthropic Claude (${claudeModel.label}) úspěšně odpověděl.`);
  return { text: claudeText, model: claudeModel.label, provider: "claude", errorDetails };
}
