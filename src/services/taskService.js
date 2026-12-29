import { supabase } from "../supabase.js";
import { fetchAllRows, fetchInBatches } from "./fetchAllRows.js";
import {
  recordAiProjectTaskPersisted,
  recordAiProjectTaskTagsPersisted,
} from "./aiProjectSaveReportService.js";

const RETRY_DELAYS = [200, 500, 1000, 1800, 3000, 5000];

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function shouldRetrySave(error) {
  if (!error) return false;
  return error.code === "23503";
}

function summarizeSupabaseError(error) {
  if (!error) return "Neznámá chyba";
  return [error.code, error.message, error.details, error.hint].filter(Boolean).join(" · ");
}

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj ?? {}, key);
}

async function runWithRetry(operation, label) {
  let lastError = null;
  for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt += 1) {
    const { error, status } = await operation();
    if (error && status) error.status = status;
    if (!error) return { ok: true, error: null, attempts: attempt + 1 };
    lastError = error;
    if (!shouldRetrySave(error) || attempt === RETRY_DELAYS.length) break;
    await delay(RETRY_DELAYS[attempt]);
  }
  console.warn(`${label} failed:`, summarizeSupabaseError(lastError), lastError);
  return { ok: false, error: lastError, attempts: RETRY_DELAYS.length + 1 };
}

export function normalizeTask(t, tagIds = []) {
  return {
    id: t.id,
    title: t.title || "",
    description: t.description || "",
    status: t.status || "todo",
    priority: t.priority ?? null,
    dueDate: t.due_date ?? null,
    projectId: t.project_id ?? null,
    tagIds,
    position: t.position ?? Date.now(),
    createdAt: t.created_at ? new Date(t.created_at).getTime() : Date.now(),
    updatedAt: t.updated_at ? new Date(t.updated_at).getTime() : Date.now(),
    completedAt: t.completed_at ? new Date(t.completed_at).getTime() : null,
    phases: Array.isArray(t.phases) ? t.phases : [],
    subtasks: Array.isArray(t.subtasks) ? t.subtasks : [],
    starred: !!t.starred,
    recurrence: t.recurrence ?? null,
    recurrenceDay: t.recurrence_day ?? null,
    assigneeUserId: t.assignee_user_id ?? null,
    createdBy: t.created_by ?? t.owner ?? null,
    remindAt: t.remind_at ?? null,
    waitingFor: t.waiting_for ?? null,
    waitingContext: t.waiting_context ?? null,
    estimateMinutes: t.estimate_minutes ?? null,
    collaborators: Array.isArray(t.collaborators) ? t.collaborators : [],
    workspaceId: t.workspace_id ?? null,
  };
}

const DIRECT_TASK_FIELDS = [
  "title",
  "description",
  "status",
  "priority",
  "position",
  "starred",
  "phases",
  "subtasks",
  "recurrence",
  "collaborators",
];

const MAPPED_TASK_FIELDS = {
  projectId: "project_id",
  dueDate: "due_date",
  remindAt: "remind_at",
  assigneeUserId: "assignee_user_id",
  waitingFor: "waiting_for",
  waitingContext: "waiting_context",
  estimateMinutes: "estimate_minutes",
  completedAt: "completed_at",
  updatedAt: "updated_at",
};

const WRITABLE_UI_TASK_FIELDS = [
  ...DIRECT_TASK_FIELDS,
  ...Object.keys(MAPPED_TASK_FIELDS),
  "tagIds",
];

/**
 * Odfiltruje z patche úkolu pouze povolená editovatelná pole (včetně `tagIds`)
 * a vynechá `undefined` hodnoty, přičemž zachová `null` i prázdné pole `[]`.
 * Zabraňuje lokálnímu i databázovému přepsání identity (`id`, `owner`, `workspaceId`).
 */
export function sanitizeTaskPatch(patch = {}) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return {};
  const next = {};
  WRITABLE_UI_TASK_FIELDS.forEach((field) => {
    if (hasOwn(patch, field) && patch[field] !== undefined) {
      next[field] = patch[field];
    }
  });
  return next;
}

export function toTaskUpdatePayload(payload = {}) {
  const next = {};

  DIRECT_TASK_FIELDS.forEach((field) => {
    if (hasOwn(payload, field) && payload[field] !== undefined) next[field] = payload[field];
  });

  Object.entries(MAPPED_TASK_FIELDS).forEach(([from, to]) => {
    if (hasOwn(payload, from) && payload[from] !== undefined) next[to] = payload[from];
  });

  Object.values(MAPPED_TASK_FIELDS).forEach((field) => {
    if (hasOwn(payload, field) && payload[field] !== undefined) next[field] = payload[field];
  });

  return next;
}

