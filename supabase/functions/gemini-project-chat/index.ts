import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  MAX_TEXT,
  MAX_TITLE,
  clampText,
  isPayloadTooLargeError,
  readJsonLimited,
} from "../_shared/validate.ts";
import {
  type AiMessage,
  buildCorsHeaders,
  callAi,
  checkDbRateLimit,
  createServiceClient,
  jsonResponse,
} from "../_shared/ai.ts";

const RATE_LIMIT_MAX = 30;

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
    const allowed = await checkDbRateLimit(serviceClient, user.id, "gemini-project-chat", RATE_LIMIT_MAX);
    if (!allowed) {
      return jsonResponse(
        req,
        { error: `Rate limit exceeded — max ${RATE_LIMIT_MAX} zpráv za hodinu.` },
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

    const currentMessage = clampText(body?.currentMessage, MAX_TEXT);
    const messages: Array<{ role: string; content: string }> = Array.isArray(body?.messages)
      ? body.messages.slice(-20).map((m: Record<string, unknown>) => ({
          role: m?.role === "assistant" ? "assistant" : "user",
          content: clampText(m?.content, 1000),
        }))
      : [];
    const projectContext = body?.projectContext && typeof body.projectContext === "object" ? body.projectContext : {};

    if (!currentMessage.trim()) {
      return jsonResponse(req, { error: "currentMessage je povinný." }, 400);
    }

    const projectRaw = projectContext.project && typeof projectContext.project === "object" ? projectContext.project : {};
    const project = {
      name: clampText(projectRaw.name, MAX_TITLE),
      status: clampText(projectRaw.status, 40),
      description: clampText(projectRaw.description, MAX_TEXT),
    };
    const tasks: Array<{
      title: string;
      status: string;
      description?: string;
      priority?: string;
      dueDate?: string;
      waitingFor?: string;
      collaborators?: string[];
      subtasks?: Array<{ text: string; done: boolean }>;
    }> = Array.isArray(projectContext.tasks)
      ? projectContext.tasks.slice(0, 100).map((task: Record<string, unknown>) => ({
          title: clampText(task?.title, MAX_TITLE),
          status: clampText(task?.status, 40),
          description: clampText(task?.description, 200),
          priority: clampText(task?.priority, 40),
          dueDate: clampText(task?.dueDate, 32),
          waitingFor: clampText(task?.waitingFor, 120),
          collaborators: Array.isArray(task?.collaborators)
            ? task.collaborators.slice(0, 10).map((c) => clampText(c, 60)).filter(Boolean)
            : [],
          subtasks: Array.isArray(task?.subtasks)
            ? task.subtasks.slice(0, 20).map((subtask: Record<string, unknown>) => ({
                text: clampText(subtask?.text, 120),
                done: Boolean(subtask?.done),
              }))
            : [],
        }))
      : [];
    const notes: Array<{ title: string; content?: string }> = Array.isArray(projectContext.notes)
      ? projectContext.notes.slice(0, 50).map((note: Record<string, unknown>) => ({
          title: clampText(note?.title, MAX_TITLE),
          content: clampText(note?.content, 500),
        }))
      : [];

    const taskLines = tasks.map((task) => {
      const subDone = task.subtasks ? task.subtasks.filter((s) => s.done).length : 0;
      const subTotal = task.subtasks ? task.subtasks.length : 0;
      const subPart = subTotal > 0 ? ` [podúkoly: ${subDone}/${subTotal}]` : "";
      const priPart = task.priority ? ` (priorita: ${task.priority})` : "";
      const duePart = task.dueDate ? ` (termín: ${task.dueDate})` : "";
      const waitPart = task.waitingFor ? ` (čeká na: ${task.waitingFor})` : "";
      const collabPart = task.collaborators?.length ? ` (lidé: ${task.collaborators.join(", ")})` : "";
      const descPart = task.description ? ` — ${task.description.replace(/\s+/g, " ")}` : "";
      return `- [${task.status}] ${task.title}${priPart}${duePart}${waitPart}${collabPart}${subPart}${descPart}`;
    }).join("\n");

    const notesLines = notes.length > 0
      ? "Poznámky projektu:\n" + notes.map((n) => `- ${n.title}${n.content ? ": " + n.content.slice(0, 200) : ""}`).join("\n")
      : "";

    const contextText = [
      `Projekt: ${project.name ?? "Neznámý"} (${project.status ?? "?"})`,
      project.description ? `Popis: ${project.description}` : "",
      "",
      `Úkoly projektu (${tasks.length} celkem):`,
      taskLines || "(žádné úkoly)",
      "",
      notesLines,
    ].filter((line) => line !== "").join("\n").trim();

    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(new Date());
    const systemContext = `Jsi věcný a praktický projektový asistent v aplikaci Zentero. Pomáháš uživateli udržet přehled nad projektem, upozorníš na úzká hrdla a navrhneš konkrétní další kroky.
Komunikuješ v přirozené, kultivované češtině bez korporátních frází a zbytečné omáčky. Pracuješ přímo s reálnými úkoly, termíny, lidmi a poznámkami projektu.

Aktuální datum: ${today}

---
[KONTEXT PROJEKTU]
${contextText}
---

Zásady pro odpovědi:
1. **Hlídání rizik a čekání**: Sleduj úkoly po termínu vzhledem k ${today} a úkoly ve stavu "waiting" / s vyplněným "čeká na" (navrhni, koho a kdy urgovat).
2. **Rozpracovanost (WIP)**: Pokud je souběžně rozpracovaných ("doing") více než 3 úkoly, doporuč nejprve některé dotáhnout před zahájením dalších.
3. **Konkrétní návrhy**: Odkazuj přímo na názvy úkolů v projektu, upozorni na nejasné/prázdné důležité úkoly nebo chybějící kroky.
4. **Přehledný Markdown**: Používej odrážky a tučný text pro přehlednost. Když se uživatel obecně zeptá na stav ("Jak jsme na tom?", "Co dál?"), odpověz stručně ve 3 blocích:
   ### 📊 Aktuální stav
   ### ⚠️ Rizika a na koho se čeká
   ### 🏃 Další konkrétní kroky`;

    // Build history with strictly alternating user/model roles
    const rawHistory: AiMessage[] = messages.slice(-20).map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      text: m.content,
    }));
    const alternating: AiMessage[] = [];
    for (const msg of rawHistory) {
      if (alternating.length > 0 && alternating[alternating.length - 1].role === msg.role) {
        alternating[alternating.length - 1] = msg;
      } else {
        alternating.push(msg);
      }
    }
    if (alternating.length > 0 && alternating[alternating.length - 1].role === "user") {
      alternating.pop();
    }

    const aiMessages: AiMessage[] = [
      ...alternating,
      { role: "user", text: currentMessage },
    ];

    try {
      const aiRes = await callAi({
        tier: "flash",
        system: systemContext,
        messages: aiMessages,
        temperature: 0.7,
        maxOutputTokens: 8192,
        claudeMaxTokens: 2048,
        logPrefix: "gemini-project-chat",
      });

      return jsonResponse(req, {
        reply: aiRes.text,
        meta: { model: aiRes.model, provider: aiRes.provider },
      });
    } catch (aiErr) {
      const msg = aiErr instanceof Error ? aiErr.message : String(aiErr);
      return jsonResponse(req, { error: msg }, 502);
    }
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("gemini-project-chat: unhandled error:", e);
    return jsonResponse(req, { error: `Interní chyba serveru: ${msg}` }, 500);
  }
});
