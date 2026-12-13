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
        .select("title, description, status, priority, due_date, project_id, starred")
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
    const dateLabel = today.toLocaleString("cs-CZ", {
      timeZone: "Europe/Prague",
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });

    const taskList = (tasks ?? []).map((t: Record<string, string | boolean | null>) => {
      const proj = t.project_id ? projMap[t.project_id as string] : null;
      const dueDate = t.due_date as string | null;
      let dueMark = "";
      if (dueDate) {
        if (dueDate < todayStr) dueMark = " ⚠️ PROŠLÝ TERMÍN";
        else if (dueDate === todayStr) dueMark = " 📅 TERMÍN DNES";
        else dueMark = ` (termín ${dueDate})`;
      }
      const priority = t.priority ? PRIORITY_LABELS[t.priority as string] || "" : "";
      const status = STATUS_LABELS[t.status as string] || t.status;
      const star = t.starred ? " ⭐" : "";
      const projLabel = proj ? ` [${proj}]` : "";
      return `- ${t.title}${star}${projLabel} | ${status}${priority ? ` | ${priority}` : ""}${dueMark}`;
    }).join("\n");

    if (!taskList) {
      return jsonResponse(req, {
        plan: "## ✨ Žádné aktivní úkoly\n\nNemáš žádné aktivní úkoly. Uži si volný čas nebo přidej nové!",
        generatedAt: new Date().toISOString(),
      });
    }

    const systemPrompt = `Jsi špičkový executive mentor, elitní osobní kouč produktivity a přední expert na metodologii GTD (Getting Things Done), atomové návyky (Atomic Habits) a nekompromisní osobní efektivitu (Cal Newport's Deep Work).
Odpovídáš výhradně v češtině. Tvůj tón je vysoce profesionální, charismatický, energický, přímočarý, pragmatický, intelektuálně stimulující a hluboce motivující.
Nepoužíváš žádný prázdný balast, klišé, otřepané korporátní fráze ani zdvořilostní omáčky typu "Zde je tvůj plán".
Pomáháš uživateli přetavit nepřehledný chaos úkolů v naprosto čistou, krystalicky jasnou, realistickou a nekompromisně realizovatelnou denní strategii.
Působíš jako neúprosný, ale chápavý parťák (Accountability Partner), který dohlíží na to, aby se uživatel nepřetěžoval (respektování WIP limitů), ale zároveň dnes doručil ty nejdůležitější výsledky s největším pákovým efektem (high leverage).`;

    const userPrompt = `Dnes je ${dateLabel}. Aktuální systémový čas a datum: ${todayStr}.

Zde je kompletní seznam mých aktuálních aktivních úkolů z mého osobního workspace:
${taskList}

Zanalyzuj tento seznam a sestav mi vysoce efektivní, na míru šitý denní plán v češtině, který maximalizuje myšlenkový fokus a zredukuje kognitivní tření.

Strukturu odpovědi vygeneruj PŘESNĚ ve formátu Markdown s následujícími sekcemi (nevynechávej žádnou sekci, nepoužívej úvodní ani závěrečné pozdravy typu "Ahoj Michale, tady je...", začni přímo prvním nadpisem):

## 📊 Diagnostika kapacity a kognitivní zátěže (WIP Check)
- Posuď celkový počet aktivních úkolů a kognitivní zátěž. Pokud je aktivních úkolů více než 10, důrazně varuj před přemotivovaností, rizikem multitaskingu a syndromem vyhoření.
- Zhodnoť zastoupení prošlých termínů (⚠️), úkolů s vysokou prioritou (🔴) a rozpracovaných úkolů.
- Navrhni stručné, hluboké doporučení pro dnešní kapacitu (např. zda dnes "tlačit na pilu" nebo spíše stabilizovat a dokončovat rozpracované věci, tzv. "stop starting, start finishing").

## 🐸 Sněz tu žábu (Klíčový úkol dne)
- Vyber s absolutní nekompromisností **přesně JEDEN** nejdůležitější úkol z mého seznamu.
- **Pravidla výběru:** Upřednostni úkol označený hvězdičkou (⭐), následně s prošlým termínem (⚠️) nebo vysokou prioritou (🔴), který má největší dopad (leverage) na zbytek projektů.
- Uveď přesný název úkolu zvýrazněný tučně v uvozovkách (např. "**[Název úkolu]**").
- Napiš dvě věty: První věta jasně zdůvodní, proč je toto dnešní "žába" (přínos, eliminace úzkého hrdla), a druhá popíše, jaké obrovské mentální uvolnění a úlevu pocítím, až ji hned ráno v dopoledním bloku dokončím.

## 🔥 Kritické priority pro dnešní den
- Vyber **maximálně 2 další** kritické úkoly, které mají prošlý termín nebo termín dnes a musí se bezpodmínečně uzavřít. Pokud takové v seznamu nejsou, vyber úkoly, které nejvíce blokují další práci.
- Pro každý z těchto 2 úkolů napiš 1 vysoce akční a praktickou doporučující větu, jak k němu dnes přistoupit a co přesně vyřešit.

## 🎯 Navržené Focus Bloky (Časový harmonogram hluboké práce)
- Sestav realistický, biorytmy respektující časový harmonogram pro dnešní den (předpokládej standardní pracovní dobu od 9:00, celkem max 4 hodiny čisté Deep Work za den pro zachování mentální svěžesti).
- Harmonogram naformátuj přehledně jako odrážky s časovým rozmezím, délkou v minutách a konkrétním názvem úkolu v uvozovkách.
- **Struktura harmonogramu:**
  - **Dopolední Focus Blok (Deep Work, 90-120 min):** Vyhrazen striktně pro dnešní "žábu" (🐸). Žádné e-maily, žádné vyrušování, plná koncentrace.
  - **Administrativní okno (30-45 min):** Vyřízení drobných administrativních úkolů, štítků, rychlých reakcí a organizace.
  - **Odpolední Focus Blok (60-90 min):** Práce na kritických prioritách (🔥).
  - **Reflexe a úklid (15 min):** Uzavření rozdělaných věcí a příprava na zítřek.

## 💡 Co je dobré dnes posunout (Světlé body)
- Vyber **1 až 2 úkoly** s nižší prioritou (🟢, 🟡) nebo rozpracované věci, u kterých dnes stačí udělat i malý pokrok (např. posunout o 15-30 minut), aby se udrželo momentum a pokrok v projektech bez pocitu zahlcení.
- Ukaž mi, že i malé kroky vedou k velkým cílům.

## ✨ Záměr a motto pro dnešní den
- Vytvoř jedno unikátní, vysoce energické a hluboce personalizované motto pro dnešní den.
- Motto musí vzniknout syntézou témat mých dnešních úkolů (např. pokud mám hodně úkolů ohledně designu a psaní, motto bude o "tvořivé preciznosti", pokud o restech, tak o "čištění stolu"). Žádné generické citáty, ale originální, vysoce energické povzbuzení na míru.

Buď maximálně konkrétní — uváděj skutečné názvy úkolů z mého seznamu a provazuj je logicky dohromady. Nepiš žádné zbytečné úvodní ani závěrečné texty, začni rovnou prvním nadpisem.`;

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