export async function fetchTasks(workspaceId) {
  return fetchAllRows(() => supabase
    .from("tasks")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("position", { ascending: true }));
}

/**
 * Idempotenční kontrola existence konkrétního úkolu podle primárního klíče `id`
 * (volitelně vázaná na workspace). Používá se např. po ztrátě odpovědi nebo reloadu
 * při převodu QuickTodo -> Task.
 */
export async function fetchTaskById(id, workspaceId = null) {
  if (!id) return null;
  let query = supabase
    .from("tasks")
    .select("id, workspace_id, status")
    .eq("id", id);
  if (workspaceId) {
    query = query.eq("workspace_id", workspaceId);
  }
  const { data, error } = await query.maybeSingle();
  if (error) throw error;
  return data || null;
}

export async function fetchTaskTags(taskIds) {
  if (!taskIds.length) return [];
  return fetchInBatches(taskIds, (ids) => fetchAllRows(
    () => supabase.from("task_tags").select("task_id, tag_id").in("task_id", ids),
    ["task_id", "tag_id"],
  ));
}

export async function insertTask(tsk, userId, workspaceId) {
  const payload = {
    id: tsk.id,
    owner: userId,
    workspace_id: workspaceId,
    created_by: userId,
    project_id: tsk.projectId,
    title: tsk.title,
    description: tsk.description,
    status: tsk.status,
    priority: tsk.priority,
    due_date: tsk.dueDate,
    ...(tsk.remindAt != null ? { remind_at: tsk.remindAt } : {}),
    ...(tsk.assigneeUserId != null ? { assignee_user_id: tsk.assigneeUserId } : {}),
    ...(tsk.waitingFor != null ? { waiting_for: tsk.waitingFor } : {}),
    ...(tsk.waitingContext != null ? { waiting_context: tsk.waitingContext } : {}),
    ...(tsk.estimateMinutes != null ? { estimate_minutes: tsk.estimateMinutes } : {}),
    ...(Array.isArray(tsk.collaborators) && tsk.collaborators.length > 0 ? { collaborators: tsk.collaborators } : {}),
    position: tsk.position,
    starred: tsk.starred,
    phases: tsk.phases,
    subtasks: tsk.subtasks,
    ...(tsk.recurrence != null ? { recurrence: tsk.recurrence } : {}),
    ...(tsk.recurrenceDay != null ? { recurrence_day: tsk.recurrenceDay } : {}),
    completed_at: tsk.status === "done" ? new Date(tsk.completedAt ?? Date.now()).toISOString() : null,
  };

  let result = await runWithRetry(() => supabase.from("tasks").insert(payload), "insertTask");
  // Databáze bez migrace 20261223130000: úkol je důležitější než zapamatovaný den.
  if (!result.ok && "recurrence_day" in payload && ["PGRST204", "42703"].includes(result.error?.code)) {
    delete payload.recurrence_day;
    result = await runWithRetry(() => supabase.from("tasks").insert(payload), "insertTask:withoutDay");
  }
  if (result.ok) {
    const saveResult = { ok: true, projectLinked: true };
    recordAiProjectTaskPersisted(tsk, saveResult);
    return saveResult;
  }

  // AI generátor projektů vytváří nový projekt a hned za ním více úkolů.
  // Pokud ještě není projekt zapsaný/viditelný pro FK vazbu, nechceme ztratit celý úkol.
  // Proto při FK chybě uložíme úkol do Inboxu a následně ještě zkusíme projektovou vazbu doplnit.
  if (payload.project_id && shouldRetrySave(result.error)) {
    const fallbackPayload = { ...payload, project_id: null };
    const fallbackResult = await runWithRetry(
      () => supabase.from("tasks").insert(fallbackPayload),
      "insertTask:fallbackInbox"
    );

    if (!fallbackResult.ok) throw fallbackResult.error;

    const relinkResult = await runWithRetry(
      () => supabase.from("tasks").update({ project_id: payload.project_id }).eq("id", payload.id),
      "insertTask:relinkProject"
    );

    if (!relinkResult.ok) {
      console.warn(
        "Task was saved without project relation after project FK race:",
        payload.id,
        payload.project_id,
        summarizeSupabaseError(relinkResult.error)
      );
      const saveResult = { ok: true, projectLinked: false, warning: relinkResult.error };
      recordAiProjectTaskPersisted(tsk, saveResult);
      return saveResult;
    }

    const saveResult = { ok: true, projectLinked: true, recovered: true };
    recordAiProjectTaskPersisted(tsk, saveResult);
    return saveResult;
  }

  throw result.error;
}

export function originalFields(task, patch) {
  const db = toTaskUpdatePayload(task);
  if (typeof db.completed_at === "number") db.completed_at = new Date(db.completed_at).toISOString();
  return Object.fromEntries(Object.keys(patch).filter(k => k !== "updated_at").map(k => [k, db[k] ?? null]));
}

