import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { deliver } from "../_shared/delivery.ts";
import { isValidCronRequest, buildCorsHeaders, jsonResponse } from "../_shared/ai.ts";
import { reminderSince, reminderUntil } from "../_shared/schedule.ts";
import { reminderHtml } from "./template.ts";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

const APP_URL = Deno.env.get("APP_URL") ?? "https://tasks.zichmichal.cz";
const EMAIL_LOGO_URL = Deno.env.get("EMAIL_LOGO_URL") ?? `${APP_URL}/mail-Logo.png`;

function recipientUserId(t: Record<string, string>): string | null {
  return t.assignee_user_id || t.created_by || null;
}

const PRIORITY_LABELS: Record<string, string> = {
  critical: "Kritická",
  high: "Vysoká",
  medium: "Střední",
  low: "Nízká",
};

function formatDate(value?: string): string {
  if (!value) return "Bez termínu";
  return new Date(value + "T12:00:00Z").toLocaleDateString("cs-CZ", {
    timeZone: "Europe/Prague",
    day: "numeric",
    month: "long",
  });
}

async function sendReminderEmail(
  to: string,
  tasks: Record<string, string>[],
  projectMap: Record<string, string>,
  workspaceMap: Record<string, string>,
) {
  const now = new Date();
  const dateLabel = now.toLocaleString("cs-CZ", { timeZone: "Europe/Prague", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

  const taskLabel = tasks.length === 1 ? "1 připomínaný úkol" : `${tasks.length} připomínaných úkolů`;
  const single = tasks.length === 1;

  const text = [
    `Připomínka úkolů - ${dateLabel}`,
    "",
    taskLabel,
    "",
    ...tasks.map((task) => {
      const workspace = workspaceMap[task.workspace_id] ?? "Workspace";
      const project = projectMap[task.project_id] ?? "Bez projektu";
      const priority = task.priority ? PRIORITY_LABELS[task.priority] ?? task.priority : "Normální";
      return `- ${task.title || "Bez názvu"} (${workspace}, ${project}, termín: ${formatDate(task.due_date)}, priorita: ${priority})\n  ${APP_URL}/?task=${encodeURIComponent(task.id)}`;
    }),
    "",
    `Nastavení připomínek: ${APP_URL}/#user-profile`,
  ].join("\n");

  const html = reminderHtml(tasks, projectMap, workspaceMap, APP_URL, EMAIL_LOGO_URL, dateLabel);

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: "Zentero <notifikace@tasks.zichmichal.cz>",
      to,
      subject: `Připomínka: ${single ? tasks[0].title : `${tasks.length} úkolů`} · Zentero`,
      html,
      text,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    console.error("Email rejected", res.status);
    return false;
  }
  return true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: buildCorsHeaders(req) });
  if (req.method !== "POST") return jsonResponse(req, { error: "Method not allowed" }, 405);
  // Only the internal scheduler may trigger this — verify shared secret.
  if (!(await isValidCronRequest(req))) {
    console.warn("task-reminders: unauthorized call", {
      ip: req.headers.get("x-forwarded-for") ?? "unknown",
    });
    return jsonResponse(req, { error: "Unauthorized" }, 401);
  }

  const now = new Date();

  // Najdi úkoly s remind_at v posledních 12 hodinách (dohání výpadek plánovače), které ještě nemají odeslaný e-mail
  const { data: tasks, error } = await supabase
    .from("tasks")
    .select("id, status, title, description, due_date, priority, project_id, workspace_id, created_by, assignee_user_id, remind_at")
    .not("remind_at", "is", null)
    .is("remind_email_sent_at", null)
    .neq("status", "done")
    .neq("status", "deleted")
    .lte("remind_at", reminderUntil(now))
    .gte("remind_at", reminderSince(now));

  if (error) {
    console.error("task-reminders: tasks query failed:", error);
    return jsonResponse(req, { error: "Database query failed" }, 500);
  }
  if (!tasks || tasks.length === 0) return jsonResponse(req, { message: "No reminders due" });

  // Načti jména projektů
  const projectIds = [...new Set(tasks.map((t) => t.project_id).filter(Boolean))];
  const projectMap: Record<string, string> = {};
  if (projectIds.length) {
    const { data: projects } = await supabase.from("projects").select("id, name").in("id", projectIds);
    (projects ?? []).forEach((p) => { projectMap[p.id] = p.name; });
  }

  // Načti názvy workspaců pro týmové připomínky
  const workspaceIds = [...new Set(tasks.map((t) => t.workspace_id).filter(Boolean))];
  const workspaceMap: Record<string, string> = {};
  if (workspaceIds.length) {
    const { data: workspaces } = await supabase.from("workspaces").select("id, name").in("id", workspaceIds);
    (workspaces ?? []).forEach((w) => { workspaceMap[w.id] = w.name; });
  }

  // Načti e-maily uživatelů
  const userIds = [...new Set(tasks.map((t) => recipientUserId(t)).filter(Boolean))];
  if (userIds.length === 0) return jsonResponse(req, { message: "No recipients" });
  const { data: profiles } = await supabase
    .from("user_profiles")
    .select("id, email")
    .in("id", userIds);
  const emailMap: Record<string, string> = {};
  (profiles ?? []).forEach((p) => { if (p.email) emailMap[p.id] = p.email; });

  // Načti notifikační preference
  const { data: prefs, error: prefsError } = await supabase
    .from("notification_preferences")
    .select("user_id, email_task_reminders")
    .in("user_id", userIds);
  if (prefsError) return jsonResponse(req, { error: "Preferences unavailable" }, 500);
  const prefsMap: Record<string, boolean> = {};
  (prefs ?? []).forEach((p) => { prefsMap[p.user_id] = p.email_task_reminders; });

  // Seskup úkoly per uživatel a odešli
  const byUser: Record<string, typeof tasks> = {};
  for (const task of tasks) {
    const targetUserId = recipientUserId(task);
    if (!targetUserId || !emailMap[targetUserId]) continue;
    // Výchozí hodnota: true (pokud záznam neexistuje, pošli)
    if (prefsMap[targetUserId] === false) continue;
    if (!byUser[targetUserId]) byUser[targetUserId] = [];
    byUser[targetUserId].push(task);
  }

  let sent = 0;
  let reminded = 0;
  for (const [userId, userTasks] of Object.entries(byUser)) {
    const delivered = await deliver(supabase, userTasks, t => `email:${userId}:${t.id}:${t.remind_at}`,
      batch => sendReminderEmail(emailMap[userId], batch, projectMap, workspaceMap));
    if (!delivered.length) continue;
    sent++;
    reminded += delivered.length;
    // Označ e-mailovou připomínku jako odeslanou (ponechá remind_at pro push-notify)
    for (const task of delivered) {
      const { error: markError } = await supabase.from("tasks")
        .update({ remind_email_sent_at: new Date().toISOString() })
        .eq("id", task.id).eq("remind_at", task.remind_at);
      if (markError) console.error("email mark failed", markError.code);
    }
  }

  return jsonResponse(req, { sent_emails: sent, reminded_tasks: reminded });
});
