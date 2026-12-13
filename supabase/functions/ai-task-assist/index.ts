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

const SYSTEM = "Jsi asistent produktivity. Odpovídáš vždy v češtině, stručně a prakticky.";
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

Navrhni 3–6 konkrétních, akčních podúkolů (subtasks) v češtině. Podúkoly musí pokrývat kompletní dokončení úkolu a být chronologicky seřazeny (od přípravy podkladů po finální odevzdání/kontrolu). Každý podúkol začni silným slovesem a omez na max 80 znaků.
Vrať POUZE JSON pole stringů, žádný jiný text ani markdown.
Příklad: ["Sběr potřebných podkladů", "Realizace první verze návrhu", "Interní revize a úprava chyb", "Odeslání hotového díla ke schválení"]`;

    } else if (action === "tags") {
      const existing = availableTags?.length
        ? `Existující tagy v aplikaci: ${availableTags.join(", ")}`
        : "Zatím žádné tagy v aplikaci.";
      aiPrompt = `Úkol: "${task.title}"${task.description ? `\nPopis: ${task.description}` : ""}
${existing}

Navrhni 1–3 nejrelevantnější štítky (tags) v češtině pro tento úkol. Striktně preferuj stávající tagy, pokud tematicky odpovídají. Nové tagy navrhuj pouze v případě, že žádný z existujících neodpovídá (používej malá písmena, jednoslovné, bez mezer).
Vrať POUZE JSON pole stringů.
Příklad: ["design", "marketing", "vyvoj"]`;

    } else if (action === "description") {
      aiPrompt = `Název úkolu: "${task.title}"

Napiš pro tento úkol profesionální, strukturovaný a přehledný popis ve formátu Markdown v češtině. Popis strukturuj takto:

## 🎯 Cíl (Objective)
(Stručné a jasné vyjádření, čeho má být tímto úkolem dosaženo a jaký je očekávaný výsledek.)

## 🔑 Klíčové parametry (Key Results)
- **Kritérium 1**: Co přesně musí být splněno, aby byl úkol považován za úspěšný.
- **Kritérium 2**: Konkrétní kvalita nebo vlastnost výstupu.

## 👣 První akční krok (Next Step)
- [ ] Co je potřeba udělat jako úplně první krok k nastartování práce.

Vrať POUZE vygenerovaný formátovaný text popisu, bez jakýchkoli dalších úvodních či závěrečných keců a bez zpětných uvozovek.`;

    } else if (action === "priority") {
      aiPrompt = `Úkol: "${task.title}"${task.description ? `\nPopis: ${task.description}` : ""}${task.dueDate ? `\nTermín: ${task.dueDate}` : ""}

Zhodnoť závažnost a naléhavost tohoto úkolu z hlediska prioritizace (low = nízká, medium = střední, high = vysoká). Projdi termín dokončení, název i popis a proveď hlubší úvahu nad důležitostí.
Vrať POUZE JSON objekt s klíči "priority" a "reason" v češtině (reason musí být max 1 výstižná věta):
{"priority":"low"|"medium"|"high","reason":"zdůvodnění priority na základě termínu nebo složitosti úkolu"}`;

    } else if (action === "note_summary") {
      aiPrompt = `Zanalyzuj a shrň tuto poznámku. Napiš vysoce profesionální, reprezentativní a výstižné shrnutí v češtině (2–3 věty).
Shrnutí napiš jako souvislý text, který popíše hlavní myšlenku, kontext a klíčové závěry poznámky. Vrať POUZE text shrnutí.

Název poznámky: ${note.title || "Bez názvu"}
Obsah:
${(note.content || "").slice(0, 4000)}`;

    } else if (action === "note_continue") {
      aiPrompt = `Pokračuj přirozeně a s vysokou odborností v psaní této poznámky v češtině. Navázej na poslední myšlenku a přidej 1–2 logicky propracované odstavce ve stejném stylu, formátování a tónu.
Vrať POUZE nový navazující text ve formátu Markdown (neopakuj stávající text poznámky a nepiš žádné komentáře).

Název poznámky: ${note.title || "Bez názvu"}
Obsah:
${(note.content || "").slice(-2000)}`;

    } else if (action === "note_summary_bullet") {
      aiPrompt = `Převeď obsah této poznámky do přehledných, stručných a strukturovaných odrážek (bullet-points) v češtině. Odrážky musí vystihovat nejdůležitější fakta, rozhodnutí nebo úkoly z poznámky. Použij standardní odrážky (pomlčky nebo tečky) a tučné písmo pro zvýraznění klíčových pojmů. Vrať POUZE naformátovaný text s odrážkami, bez jakýchkoli komentářů.

