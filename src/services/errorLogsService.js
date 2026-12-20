import { APP_VERSION } from "../appMeta.js";
import { redactSecrets, safeUrl } from "../utils/redact.js";

const ERR_KEY = "mt3:system_errors";
const REMOTE_ERROR_DEDUP_MS = 30_000;
const MAX_SENT_RECENTLY = 200;
const REMOTE_ERROR_LOGGING_ENABLED =
  import.meta.env.PROD || import.meta.env.VITE_ENABLE_REMOTE_ERROR_LOGGING === "true";
const sentRecently = new Map();

async function getSupabaseClient() {
  const module = await import("../supabase.js");
  return module.supabase;
}

function currentUrl() {
  if (typeof window === "undefined") return null;
  // Bez dotazu a hashe: přihlašovací odkaz a pozvánka nesou tokeny v adrese.
  return safeUrl(window.location.href);
}

function dispatchErrorLogEvent(errorLog = null) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("mt3:error_logged", { detail: errorLog }));
}

export function sanitizeErrorLog(errorLog) {
  return {
    severity: errorLog.severity || "error",
    type: errorLog.type || "client_error",
    message: redactSecrets(String(errorLog.message || "Neznámá chyba")).slice(0, 1200),
    filename: errorLog.filename || null,
    lineno: Number.isFinite(Number(errorLog.lineno)) ? Number(errorLog.lineno) : null,
    colno: Number.isFinite(Number(errorLog.colno)) ? Number(errorLog.colno) : null,
    stack: errorLog.stack ? redactSecrets(String(errorLog.stack)).slice(0, 6000) : null,
    url: currentUrl(),
    appVersion: import.meta.env.VITE_APP_VERSION || APP_VERSION,
    metadata: {
      source: "global_error_logger",
      ...(errorLog.metadata || {}),
    },
  };
}

function pruneSentRecently(now) {
  for (const [k, ts] of sentRecently) {
    if (now - ts >= REMOTE_ERROR_DEDUP_MS) sentRecently.delete(k);
  }
  while (sentRecently.size >= MAX_SENT_RECENTLY) {
    const oldestKey = sentRecently.keys().next().value;
    if (oldestKey === undefined) break;
    sentRecently.delete(oldestKey);
  }
}

function shouldSendRemote(errorLog) {
  const key = `${errorLog.type}:${errorLog.message}:${errorLog.filename}`;
  const now = Date.now();
  pruneSentRecently(now);
  const lastSent = sentRecently.get(key) || 0;

  if (now - lastSent < REMOTE_ERROR_DEDUP_MS) return false;
  sentRecently.set(key, now);
  return true;
}

export async function sendRemoteErrorLog(errorLog) {
  if (!REMOTE_ERROR_LOGGING_ENABLED || !shouldSendRemote(errorLog)) return false;

  try {
    const supabase = await getSupabaseClient();
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData?.session) return false;

    const { error } = await supabase.functions.invoke("client-error-log", {
      body: sanitizeErrorLog(errorLog),
    });

    if (error) {
      console.warn("Nepodařilo se odeslat chybový log do Supabase:", error);
      return false;
    }
    return true;
  } catch (error) {
    console.warn("Nepodařilo se odeslat chybový log do Supabase:", error);
    return false;
  }
}

export function getLocalErrorLogs() {
  try {
    const raw = localStorage.getItem(ERR_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch (error) {
    console.warn("Nepodařilo se načíst chybové logy:", error);
    return [];
  }
}

/** Lokální kopie bez tokenů (zpráva, stack, adresa). */
export function redactLocalErrorLog(errorLog) {
  if (!errorLog || typeof errorLog !== "object") return errorLog;
  return {
    ...errorLog,
    ...(errorLog.message != null ? { message: redactSecrets(errorLog.message) } : {}),
    ...(errorLog.stack != null ? { stack: redactSecrets(errorLog.stack) } : {}),
    ...(errorLog.url != null ? { url: safeUrl(errorLog.url) } : {}),
  };
}

export function saveLocalErrorLog(errorLog) {
  try {
    const list = getLocalErrorLogs();
    const safeLog = redactLocalErrorLog(errorLog);
    list.unshift(safeLog);
    if (list.length > 50) list.pop();
    localStorage.setItem(ERR_KEY, JSON.stringify(list));
    dispatchErrorLogEvent(safeLog);
    return true;
  } catch (error) {
    console.warn("Nepodařilo se uložit chybový log:", error);
    return false;
  }
}

export function clearLocalErrorLogs() {
  try {
    localStorage.removeItem(ERR_KEY);
    dispatchErrorLogEvent(null);
    return true;
  } catch (error) {
    console.warn("Nepodařilo se vymazat chybové logy:", error);
    return false;
  }
}

export function saveErrorLog(errorLog) {
  const saved = saveLocalErrorLog(errorLog);
  sendRemoteErrorLog(errorLog);
  return saved;
}

export async function fetchRemoteErrorLogs(limit = 50) {
  const supabase = await getSupabaseClient();
  const { data, error } = await supabase
    .from("app_error_logs")
    .select("id, created_at, severity, type, message, filename, lineno, colno, stack, url, user_agent, app_version, metadata")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return data || [];
}

export async function deleteRemoteErrorLogsByIds(ids) {
  if (!ids?.length) return 0;
  const supabase = await getSupabaseClient();
  const { error } = await supabase.from("app_error_logs").delete().in("id", ids);
  if (error) throw error;
  return ids.length;
}

export async function deleteRemoteErrorLogsOlderThan(days = 30) {
  const supabase = await getSupabaseClient();
  const cutoff = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await supabase.from("app_error_logs").delete().lt("created_at", cutoff);
  if (error) throw error;
  return cutoff;
}

export function createSimulatedErrorLog() {
  return {
    id: Date.now(),
    type: "simulated",
    message: "Testovací chyba vyvolaná z administrace",
    stack: "AdminPage.simulateError → test",
    timestamp: new Date().toISOString(),
    url: currentUrl(),
  };
}