/**
 * Nové změny s původní hodnotou používají atomickou RPC. Starší fronta a předání řešiteli
 * aktualizují řádek v tabulce `tasks` a přes `.select("id")` ověří, že databáze
 * skutečně upravila alespoň jeden řádek (0 řádků = neexistující úkol nebo RLS odmítnutí).
 *
 * Úspěšné navrácení potvrzuje pouze samotný zápis do `tasks`; synchronizace tagů
 * (`syncTaskTags`) a vytváření navazujících opakovaných úkolů probíhají v AppContextu
 * jako samostatné operace.
 */
export async function updateTaskDB(id, payload, handoff, workspaceId, before) {
  const dbPayload = toTaskUpdatePayload(payload);
  if (before && workspaceId && !handoff) {
    const { data, error, status } = await supabase.rpc("patch_task_checked", {
      p_space: workspaceId, p_task: id, p_before: before, p_patch: dbPayload,
    });
    if (error?.code === "P0002") throw Object.assign(new Error("Úkol nebyl nalezen nebo chybí oprávnění."), { code: "TASK_NOT_UPDATED" });
    if (error) throw Object.assign(error, { status });
    if (typeof data !== "boolean") throw new Error("Chybí potvrzení zápisu úkolu.");
    return { id, changed: data };
  }
  let query = supabase.from("tasks").update(dbPayload).eq("id", id);
  if (workspaceId && !handoff) query = query.eq("workspace_id", workspaceId);
  if (handoff) {
    query = query.eq("workspace_id", handoff.workspaceId)
      .eq("assignee_user_id", handoff.from)
      .neq("status", "done").neq("status", "deleted");
  }
  const { data, error } = await query.select("id");
  if (error) throw error;
  if (!Array.isArray(data) || data.length === 0) {
    const notUpdatedError = new Error(
      `Úkol (${id}) nebyl v databázi aktualizován (řádek nebyl nalezen nebo chybí oprávnění).`
    );
    notUpdatedError.code = "TASK_NOT_UPDATED";
    throw notUpdatedError;
  }
  return data[0];
}

export async function updateTaskPositions(tasks) {
  if (!Array.isArray(tasks) || tasks.length === 0) return;

  if (typeof supabase.rpc === "function") {
    const items = tasks.map((task) => ({ id: task.id, position: task.position }));
    const { error } = await supabase.rpc("reorder_tasks", { items });
    if (!error) return;
    if (error.code !== "PGRST202" && error.code !== "42883") {
      throw error;
    }
  }

  const results = await Promise.all(
    tasks.map((task) => supabase.from("tasks").update({ position: task.position }).eq("id", task.id))
  );
  const failed = results.find((result) => result?.error);
  if (failed) throw failed.error;
}

export async function deleteTaskDB(id) {
  const { error: tagError } = await supabase.from("task_tags").delete().eq("task_id", id);
  if (tagError) throw tagError;
  const { error } = await supabase.from("tasks").delete().eq("id", id);
  if (error) throw error;
}

export async function insertTaskTags(taskId, tagIds, userId) {
  if (!tagIds.length) return true;
  const rows = [...new Set(tagIds)].map((tagId) => ({ owner: userId, task_id: taskId, tag_id: tagId }));
  const result = await runWithRetry(() => supabase.from("task_tags").insert(rows), "insertTaskTags");
  recordAiProjectTaskTagsPersisted(taskId, tagIds, result.ok);
  if (!result.ok) {
    console.warn("Task saved, but tag relation was skipped:", taskId, tagIds, summarizeSupabaseError(result.error));
  }
  return result.ok;
}

export async function syncTaskTags(taskId, prevTagIds, nextTagIds, userId) {
  const toAdd = nextTagIds.filter((x) => !prevTagIds.includes(x));
  const toRemove = prevTagIds.filter((x) => !nextTagIds.includes(x));
  if (toAdd.length) {
    const rows = toAdd.map((tagId) => ({ owner: userId, task_id: taskId, tag_id: tagId }));
    const { error } = await supabase.from("task_tags").insert(rows);
    // Vazba už existuje (ztracená odpověď na dřívější pokus): doplnit jen chybějící.
    if (error?.code === "23505" && rows.length > 1) {
      for (const row of rows) {
        const { error: rowError } = await supabase.from("task_tags").insert([row]);
        if (rowError && rowError.code !== "23505") throw rowError;
      }
    } else if (error && error.code !== "23505") throw error;
  }
  if (toRemove.length) {
    const { error } = await supabase.from("task_tags").delete().eq("task_id", taskId).in("tag_id", toRemove);
    if (error) throw error;
  }
}