Název poznámky: ${note.title || "Bez názvu"}
Obsah:
${(note.content || "").slice(0, 4000)}`;

    } else if (action === "note_fix_tone") {
      aiPrompt = `Oprav v této poznámce veškeré gramatické, pravopisné, typografické a stylistické chyby. Přepiš text do vysoce kultivované, čtivé, spisovné a profesionální češtiny (uprav slovní zásobu a strukturu vět k lepšímu), aniž bys změnil původní věcný význam a myšlenky. Ponech strukturu Markdown (nadpisy, odrážky), pokud je v poznámce přítomna.
Vrať POUZE kompletní upravený a opravený text poznámky, bez jakýchkoli vysvětlivek, uvozovek, poznámek pod čarou nebo komentářů okolo.

Název poznámky: ${note.title || "Bez názvu"}
Obsah:
${(note.content || "").slice(0, 4000)}`;

    } else if (action === "note_extract_tasks") {
      aiPrompt = `Zanalyzuj obsah této poznámky a vytáhni z ní všechny konkrétní akční kroky, úkoly nebo sliby k vyřízení. Každý úkol formuluj v češtině jako akční větu začínající slovesem (max 80 znaků).
Vrať POUZE JSON pole stringů, žádný jiný text. Pokud v poznámce nejsou žádné akční úkoly, vrať prázdné pole [].
Příklad: ["Zavolat klientovi ohledně zpětné vazby k návrhu", "Připravit finální prezentaci do páteční porady"]

Název poznámky: ${note.title || "Bez názvu"}
Obsah:
${(note.content || "").slice(0, 4000)}`;

    } else if (action === "draft_task") {
      const text = clampText(body?.text, MAX_TEXT);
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
      const existingList = existingTasks.length ? `Seznam stávajících otevřených úkolů (UUID a Název): ${JSON.stringify(existingTasks)}` : "Žádné existující otevřené úkoly.";

      aiPrompt = `Zanalyzuj následující text od uživatele a navrhni buď jeden úkol, nebo ho rozděl do více samostatných úkolů, pokud obsahuje více nezávislých nebo komplexnějších činností (nikoliv jen dílčí podúkoly, ale jasně samostatné úkoly).

Text od uživatele: "${text}"

Dnešní datum: ${todayDate}
${projectList}
${tagList}
${existingList}

Pravidla pro analýzu a detekci:
1. **Rozdělení úkolů (Splitting)**: Pokud uživatel v zadání popisuje více samostatných aktivit (např. "Připravit prezentaci na poradu a pak zavolat Petrovi ohledně rozpočtu a taky nakoupit kávu"), doporuč rozdělit to do více samostatných úkolů (nastav "suggestedMode" na "multiple"). Pokud se jedná o jednu činnost (i když má dílčí kroky), navrhni jeden úkol (nastav "suggestedMode" na "single").
2. **Kontrola duplicity (Deduplication)**: Porovnej navrhované úkoly se stávajícími otevřenými úkoly. Pokud je některý navrhovaný úkol velmi podobný nebo duplicitní k existujícímu úkolu (např. řeší stejné téma nebo zadání), vyplň pole "duplicateOfTaskId" a "duplicateOfTaskTitle" příslušnými údaji existujícího úkolu. Do "explanation" vysvětli, že úkol je pravděpodobně duplicitní a doporučuješ ho sloučit.
3. **Projekty**: Pokud navrhovaný úkol tematicky odpovídá některému z dostupných projektů, vyber jeho přesný název ze seznamu. Jinak prázdný řetězec "".
4. **Tagy**: Navrhni nejrelevantnější tagy z dostupných tagů.
5. **Priorita**: Vyhodnoť prioritu ("high" | "medium" | "low") podle závažnosti nebo termínu.
6. **Termín (dueDate)**: Pokud je v textu zmíněn termín splnění, převeď ho na datum ve formátu YYYY-MM-DD. Jinak "".
7. **Popis (description)**: Popis úkolu v češtině. Pokud je délka (length) "${len}" rovna "short", vygeneruj stručný popis (1-2 věty). Pokud je rovna "long", vygeneruj detailnější, strukturovaný popis s odrážkami (Markdown).

Vrať POUZE JSON objekt s následující struktrou (nic jiného, žádné markdown značky):
{
  "suggestedMode": "single" | "multiple",
  "explanation": "Krátké české odůvodnění návrhu (např. proč navrhuješ rozdělení na X úkolů, nebo proč doporučuješ sloučení)",
  "tasks": [
    {
      "title": "Název úkolu (v češtině, akční, začínající slovesem)",
      "description": "Popis úkolu ve formátu Markdown v češtině",
      "suggestedProject": "Přesný název projektu ze seznamu dostupných projektů, nebo \"\"",
      "suggestedTags": ["tag1", "tag2"],
      "priority": "high"|"medium"|"low",
      "dueDate": "YYYY-MM-DD nebo \"\"",
      "duplicateOfTaskId": "ID duplicitního existujícího úkolu, nebo \"\"",
      "duplicateOfTaskTitle": "Název duplicitního existujícího úkolu, nebo \"\""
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
