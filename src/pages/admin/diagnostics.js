// Export diagnostiky Administrace (etapa 8). Výčet povolených polí: jen počty,
// stav a technické chyby bez tokenů. Žádné názvy, texty ani obsah AI zadání a odpovědí.
import { redactSecrets, safeUrl } from "../../utils/redact.js";

const count = (list) => (Array.isArray(list) ? list.length : 0);
const bytes = (s) => new TextEncoder().encode(String(s || "")).length;

function errorEntry(e) {
  return {
    timestamp: e?.timestamp || e?.created_at || null,
    type: String(e?.type || "client_error").slice(0, 80),
    severity: e?.severity || "error",
    message: redactSecrets(String(e?.message || "")).slice(0, 500),
    filename: e?.filename ? String(e.filename).slice(0, 120) : null,
    lineno: Number.isFinite(Number(e?.lineno)) ? Number(e.lineno) : null,
    colno: Number.isFinite(Number(e?.colno)) ? Number(e.colno) : null,
    stack: e?.stack ? redactSecrets(String(e.stack)).slice(0, 2000) : null,
    ...(e?.url ? { url: safeUrl(e.url) } : {}),
  };
}

/** Souhrn AI volání: jen počty podle funkce a výsledku, bez textů. */
export function summarizeAiCalls(history = []) {
  const byFunction = {};
  for (const h of history) {
    const key = String(h?.functionName || h?.action || "neznámá").slice(0, 60);
    const status = ["success", "warning", "error"].includes(h?.status) ? h.status : "other";
    byFunction[key] ||= { success: 0, warning: 0, error: 0, other: 0 };
    byFunction[key][status] += 1;
  }
  const durations = history.map((h) => Number(h?.durationMs)).filter(Number.isFinite);
  return {
    calls: history.length,
    byFunction,
    averageMs: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null,
  };
}

export function buildDiagnostics(input) {
  const tasks = (input.tasks || []).filter((t) => t?.status !== "deleted");
  const projects = (input.projects || []).filter((p) => p?.status !== "deleted");
  const attachments = input.attachments || [];
  return {
    exportedAt: input.exportedAt || new Date().toISOString(),
    appVersion: input.appVersion || null,
    workspaceId: input.workspaceId || null,
    environment: {
      dbLatencyMs: input.dbLatency ?? null,
      serviceWorker: input.swStatus || null,
      localStorageBytes: input.storageSize ?? null,
      productionErrors24h: input.productionErrors24h ?? null,
    },
    counts: {
      tasks: tasks.length,
      tasksDone: tasks.filter((t) => t.status === "done").length,
      projects: projects.length,
      projectsArchived: projects.filter((p) => p.status === "archived").length,
      notes: count(input.notes),
      noteTextBytes: (input.notes || []).reduce((s, n) => s + bytes(n?.content), 0),
      attachments: attachments.length,
      attachmentBytes: attachments.reduce((s, a) => s + (Number(a?.size) || 0), 0),
      quickTodos: count(input.quickTodos),
      quickTodosOpen: (input.quickTodos || []).filter((q) => !q?.done).length,
      trash: {
        tasks: count(input.trash?.tasks),
        projects: count(input.trash?.projects),
        notes: count(input.trash?.notes),
      },
    },
    ai: summarizeAiCalls(input.aiHistory || []),
    errorLogs: (input.errorLogs || []).slice(0, 50).map(errorEntry),
    note: "Export neobsahuje názvy, texty úkolů a poznámek ani obsah AI zadání a odpovědí.",
  };
}

/** Pro export produkčních logů ze Supabase. */
export function sanitizeRemoteLogs(logs = []) {
  return logs.map((l) => ({
    id: l.id,
    created_at: l.created_at,
    app_version: l.app_version || null,
    user_agent: l.user_agent ? String(l.user_agent).slice(0, 200) : null,
    ...errorEntry(l),
  }));
}
