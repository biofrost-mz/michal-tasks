import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  clampText,
  isPayloadTooLargeError,
  readJsonLimited,
} from "../_shared/validate.ts";
import {
  buildCorsHeaders,
  callAi,
  checkDbRateLimit,
  jsonResponse,
} from "../_shared/ai.ts";

// Rate limit: max 10 daily-plan generations per user per hour (heavy model call).
const RATE_LIMIT_MAX = 10;

const STATUS_LABELS: Record<string, string> = {
  todo: "To do",
  doing: "Rozpracováno",
  waiting: "Čekám",
  done: "Hotovo",
};

const PRIORITY_LABELS: Record<string, string> = {
  high: "🔴 Vysoká",
  medium: "🟡 Střední",
  low: "🟢 Nízká",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: buildCorsHeaders(req) });
  }
  if (req.method !== "POST") {
    return jsonResponse(req, { error: "Method not allowed" }, 405);
  }

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL") || "";
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") || "";
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

    const authHeader = req.headers.get("authorization");
    if (!authHeader) {
      return jsonResponse(req, { error: "Unauthorized" }, 401);
    }

    const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) {
      console.error("ai-daily-plan auth error:", authErr);
      return jsonResponse(req, { error: `Invalid token: ${authErr?.message || "User not found"}` }, 401);
    }

    let workspaceId: string;
    try {
      const body = await readJsonLimited(req);
      workspaceId = clampText(body?.workspaceId, 80);
      if (!workspaceId) throw new Error("Missing workspaceId");
    } catch (parseErr) {
      if (isPayloadTooLargeError(parseErr)) {
        return jsonResponse(req, { error: "Payload too large" }, 413);
      }
      return jsonResponse(req, { error: "workspaceId required" }, 400);
    }

    const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { count } = await db
      .from("workspace_members")
      .select("*", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("user_id", user.id);
    if (!count) {
      return jsonResponse(req, { error: "Not a workspace member" }, 403);
    }

    const allowed = await checkDbRateLimit(db, user.id, "ai-daily-plan", RATE_LIMIT_MAX);
    if (!allowed) {
      return jsonResponse(
        req,
        { error: `Rate limit exceeded — max ${RATE_LIMIT_MAX} daily plans per hour.` },
        429,
        { "Retry-After": "3600" },
      );
    }

    const [{ data: tasks }, { data: projects }] = await Promise.all([
      db.from("tasks")
        .select("title, description, status, priority, due_date, project_id, starred, waiting_for, collaborators, updated_at")
        .eq("workspace_id", workspaceId)
        .neq("status", "done")
        .neq("status", "deleted")
        .order("due_date", { ascending: true, nullsFirst: false }),
      db.from("projects")
        .select("id, name, status")
        .eq("workspace_id", workspaceId)
        .eq("status", "active"),
    ]);

    const projMap: Record<string, string> = {};
    (projects ?? []).forEach((p: { id: string; name: string }) => { projMap[p.id] = p.name; });

    const today = new Date();
    const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(today);
    const currentTime = today.toLocaleTimeString("cs-CZ", {
      timeZone: "Europe/Prague",
      hour: "2-digit",
      minute: "2-digit",
    });
    const dateLabel = today.toLocaleString("cs-CZ", {
      timeZone: "Europe/Prague",
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });

    const taskList = (tasks ?? []).map((t: Record<string, unknown>) => {
      const proj = t.project_id ? projMap[t.project_id as string] : null;
      const dueDate = t.due_date as string | null;
      let dueMark = "";
      if (dueDate) {
        if (dueDate < todayStr) dueMark = " ⚠️ PROŠLÝ TERMÍN";
        else if (dueDate === todayStr) dueMark = " 📅 TERMÍN DNES";
        else dueMark = ` (termín ${dueDate})`;
      }
      const priority = t.priority ? PRIORITY_LABELS[t.priority as string] || "" : "";
      const status = STATUS_LABELS[t.status as string] || String(t.status || "todo");
      const star = t.starred ? " ⭐" : "";
      const projLabel = proj ? ` [${proj}]` : "";
      const waitingParts: string[] = [];
      if (t.waiting_for) {
        waitingParts.push(`⏳ čeká na: ${t.waiting_for}`);
      }
      if ((t.status === "waiting" || t.waiting_for) && t.updated_at) {
        const days = Math.floor((Date.now() - new Date(String(t.updated_at)).getTime()) / 86400000);
        if (days >= 2) waitingParts.push(`${days} d bez posunu`);
      }
      const collabs = Array.isArray(t.collaborators) && t.collaborators.length > 0
        ? ` | 👥 ${t.collaborators.join(", ")}`
        : "";
      const waitingSuffix = waitingParts.length ? ` | ${waitingParts.join(", ")}` : "";
      return `- ${t.title}${star}${projLabel} | ${status}${priority ? ` | ${priority}` : ""}${dueMark}${waitingSuffix}${collabs}`;
    }).join("\n");

    if (!taskList) {
      return jsonResponse(req, {
        plan: "## ✨ Žádné aktivní úkoly\n\nNemáš žádné aktivní úkoly. Užij si volný čas nebo přidej nové!",
        generatedAt: new Date().toISOString(),
      });
    }

    const systemPrompt = `Jsi věcný a pragmatický osobní plánovač dne. Odpovídáš výhradně v češtině.
Nepoužíváš prázdné koučovací fráze, klišé ani úvodní omáčky.
Respektuješ aktuální čas v Praze (${currentTime}) — pokud je odpoledne nebo večer, neplánuješ dopolední bloky, ale realistický postup pro zbytek dne nebo krátkou přípravu na zítřek.`;

    const userPrompt = `Dnes je ${dateLabel} (${todayStr}), aktuální čas: ${currentTime}.

Aktivní úkoly z mého workspace:
${taskList}

Sestav stručný, praktický a reálně splnitelný plán v Markdownu přesně v těchto sekcích (začni rovnou prvním nadpisem, bez úvodního pozdravu):

## 📊 Stav dne
- Věcně shrň zátěž (počet aktivních, rozpracovaných, po termínu) a zda je lepší dnes spíše dokončovat rozdělané věci nebo brát nové.

## 🐸 Hlavní priorita dne
- Vyber **1** nejdůležitější úkol (upřednostni ⭐, prošlý termín ⚠️ nebo vysokou prioritu 🔴). Uveď jeho přesný název tučně a ve 1–2 větách proč + jaký je konkrétní první krok.

## 🔥 Další důležité úkoly
- Vyber **max 2–3** další konkrétní úkoly (termín dnes, po termínu nebo blokující věci) a ke každému napiš 1 praktický krok.

## ⏳ Čeká na ostatní (follow-upy)
- Pokud jsou v seznamu úkoly ve stavu Čekám / s ⏳ čeká na, vypiš konkrétně komu a s čím se dnes nebo zítra připomenout (zvlášť pokud čekají víc dní). Pokud žádné nejsou, napiš stručně, že nic nečeká na cizí reakci.

## 🎯 Doporučený postup pro zbytek dne
- Navrhni 2–4 konkrétní časové/akční bloky s ohledem na aktuální čas (${currentTime}) a skutečné názvy úkolů.

Buď konkrétní, používej přesné názvy úkolů ze seznamu.`;

    try {
      const aiRes = await callAi({
        tier: "pro",
        system: systemPrompt,
        messages: [{ role: "user", text: userPrompt }],
        temperature: 0.7,
        maxOutputTokens: 8192,
        claudeMaxTokens: 2048,
        logPrefix: "ai-daily-plan",
      });

      return jsonResponse(req, {
        plan: aiRes.text,
        generatedAt: new Date().toISOString(),
        meta: { model: aiRes.model, provider: aiRes.provider },
      });
    } catch (aiErr) {
      const msg = aiErr instanceof Error ? aiErr.message : String(aiErr);
      return jsonResponse(req, { error: msg }, 502);
    }
  } catch (globalErr: unknown) {
    const msg = globalErr instanceof Error ? globalErr.message : String(globalErr);
    console.error("ai-daily-plan: unhandled error:", globalErr);
    return jsonResponse(req, { error: `Interní chyba serveru: ${msg}` }, 500);
  }
});
