import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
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

const SYSTEM =
  "Jsi věcný a pragmatický osobní asistent produktivity. Odpovídáš česky, stručně, přirozeně a bez prázdné korporátní vaty. Zachováváš konkrétní názvy klientů, projektů a ID tiketů.";
const RATE_LIMIT_MAX = 30;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: buildCorsHeaders(req) });
  if (req.method !== "POST") return jsonResponse(req, { error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse(req, { error: "Unauthorized" }, 401);
    }
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const userClient = createClient(
      SUPABASE_URL,
      SUPABASE_ANON_KEY,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) {
      console.error("ai-task-assist auth error:", authErr);
      return jsonResponse(req, { error: "Unauthorized" }, 401);
    }

    const serviceClient = createServiceClient();
    const allowed = await checkDbRateLimit(serviceClient, user.id, "ai-task-assist", RATE_LIMIT_MAX);
    if (!allowed) {
      return jsonResponse(
        req,
        { error: `Rate limit exceeded — max ${RATE_LIMIT_MAX} AI calls per hour.` },
        429,
        { "Retry-After": "3600" },
      );
    }

    let body, action, task, note, availableTags;
    try {
      body = await readJsonLimited(req);
      action = body?.action;
      task = body?.task && typeof body.task === "object"
        ? {
            ...body.task,
            title: clampText(body.task.title, MAX_TITLE),
            description: clampText(body.task.description, MAX_TEXT),
            dueDate: clampText(body.task.dueDate, 32),
          }
        : {};
      note = body?.note && typeof body.note === "object"
        ? {
            ...body.note,
            title: clampText(body.note.title, MAX_TITLE),
            content: clampText(body.note.content, MAX_TEXT),
          }
        : {};
      availableTags = clampStringArray(body?.availableTags, 50, 40);
    } catch (parseErr) {
      console.error("ai-task-assist: JSON parse error:", parseErr);
      if (isPayloadTooLargeError(parseErr)) {
        return jsonResponse(req, { error: "Payload too large" }, 413);
      }
      return jsonResponse(req, { error: "Neplatný požadavek. Tělo musí být platný JSON." }, 400);
    }

    let aiPrompt = "";

    if (action === "subtasks") {
      aiPrompt = `Úkol: "${task.title}"${task.description ? `\nPopis: ${task.description}` : ""}

Navrhni 3–6 konkrétních, přirozeně formulovaných podúkolů (subtasks) v češtině, které reálně vedou k dokončení úkolu v logickém pořadí. Vyhni se obecným frázím typu "Sběr podkladů", pokud z kontextu plyne konkrétnější krok. Každý podúkol začni českým slovesem a omez na max 80 znaků.
Vrať POUZE JSON pole stringů, žádný jiný text ani markdown.`;

    } else if (action === "tags") {
      const existing = availableTags?.length
        ? `Existující tagy v aplikaci: ${availableTags.join(", ")}`
        : "Zatím žádné tagy v aplikaci.";
      aiPrompt = `Úkol: "${task.title}"${task.description ? `\nPopis: ${task.description}` : ""}
${existing}

Navrhni 1–3 nejrelevantnější štítky v češtině. Striktně preferuj stávající tagy ze seznamu. Nový tag navrhni jen tehdy, když žádný existující nesedí (malá písmena, jednoslovný, bez mezer).
Vrať POUZE JSON pole stringů.`;

    } else if (action === "description") {
      aiPrompt = `Název úkolu: "${task.title}"${task.description ? `\nDosavadní poznámky: ${task.description}` : ""}

Napiš stručný, přehledný a praktický popis úkolu v čistém českém Markdownu (bez zbytečných anglicismů):

## Cíl
Stručně čeho má být dosaženo.

## Co musí být hotovo
- První konkrétní výstup nebo podmínka
- Druhý konkrétní výstup

## První krok
- [ ] Nejbližší malý krok pro rozběhnutí práce

Vrať POUZE výsledný Markdown bez úvodních komentářů a bez obalujících code fence značek.`;

    } else if (action === "priority") {
      const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(new Date());
      aiPrompt = `Dnešní datum: ${todayStr}
Úkol: "${task.title}"${task.description ? `\nPopis: ${task.description}` : ""}${task.dueDate ? `\nTermín: ${task.dueDate}` : ""}

Posuď naléhavost a dopad tohoto úkolu ("low" | "medium" | "high") s ohledem na dnešní datum, termín a popis.
Vrať POUZE JSON objekt:
{"priority":"low"|"medium"|"high","reason":"max 1 věcná věta v češtině"}`;

    } else if (action === "note_summary") {
      aiPrompt = `Shrň tuto poznámku věcně a přehledně v češtině ve 2–3 větách (hlavní myšlenka, závěry a případný další krok). Vrať POUZE text shrnutí.

Název poznámky: ${note.title || "Bez názvu"}
Obsah:
${(note.content || "").slice(0, 4000)}`;

    } else if (action === "note_continue") {
      aiPrompt = `Naváž plynule na konec této poznámky v češtině a dopiš 1–2 věcné odstavce ve stejném tónu a formátování Markdownu.
Vrať POUZE nový navazující text (neopakuj dosavadní text a nepřidávej komentáře).

Název poznámky: ${note.title || "Bez názvu"}
Obsah:
${(note.content || "").slice(-2000)}`;

    } else if (action === "note_summary_bullet") {
      aiPrompt = `Převeď obsah této poznámky do stručných, přehledných odrážek v češtině (klíčová fakta, rozhodnutí a akční body). Zvýrazni tučně jen nejdůležitější pojmy. Vrať POUZE text s odrážkami bez komentářů.

Název poznámky: ${note.title || "Bez názvu"}
Obsah:
${(note.content || "").slice(0, 4000)}`;

    } else if (action === "note_fix_tone") {
      aiPrompt = `Oprav v textu pravopis, interpunkci a neobratné formulace do přirozené, čtivé češtiny, aniž bys změnil věcný význam, konkrétní jména, čísla nebo formátování Markdownu.
Vrať POUZE upravený text bez jakýchkoli vysvětlivek okolo.

Název poznámky: ${note.title || "Bez názvu"}
Obsah:
${(note.content || "").slice(0, 4000)}`;

    } else if (action === "note_extract_tasks") {
      aiPrompt = `Vytáhni z poznámky konkrétní úkoly, sliby nebo kroky k vyřízení. Každý formuluj česky jako stručný úkol začínající slovesem (max 80 znaků).
Vrať POUZE JSON pole stringů (pokud v textu žádné úkoly nejsou, vrať []).

Název poznámky: ${note.title || "Bez názvu"}
Obsah:
${(note.content || "").slice(0, 4000)}`;

    } else if (action === "draft_task") {
      const text = clampText(body?.text, 6000);
      const len = body?.length || "short";
      const todayDate = clampText(body?.todayDate, 32) || new Date().toISOString().slice(0, 10);
      const projNames = clampStringArray(body?.availableProjects, 50, 80);
      const tagNames = availableTags;
      const existingTasks = Array.isArray(body?.existingTasks)
        ? body.existingTasks.slice(0, 50).map((t: Record<string, unknown>) => ({
            id: clampText(t?.id, 80),
            title: clampText(t?.title, MAX_TITLE),
          }))
        : [];

      const projectList = projNames.length ? `Dostupné projekty v aplikaci: ${projNames.join(", ")}` : "Žádné projekty.";
      const tagList = tagNames.length ? `Dostupné tagy v aplikaci: ${tagNames.join(", ")}` : "Žádné tagy.";
      const existingList = existingTasks.length ? `Existující otevřené úkoly (UUID a Název): ${JSON.stringify(existingTasks)}` : "Žádné existující otevřené úkoly.";

      aiPrompt = `Zanalyzuj následující zadání nebo vložený e-mail od uživatele a vytvoř z něj jeden úkol nebo více samostatných úkolů, pokud text obsahuje více nezávislých aktivit.

Vstupní text:
"""
${text}
"""

Dnešní datum: ${todayDate}
${projectList}
${tagList}
${existingList}

Pravidla:
1. **Rozdělení (suggestedMode)**: Více nezávislých aktivit -> "multiple", jedna hlavní věc -> "single".
2. **Duplicity**: Pokud navržený úkol zjevně navazuje na už existující otevřený úkol, vyplň "duplicateOfTaskId" a "duplicateOfTaskTitle".
3. **Konkrétnost**: Zachovej reálné názvy klientů, systémů a kódy tiketů (např. OC-1313). Používej přirozenou češtinu.
4. **Projekty a tagy**: Vyber přesný název projektu a tagů ze seznamů výše (jinak prázdný řetězec).
5. **Lidé & čekání**: Pokud ze zadání nebo e-mailu plyne, že se čeká na reakci konkrétní osoby, nastav "status": "waiting" a vyplň "waitingFor" (jinak "todo" a prázdný řetězec). Jména zapojených osob uveď do "collaborators".
6. **Podúkoly**: Pokud jsou v textu/e-mailu konkrétní dílčí kroky, vytáhni 2–5 stručných podúkolů do "subtasks", jinak [].
7. **Popis ("${len}")**: "short" = 1–2 věcné věty shrnutí, "long" = přehledný Markdown s body.
8. **Termín**: Převeď zmíněný termín na YYYY-MM-DD, jinak prázdný řetězec.

Vrať POUZE validní JSON objekt:
{
  "suggestedMode": "single" | "multiple",
  "explanation": "Stručné české odůvodnění (1 věta)",
  "tasks": [
    {
      "title": "Konkrétní název úkolu v češtině",
      "description": "Popis úkolu v Markdownu",
      "suggestedProject": "Přesný název projektu nebo prázdný řetězec",
      "suggestedTags": ["tag1"],
      "priority": "high" | "medium" | "low",
      "dueDate": "YYYY-MM-DD nebo prázdný řetězec",
      "status": "todo" | "doing" | "waiting",
      "waitingFor": "Kdo / na co se čeká, nebo prázdný řetězec",
      "collaborators": ["Jméno 1"],
      "subtasks": ["Krok 1", "Krok 2"],
      "duplicateOfTaskId": "UUID nebo prázdný řetězec",
      "duplicateOfTaskTitle": "Název nebo prázdný řetězec"
    }
  ]
}`;

    } else if (action === "cleanup_review") {
      const staleTasks = Array.isArray(body?.tasks)
        ? body.tasks.slice(0, 15).map((t: Record<string, unknown>) => ({
            id: clampText(t?.id, 80),
            title: clampText(t?.title, MAX_TITLE),
            daysAgo: Number(t?.daysAgo) || 14,
            dueDate: clampText(t?.dueDate, 32) || null,
            priority: clampText(t?.priority, 20) || null,
          }))
        : [];
      if (!staleTasks.length) {
        return jsonResponse(req, { result: "[]", meta: { model: "local" } });
      }

      aiPrompt = `Pomoz uživateli udělat pragmatickou týdenní čistku starých úkolů (bez aktivity >= 14 dní).
Seznam úkolů:
${JSON.stringify(staleTasks)}

Pro každý úkol vyber přesně jeden nejrozumnější verdikt:
- "done" (pravděpodobně už hotové nebo neaktuální formalita)
- "snooze" (odložit na později, má smysl ale ne teď)
- "split" (úkol je příliš vágní/velký, proto na něm uživatel stojí — napiš jaký je 1. malý krok)
- "delete" (zastaralý balast bez hodnoty, lépe smazat)

Vrať POUZE JSON pole objektů ve tvaru (max 90 znaků na reason, česky, věcně):
[{"id":"...","verdict":"done"|"snooze"|"split"|"delete","reason":"krátký pragmatický důvod"}]`;

    } else if (action === "triage_inbox") {
      const rawTasks = Array.isArray(body?.tasks)
        ? body.tasks.slice(0, 15).map((t: Record<string, unknown>) => ({
            id: clampText(t?.id, 80),
            title: clampText(t?.title, MAX_TITLE),
            description: clampText(t?.description, 400),
            dueDate: clampText(t?.dueDate, 32),
            priority: clampText(t?.priority, 20),
            hasProject: Boolean(t?.hasProject),
          }))
        : [];
      if (!rawTasks.length) {
        return jsonResponse(req, { error: "No tasks to triage" }, 400);
      }

      const projNames = clampStringArray(body?.availableProjects, 50, 80);
      const tagNames = availableTags;
      const todayDate = clampText(body?.todayDate, 32) || new Date().toISOString().slice(0, 10);

      aiPrompt = `Roztřiď následující nezařazené úkoly pro osobní produktivitu.
Dnešní datum: ${todayDate}
Dostupné projekty: ${projNames.length ? projNames.join(", ") : "žádné"}
Dostupné tagy: ${tagNames.length ? tagNames.join(", ") : "žádné"}

Seznam úkolů k roztřídění:
${JSON.stringify(rawTasks)}

Pro každý úkol navrhni nejvhodnější existující projekt (pokud některý jasně sedí, jinak ""), prioritu ("low"|"medium"|"high"), doporučený termín YYYY-MM-DD (pouze pokud z kontextu dává smysl nebo chybí, jinak ""), relevantní existující tagy a max 1 stručnou větu důvodu v češtině.
Nepřepisuj zbytečně již vyplněná pole, pokud dávají smysl. Vrať POUZE JSON pole objektů ve tvaru:
[{"id":"uuid","suggestedProject":"přesný název z dostupných projektů nebo prázdný řetězec","priority":"low"|"medium"|"high","dueDate":"YYYY-MM-DD nebo prázdný řetězec","suggestedTags":["přesné názvy z dostupných tagů"],"reason":"max 1 stručná věta v češtině"}]`;

    } else if (action === "parse_email") {
      const emailText = clampText(body?.emailText, 6000).trim();
      if (!emailText) {
        return jsonResponse(req, { error: "Email text is required" }, 400);
      }
      const todayDate = clampText(body?.todayDate, 32) || new Date().toISOString().slice(0, 10);

      aiPrompt = `Zanalyzuj přiložený e-mail / komunikaci k úkolu a vytáhni z něj vše podstatné pro aktuální stav a další postup.
Dnešní datum: ${todayDate}
Úkol: "${task.title || "Bez názvu"}"${task.description ? `\nPopis úkolu: ${task.description}` : ""}${task.dueDate ? `\nAktuální termín: ${task.dueDate}` : ""}

Text e-mailu / komunikace:
"""
${emailText}
"""

Vrať POUZE JSON objekt přesně v tomto tvaru (v češtině):
{
  "summary": "Stručný aktuální stav situace z e-mailu (1-3 věty česky)",
  "recommendedStatus": "todo" | "doing" | "waiting" | "done",
  "waitingFor": "Kdo / na jakou reakci se čeká (např. Jan Novák — odpověď mailem), nebo prázdný řetězec",
  "people": ["Jméno 1", "Jméno 2"],
  "subtasks": ["Konkrétní další krok 1", "Konkrétní další krok 2"],
  "dueDate": "YYYY-MM-DD nebo prázdný řetězec",
  "recommendation": "Pragmatické 1-větné doporučení pro další postup česky"
}`;

    } else if (action === "followup_message") {
      const waitingFor = clampText(body?.waitingFor, 200);
      const collaborators = clampStringArray(body?.collaborators, 10, 60);
      const recentPhases = clampStringArray(body?.recentPhases, 5, 300);
      const daysWaiting = Number(body?.daysWaiting) || 0;
      const toneLabel = body?.tone === "formal"
        ? "vykání (zdvořilé, pracovní)"
        : "tykání (přátelské, neformální pracovní)";

      aiPrompt = `Napiš krátkou, přirozenou a věcnou zprávu / e-mail v češtině, kterou se připomenu ohledně úkolu, na který čekám.
Úkol: "${task.title || "Bez názvu"}"
${task.description ? `Kontext úkolu: ${task.description.slice(0, 600)}` : ""}
${waitingFor ? `Čekám na: ${waitingFor}` : ""}
${collaborators.length ? `Zapojení lidé: ${collaborators.join(", ")}` : ""}
${task.dueDate ? `Termín úkolu: ${task.dueDate}` : ""}
${daysWaiting > 0 ? `Počet dní bez posunu: ${daysWaiting}` : ""}
${recentPhases.length ? `Poslední záznamy průběhu:\n- ${recentPhases.join("\n- ")}` : ""}

Tón komunikace: ${toneLabel}
Pravidla:
- Piš lidsky a stručně (2–4 věty), bez klišé typu "Doufám, že se máte dobře" nebo "Navazuji na náš předchozí e-mail".
- Využij konkrétní jméno nebo téma z kontextu, pokud je známé.
- Jasně se zeptej na stav nebo další termín reakce.

Vrať POUZE JSON objekt:
{"subject": "Stručný věcný předmět e-mailu", "body": "Samotný text zprávy připravený k odeslání"}`;

    } else {
      return jsonResponse(req, { error: "Unknown action" }, 400);
    }

    const isJsonAction = [
      "subtasks",
      "tags",
      "priority",
      "note_extract_tasks",
      "draft_task",
      "cleanup_review",
      "triage_inbox",
      "parse_email",
      "followup_message",
    ].includes(action);

    try {
      const aiRes = await callAi({
        tier: "flash",
        system: SYSTEM,
        messages: [{ role: "user", text: aiPrompt }],
        jsonMode: isJsonAction,
        temperature: 0.4,
        maxOutputTokens: 8192,
        claudeMaxTokens: 1500,
        logPrefix: `ai-task-assist(${action})`,
      });

      return jsonResponse(req, {
        result: aiRes.text,
        meta: { model: aiRes.model, provider: aiRes.provider },
      });
    } catch (aiErr) {
      const msg = aiErr instanceof Error ? aiErr.message : String(aiErr);
      return jsonResponse(req, { error: msg }, 502);
    }
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("ai-task-assist: unhandled error:", e);
    return jsonResponse(req, { error: `Interní chyba serveru: ${msg}` }, 500);
  }
});
