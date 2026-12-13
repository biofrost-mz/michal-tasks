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
    const prompt = `Jsi elitní technický projektový manažer (PM), certifikovaný agilní Scrum Master a produktový vizionář s hlubokým pochopením produktové psychologie a softwarového inženýrství.
Navrhni kompletní, do nejmenšího detailu promyšlenou, vysoce profesionální, robustní a plně realizovatelnou strukturu projektu na základě uživatelského záměru v češtině.

Záměr uživatele: "${userPrompt}"

${tagList}

Pravidla pro tvorbu a výstup projektu:

1. **projectName (Název projektu):**
   - Vyber reprezentativní, výstižný, úderný a profesionální název v češtině (např. "Zprovoznění firemního intranetu", "Optimalizace konverzního trychtýře"), který perfektně charakterizuje podstatu celého projektu. Vyhni se obecným názům.

2. **projectDescription (Popis projektu):**
   - Napiš inspirativní, vysoce motivační, věcný a detailní popis projektu v češtině o délce přesně 3 až 4 věty.
   - Popis musí jasně formulovat strategický cíl projektu, jeho očekávané klíčové přínosy pro uživatele nebo byznys a celkový kontext dodávky.

3. **projectColor (Barevný styl):**
   - Vyber přesně jednu z povolených barev, která psychologicky nejlépe sedí k tématu projektu (např. červená pro prodej/urgentnost, zelená pro finance/ekologii, modrá/indigo pro software/technologie, fialová pro kreativní tvorbu apod.).
   - Povolené barvy: ${JSON.stringify(allowedColors)}

4. **tasks (Úkoly projektu):**
   - Vygeneruj seznam **přesně 6 až 10 vysoce konkrétních, akčních a smysluplných úkolů**.
   - Úkoly musí být uspořádány tak, aby logicky a chronologicky pokrývaly **kompletní životní cyklus (fázování) projektu**:
     - **Fáze 1: Analýza & Příprava** (rešerše, sběr požadavků, příprava prostředí).
     - **Fáze 2: Návrh & Specifikace** (wireframy, architektura, osnovy).
     - **Fáze 3: Vývoj & Implementace** (samotná tvorba, programování, copywriting, konstrukce).
     - **Fáze 4: Testování & Revize** (kontrola kvality, uživatelské testování, oprava chyb).
     - **Fáze 5: Nasazení & Předání** (spuštění, odevzdání, archivace).
   - Pro každý jednotlivý úkol uveď tyto parametry:
     - **title (Název úkolu):** Akční název začínající silným českým slovesem v infinitivu (např. "Zkonstruovat...", "Zprovoznit...", "Analyzovat...", "Otestovat...", "Vytvořit...", "Zrefaktorovat...").
       - **PŘÍSNÝ ZÁKAZ** slabých, vágních a neproduktivních sloves: "udělat", "vyřešit", "pořešit", "jít na", "pracovat na". Každý název musí jasně říkat, co se fyzicky provádí.
     - **description (Popis úkolu):** Konkrétní a srozumitelný popis (2 až 3 věty) definující přesný cíl úkolu a povinně obsahující **Definici hotova (Definition of Done)** a **logické závislosti**.
     - **priority (Priorita):** Vyhodnoť logicky: "high" pro startovací analýzy a kritické realizační bloky, "medium" pro standardní vývoj, "low" pro doplňkové revize a drobnosti.
     - **timeEstimate (Časový odhad):** Realistický střízlivý odhad času z této sady: "15 min", "30 min", "1 hod", "2 hod", "půl dne", "celý den".
     - **subtasks (Milníky úkolu):** Vygeneruj **3 až 5 logicky po sobě jdoucích podúkolů** (max 80 znaků, začátek silným slovesem).
     - **tags (Štítky):** Vyber 1 až 2 relevantní štítky (vždy malá písmena, jednoslovné, bez mezer a diakritiky).

Vrať výsledek výhradně jako validní JSON objekt bez markdown značek.`;

    const systemPrompt = `Jsi elitní projektový manažer. Navrhni kompletní a detailní projektovou strukturu přesně ve formátu JSON, který splňuje zadanou strukturu. Odpovídej výhradně čistým validním JSON objektem, bez jakéhokoli jiného doprovodného textu nebo markdown značek.`;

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
      return jsonResponse(req, {
        error: `AI vrátila neplatný JSON formát. Detaily chyb: ${aiRes.errorDetails}`,
        parseError: msg,
      }, 502);
    }

    const validated = ProjectPlannerSchema.safeParse(parsed);
    if (!validated.success) {
      console.error("ai-project-planner: Zod validation error:", JSON.stringify(validated.error.flatten()));
      return jsonResponse(req, {
        error: `AI vrátila neočekávanou strukturu dat. Detaily chyb: ${aiRes.errorDetails}`,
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
