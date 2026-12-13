import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { z } from "https://esm.sh/zod@3";
import {
  MAX_TEXT,
  clampStringArray,
  clampText,
  isPayloadTooLargeError,
  readJsonLimited,
} from "../_shared/validate.ts";
import {
  buildCorsHeaders,
  callAi,
  checkDbRateLimit,
  createServiceClient,
  jsonResponse,
} from "../_shared/ai.ts";

const RATE_LIMIT_MAX = 15;

const ProjectPlannerSchema = z.object({
  projectName: z.string().min(1).max(100),
  projectDescription: z.string().min(1).max(500),
  projectColor: z.string(),
  tasks: z.array(z.object({
    title: z.string().min(1).max(120),
    description: z.string().max(500),
    priority: z.enum(["low", "medium", "high"]),
    timeEstimate: z.enum(["15 min", "30 min", "1 hod", "2 hod", "půl dne", "celý den"]),
    subtasks: z.array(z.string()).transform((arr) => arr.filter((s) => s.length > 0)),
    tags: z.array(z.string()).transform((arr) => arr.filter((s) => s.length > 0)),
  })).min(3).max(12),
});

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    projectName: { type: "STRING" },
    projectDescription: { type: "STRING" },
    projectColor: { type: "STRING" },
    tasks: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          title: { type: "STRING" },
          description: { type: "STRING" },
          priority: { type: "STRING", enum: ["low", "medium", "high"] },
          timeEstimate: { type: "STRING", enum: ["15 min", "30 min", "1 hod", "2 hod", "půl dne", "celý den"] },
          subtasks: { type: "ARRAY", items: { type: "STRING" } },
          tags: { type: "ARRAY", items: { type: "STRING" } },
        },
        required: ["title", "description", "priority", "timeEstimate", "subtasks", "tags"],
      },
    },
  },
  required: ["projectName", "projectDescription", "projectColor", "tasks"],
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: buildCorsHeaders(req) });
  if (req.method !== "POST") return jsonResponse(req, { error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse(req, { error: "Unauthorized" }, 401);
    }
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) {
      return jsonResponse(req, { error: "Unauthorized" }, 401);
    }

    const serviceClient = createServiceClient();
    const allowed = await checkDbRateLimit(serviceClient, user.id, "ai-project-planner", RATE_LIMIT_MAX);
    if (!allowed) {
      return jsonResponse(
        req,
        { error: `Limit překročen — max ${RATE_LIMIT_MAX} generování projektů za hodinu.` },
        429,
        { "Retry-After": "3600" },
      );
    }

    let body;
    try {
      body = await readJsonLimited(req);
    } catch (parseErr) {
      if (isPayloadTooLargeError(parseErr)) {
        return jsonResponse(req, { error: "Payload too large" }, 413);
      }
      return jsonResponse(req, { error: "Neplatný požadavek. Tělo musí být platný JSON." }, 400);
    }
    const userPrompt = clampText(body?.userPrompt, MAX_TEXT);
    const availableTags = clampStringArray(body?.availableTags, 50, 40);

    if (!userPrompt?.trim()) {
      return jsonResponse(req, { error: "userPrompt je povinný." }, 400);
    }

    const tagList = Array.isArray(availableTags) && availableTags.length > 0
      ? `Dostupné štítky v aplikaci (pokud se hodí, preferuj je): ${availableTags.join(", ")}`
      : "Žádné stávající štítky.";

    const allowedColors = ["#3b82f6", "#22c55e", "#f59e0b", "#8b5cf6", "#ef4444", "#06b6d4", "#ec4899", "#84cc16"];
    const prompt = `Navrhni praktickou, dobře realizovatelnou strukturu projektu v češtině na základě uživatelského zadání (může jít o pracovní, IT, marketingový, organizační i osobní projekt).

Zadání projektu: "${userPrompt}"

${tagList}

Pravidla:
1. **projectName**: Výstižný, přirozený a konkrétní název projektu v češtině.
2. **projectDescription**: Věcný popis projektu (2–3 věty) — co je cílem a jaký je hlavní výstup.
3. **projectColor**: Vyber přesně jednu barvu z: ${JSON.stringify(allowedColors)}
4. **tasks**: Navrhni **6 až 10 konkrétních, logicky navazujících úkolů** od přípravy přes realizaci po dokončení/kontrolu.
   - **title**: Přirozený akční název v češtině začínající slovesem.
   - **description**: Stručný popis (1–3 věty) s jasným výsledkem (co musí být hotovo).
   - **priority**: "high" | "medium" | "low" podle důležitosti a návaznosti.
   - **timeEstimate**: Přesně jedna z hodnot: "15 min", "30 min", "1 hod", "2 hod", "půl dne", "celý den".
   - **subtasks**: 3 až 5 konkrétních kroků (max 80 znaků).
   - **tags**: 1 až 2 relevantní štítky (malá písmena, jednoslovné; preferuj dostupné štítky).

Vrať POUZE validní JSON objekt bez markdown značek.`;

    const systemPrompt = `Jsi praktický projektový plánovač. Navrhni kompletní strukturu projektu přesně podle požadovaného JSON schématu v přirozené češtině, bez doprovodného textu.`;

    let aiRes;
    try {
      aiRes = await callAi({
        tier: "pro",
        system: systemPrompt,
        messages: [{ role: "user", text: prompt }],
        jsonMode: true,
        responseSchema: GEMINI_RESPONSE_SCHEMA,
        temperature: 0.6,
        maxOutputTokens: 8192,
        claudeMaxTokens: 2500,
        logPrefix: "ai-project-planner",
      });
    } catch (aiErr) {
      const msg = aiErr instanceof Error ? aiErr.message : String(aiErr);
      return jsonResponse(req, { error: msg }, 502);
    }

    let cleanedText = aiRes.text.trim();
    if (cleanedText.startsWith("```")) {
      cleanedText = cleanedText.replace(/^```[a-z]*\n?/i, "").replace(/```$/, "").trim();
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(cleanedText);
    } catch (parseErr: unknown) {
      const msg = parseErr instanceof Error ? parseErr.message : String(parseErr);
      console.error("ai-project-planner: JSON parse error:", { message: msg, outputLength: cleanedText.length });
      const detailSuffix = aiRes.errorDetails ? ` (${aiRes.errorDetails})` : "";
      return jsonResponse(req, {
        error: `AI vrátila neplatný JSON formát.${detailSuffix}`,
        parseError: msg,
      }, 502);
    }

    const validated = ProjectPlannerSchema.safeParse(parsed);
    if (!validated.success) {
      console.error("ai-project-planner: Zod validation error:", JSON.stringify(validated.error.flatten()));
      const detailSuffix = aiRes.errorDetails ? ` (${aiRes.errorDetails})` : "";
      return jsonResponse(req, {
        error: `AI vrátila neočekávanou strukturu dat.${detailSuffix}`,
        validationErrors: validated.error.flatten(),
      }, 502);
    }

    return jsonResponse(req, {
      result: validated.data,
      meta: { model: aiRes.model, provider: aiRes.provider },
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("ai-project-planner: unhandled error:", e);
    return jsonResponse(req, { error: `Interní chyba serveru: ${msg}` }, 500);
  }
});
