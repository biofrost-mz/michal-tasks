import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { deliver } from "../_shared/delivery.ts";
import { isValidCronRequest, buildCorsHeaders, jsonResponse } from "../_shared/ai.ts";
import { digestDue } from "../_shared/schedule.ts";
import { renderDailyDigest } from "./template.ts";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

const APP_URL = Deno.env.get("APP_URL") ?? "https://tasks.zichmichal.cz";
const EMAIL_LOGO_URL = Deno.env.get("EMAIL_LOGO_URL") ?? `${APP_URL}/mail-Logo.png`;

function recipientUserId(t: Record<string, string>): string | null {
  return t.assignee_user_id || t.created_by || null;
}

async function sendDailyEmail(
  to: string,
  tasks: Record<string, string>[],
  projectIcons: Record<string, string>,
  projectMap: Record<string, string>,
  workspaceMap: Record<string, string>,
  todayStr: string,
  tomorrowStr: string,
) {
  const message = renderDailyDigest({
    tasks, projectIcons, projectMap, workspaceMap, todayStr, tomorrowStr,
    appUrl: APP_URL, logoUrl: EMAIL_LOGO_URL,
  });
  if (!message) return false;

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: "Zentero <notifikace@tasks.zichmichal.cz>",
      to,
      ...message,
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
    console.warn("daily-reminders: unauthorized call", {
      ip: req.headers.get("x-forwarded-for") ?? "unknown",
    });
    return jsonResponse(req, { error: "Unauthorized" }, 401);
  }

  const now = new Date();
  const cleanup = await supabase.from("reminder_deliveries").delete()
    .lt("created_at", new Date(now.getTime() - 7 * 86400000).toISOString());
  if (cleanup.error) console.warn("delivery cleanup failed", cleanup.error.code);
  // Hodinový plánovač (?hourly=1) respektuje zvolenou hodinu, bez parametru se posílá všem hned.
  const hourly = new URL(req.url).searchParams.get("hourly") === "1";
  const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Prague" }).format(now);
  const todayNoonUtc = new Date(todayStr + "T12:00:00Z");
  const tomorrowStr = new Date(todayNoonUtc.getTime() + 86400000).toISOString().slice(0, 10);

  // Fetch relevant tasks (all users, not done, due today or earlier or tomorrow)
  const { data: tasks, error } = await supabase
    .from("tasks")
    .select("id, title, description, due_date, priority, project_id, workspace_id, status, created_by, assignee_user_id")
    .neq("status", "done")
    .neq("status", "deleted")
    .not("due_date", "is", null)
    .not("created_by", "is", null)
    .lte("due_date", tomorrowStr)
    .order("due_date", { ascending: true });

  if (error) {
    console.error("daily-reminders: tasks query failed:", error);
    return jsonResponse(req, { error: "Database query failed" }, 500);
  }
  if (!tasks || tasks.length === 0) {
    try {
      await supabase.rpc("cleanup_stale_backend_records");
    } catch (e) {
      console.warn("daily-reminders: maintenance cleanup skipped:", e);
    }
    return jsonResponse(req, { message: "No reminders — nothing to send" });
  }

  // Fetch project names
  const projectIds = [...new Set(tasks.map((t) => t.project_id).filter(Boolean))];
  const projectIcons: Record<string, string> = {};
  const projectMap: Record<string, string> = {};
  if (projectIds.length) {
    const { data: projects } = await supabase.from("projects").select("id, name, icon").in("id", projectIds);
    (projects ?? []).forEach((p) => { projectMap[p.id] = p.name; projectIcons[p.id] = p.icon ?? ""; });
  }

  // Fetch workspace names for cross-workspace digests
  const workspaceIds = [...new Set(tasks.map((t) => t.workspace_id).filter(Boolean))];
  const workspaceMap: Record<string, string> = {};
  if (workspaceIds.length) {
    const { data: workspaces } = await supabase.from("workspaces").select("id, name").in("id", workspaceIds);
    (workspaces ?? []).forEach((w) => { workspaceMap[w.id] = w.name; });
  }

  // Fetch user emails
  const userIds = [...new Set(tasks.map((t) => recipientUserId(t)).filter(Boolean))];
  const { data: profiles } = await supabase
    .from("user_profiles")
    .select("id, email")
    .in("id", userIds);
  const emailMap: Record<string, string> = {};
  (profiles ?? []).forEach((p) => { if (p.email) emailMap[p.id] = p.email; });

  // Fetch notification preferences
  const { data: prefs, error: prefsError } = await supabase
    .from("notification_preferences")
    .select(hourly ? "user_id, email_daily_digest, digest_hour, digest_email_sent_on" : "user_id, email_daily_digest")
    .in("user_id", userIds);
  // Bez předvoleb by hodinový režim posílal souhrn opakovaně.
  if (prefsError) {
    console.error("daily-reminders: preferences query failed:", prefsError);
    return jsonResponse(req, { error: "Database query failed" }, 500);
  }
  type Pref = { user_id: string; email_daily_digest: boolean; digest_hour?: number; digest_email_sent_on?: string | null };
  const prefsMap = new Map(((prefs ?? []) as unknown as Pref[]).map((p) => [p.user_id, p]));

  // Group tasks per user and send
  const byUser: Record<string, typeof tasks> = {};
  for (const task of tasks) {
    const targetUserId = recipientUserId(task);
    if (!targetUserId || !emailMap[targetUserId]) continue;
    // Default: true (send if no preference record exists)
    const pref = prefsMap.get(targetUserId);
    if (pref?.email_daily_digest === false) continue;
    if (hourly && !digestDue(pref, pref?.digest_email_sent_on, now)) continue;
    if (!byUser[targetUserId]) byUser[targetUserId] = [];
    byUser[targetUserId].push(task);
  }

  let sent = 0;
  for (const [userId, userTasks] of Object.entries(byUser)) {
    const delivered = await deliver(supabase, [userId], uid => `digest-email:${uid}:${todayStr}`,
      () => sendDailyEmail(emailMap[userId], userTasks, projectIcons, projectMap, workspaceMap, todayStr, tomorrowStr));
    if (!delivered.length) continue;
    sent++;
    if (hourly) {
      const { error: markError } = await supabase
        .from("notification_preferences")
        .upsert({ user_id: userId, digest_email_sent_on: todayStr }, { onConflict: "user_id" });
      if (markError) console.error("daily-reminders: digest mark failed:", markError);
    }
  }

  try {
    await supabase.rpc("cleanup_stale_backend_records");
  } catch (e) {
    console.warn("daily-reminders: maintenance cleanup skipped:", e);
  }

  return jsonResponse(req, { sent_emails: sent, users: Object.keys(byUser).length });
});
