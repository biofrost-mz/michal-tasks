import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { z } from "https://esm.sh/zod@3";
import {
  MAX_TEXT,
  MAX_TITLE,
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

const RATE_LIMIT_MAX = 20;

const TaskOptimizationSchema = z.object({
  optimizedTitle: z.string().min(1).max(120),
  suggestedProject: z.string().nullable().transform((v) => v || null),
  suggestedTags: z.array(z.string()).transform((arr) => arr.filter((s) => s.length > 0)).pipe(z.array(z.string()).max(3)),
  timeEstimate: z.enum(["15 min", "30 min", "1 hod", "2 hod", "půl dne", "celý den"]),
  subtasks: z.array(z.string()).transform((arr) => arr.filter((s) => s.length > 0)).pipe(z.array(z.string()).min(3).max(6)),
});

const GEMINI_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    optimizedTitle: { type: "STRING" },
    suggestedProject: { type: "STRING" },
    suggestedTags: { type: "ARRAY", items: { type: "STRING" } },
    timeEstimate: {
      type: "STRING",
      enum: ["15 min", "30 min", "1 hod", "2 hod", "půl dne", "celý den"],
    },
    subtasks: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["optimizedTitle", "suggestedProject", "suggestedTags", "timeEstimate", "subtasks"],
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
    const allowed = await checkDbRateLimit(serviceClient, user.id, "gemini-task-optimize", RATE_LIMIT_MAX);
    if (!allowed) {
      return jsonResponse(
        req,
        { error: `Rate limit exceeded — max ${RATE_LIMIT_MAX} optimalizací za hodinu.` },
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
    const currentTitle = clampText(body?.currentTitle, MAX_TITLE);
    const currentDescription = clampText(body?.currentDescription, MAX_TEXT);
    const availableProjects = clampStringArray(body?.availableProjects, 50, 80);
    const availableTags = clampStringArray(body?.availableTags, 50, 40);

    if (!currentTitle?.trim()) {
      return jsonResponse(req, { error: "currentTitle je povinný." }, 400);
    }

    const projectList = Array.isArray(availableProjects) && availableProjects.length > 0
      ? `Dostupné projekty: ${availableProjects.join(", ")}`
      : "Žádné projekty zatím.";

    const tagList = Array.isArray(availableTags) && availableTags.length > 0
      ? `Dostupné tagy: ${availableTags.join(", ")}`
      : "Žádné tagy zatím.";

    const prompt = `Jsi absolutní špička v oboru osobní produktivity, elitní certifikovaný GTD (Getting Things Done) kouč a ostřílený Scrum Master / Agile Product Owner. Tvá kognitivní schopnost dekonstruovat vágní, chaotické nebo kusé zadání do precizních, strukturovaných a okamžitě vykonatelných kroků nemá obdoby.

Zanalyzuj zadaný úkol a navrhni jeho kompletní, vysoce profesionální optimalizaci. Tvým výstupem musí být dokonale validní JSON splňující zadané schéma.

Vstupní údaje k analýze:
- Název úkolu: "${currentTitle}"
${currentDescription ? `- Popis úkolu: "${currentDescription}"` : "- Popis úkolu: (bez popisu)"}

Workspace kontext (Zde jsou reálná stávající data z uživatelovy aplikace, která musíš přednostně využít):
- ${projectList}
- ${tagList}

Pravidla pro optimalizaci (všechny výstupy vygeneruj výhradně v bezchybné češtině):

1. **optimizedTitle (Optimalizovaný název úkolu):**
   - Transformuj původní název na silný, jasný, srozumitelný a nekompromisně akční titul začínající prémiovým, specifickým slovesem v infinitivu.
   - Název musí přesně definovat měřitelný nebo hmatatelný výsledek (Definition of Done) a zachovat veškerý věcný kontext původního zadání.
   - **KATEGORICKÝ ZÁKAZ** slabých, vágních a líných sloves: "udělat", "vyřešit", "pořešit", "připravit", "nastavit", "naplánovat", "zajistit", "podívat se", "zkusit", "pracovat na".
   - Místo nich použij vysoce specifická akční slovesa, jako např.: "zanalyzovat", "zkonstruovat", "zvalidovat", "naimplementovat", "zrefaktorovat", "vypracovat", "shromáždit", "projednat", "zintegrovat", "sepsat", "otestovat", "zprovoznit", "publikovat", "objednat".

2. **suggestedProject (Doporučený projekt):**
   - Pečlivě projdi seznam dostupných projektů. Vyber pouze ten JEDINÝ existující projekt, který tématicky dokonale ladí s úkolem.
   - Pokud žádný projekt v seznamu úzce nesouvisí, vrať prázdný řetězec "" nebo null. Nikdy nevymýšlej nové projekty!

3. **suggestedTags (Navržené tagy):**
   - Navrhni **1 až 3** nejrelevantnější štítky. Prioritně vybírej ze seznamu dostupných tagů. Nový tag (max 1) musí být malá písmena, jednoslovný, bez diakritiky a bez mezer.

4. **timeEstimate (Časový odhad):**
   - Hodnota musí být striktně vybrána z tohoto výčtu: "15 min", "30 min", "1 hod", "2 hod", "půl dne", "celý den".

5. **subtasks (Chronologický životní cyklus - krok za krokem):**
   - Vygeneruj přesně **3 až 6 konkrétních, akčních a atomických podúkolů** (max 80 znaků, začátek silným slovesem v infinitivu).

Vrať výsledek jako čistý JSON objekt:
{
  "optimizedTitle": "string",
  "suggestedProject": "string",
  "suggestedTags": ["tag1", "tag2"],
  "timeEstimate": "15 min" | "30 min" | "1 hod" | "2 hod" | "půl dne" | "celý den",
  "subtasks": ["podúkol1", "podúkol2", "podúkol3"]
}`;

    const systemPrompt = `Jsi asistent produktivity. Analyzuj úkol a navrhni optimalizovaná data přesně ve formátu JSON, který splňuje zadanou strukturu. Odpovídej výhradně čistým validním JSON objektem, bez jakéhokoli jiného textu nebo markdown značek.`;

    let aiRes;
    try {
      aiRes = await callAi({
        tier: "flash",
        system: systemPrompt,
        messages: [{ role: "user", text: prompt }],
        jsonMode: true,
        responseSchema: GEMINI_RESPONSE_SCHEMA,
        temperature: 0.4,
        maxOutputTokens: 8192,
        claudeMaxTokens: 1200,
        logPrefix: "gemini-task-optimize",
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
      console.error("gemini-task-optimize: JSON parse error:", { message: msg, outputLength: cleanedText.length });
      return jsonResponse(req, { error: `AI vrátila neplatný JSON formát. Detaily chyb: ${aiRes.errorDetails}` }, 502);
    }

    const validated = TaskOptimizationSchema.safeParse(parsed);
    if (!validated.success) {
      console.error("gemini-task-optimize: Zod validation error:", JSON.stringify(validated.error.flatten()));
      return jsonResponse(req, { error: `AI vrátila neočekávanou strukturu dat. Detaily chyb: ${aiRes.errorDetails}` }, 502);
    }

    return jsonResponse(req, {
      result: validated.data,
      meta: { model: aiRes.model, provider: aiRes.provider },
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("gemini-task-optimize: unhandled error:", e);
    return jsonResponse(req, { error: `Interní chyba serveru: ${msg}` }, 500);
  }
});
