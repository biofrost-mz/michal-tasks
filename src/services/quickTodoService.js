import { supabase } from "../supabase.js";

export async function insertQuickTodo(qt, userId, workspaceId) {
  if (!workspaceId) {
    const err = new Error("Chybí aktivní pracovní prostor pro uložení rychlé položky.");
    err.code = "MISSING_WORKSPACE";
    throw err;
  }
  const { data, error } = await supabase
    .from("quick_todos")
    .insert({
      id: qt.id,
      owner: userId,
      workspace_id: workspaceId,
      text: qt.text,
      done: false,
      priority: qt.priority ?? null,
      due_date: qt.dueDate ?? null,
      tags: qt.tags?.length ? qt.tags : null,
      description: qt.description ?? null,
    })
    .select("id");
  if (error) throw error;
  if (!Array.isArray(data) || data.length === 0) {
    const err = new Error(`Rychlý úkol (${qt.id}) se nepodařilo vložit do databáze.`);
    err.code = "QUICK_TODO_NOT_INSERTED";
    throw err;
  }
  return data[0];
}

export function toQuickTodoUpdatePayload(payload = {}) {
  const dbPayload = {};
  if (Object.prototype.hasOwnProperty.call(payload, "text")) dbPayload.text = payload.text;
  if (Object.prototype.hasOwnProperty.call(payload, "done")) dbPayload.done = payload.done;
  if (Object.prototype.hasOwnProperty.call(payload, "priority")) dbPayload.priority = payload.priority;
  if (Object.prototype.hasOwnProperty.call(payload, "dueDate")) dbPayload.due_date = payload.dueDate;
  if (Object.prototype.hasOwnProperty.call(payload, "tags")) dbPayload.tags = payload.tags;
  if (Object.prototype.hasOwnProperty.call(payload, "description")) dbPayload.description = payload.description;
  return dbPayload;
}

export async function updateQuickTodoDB(id, payload, workspaceId) {
  const dbPayload = toQuickTodoUpdatePayload(payload);
  let query = supabase.from("quick_todos").update(dbPayload).eq("id", id);
  if (workspaceId) query = query.eq("workspace_id", workspaceId);
  const { data, error } = await query.select("id");
  if (error) throw error;
  if (!Array.isArray(data) || data.length === 0) {
    const err = new Error(
      `Rychlý úkol (${id}) nebyl v databázi aktualizován (položka nenalezena nebo chybí oprávnění).`
    );
    err.code = "QUICK_TODO_NOT_UPDATED";
    throw err;
  }
  return data[0];
}

export async function deleteQuickTodoDB(id, workspaceId, { allowMissing = false } = {}) {
  let query = supabase.from("quick_todos").delete().eq("id", id);
  if (workspaceId) query = query.eq("workspace_id", workspaceId);
  const { data, error } = await query.select("id");
  if (error) throw error;
  if (!data?.length && !allowMissing) throw new Error("Položku se nepodařilo smazat.");
}
