import { supabase } from "../supabase.js";

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj ?? {}, key);
}

export function normalizeTag(tg) {
  const createdAt = tg.created_at ? new Date(tg.created_at).getTime() : Date.now();
  return {
    id: tg.id,
    name: tg.name,
    color: tg.color || "#6366f1",
    createdAt,
    updatedAt: tg.updated_at ? new Date(tg.updated_at).getTime() : createdAt,
  };
}

export function toTagUpdatePayload(payload = {}) {
  const next = {};

  if (hasOwn(payload, "name")) next.name = payload.name;
  if (hasOwn(payload, "color")) next.color = payload.color;
  if (hasOwn(payload, "updatedAt")) next.updated_at = payload.updatedAt;
  if (hasOwn(payload, "updated_at")) next.updated_at = payload.updated_at;

  return next;
}

export async function insertTag(tg, userId, workspaceId) {
  return insertTags([tg], userId, workspaceId);
}

export async function insertTags(tags, userId, workspaceId) {
  const rows = tags.map(({ id, name, color }) => ({
    id, owner: userId, workspace_id: workspaceId, created_by: userId, name, color,
  }));
  const { error } = await supabase.from("tags").insert(rows);
  if (error) throw error;
}

async function checkedWrite(query) {
  const { data, error } = await query.select("id").single();
  if (error) throw error;
  if (!data?.id) throw new Error("Změnu štítku nelze ověřit.");
}

export async function updateTagDB(id, payload, workspaceId) {
  const query = supabase.from("tags").update(toTagUpdatePayload(payload)).eq("id", id);
  await checkedWrite(query.eq("workspace_id", workspaceId));
}

export async function deleteTagDB(id, workspaceId) {
  // task_tags.tag_id has ON DELETE CASCADE. A rejected delete must leave all links intact.
  await checkedWrite(supabase.from("tags").delete().eq("id", id).eq("workspace_id", workspaceId));
}

export async function setTaskTag(taskId, tagId, userId, attach) {
  const links = supabase.from("task_tags");
  const query = attach
    ? links.insert({ owner: userId, task_id: taskId, tag_id: tagId })
    : links.delete().eq("task_id", taskId).eq("tag_id", tagId);
  const { data, error } = await query.select("tag_id").single();
  if (error) throw error;
  if (data?.tag_id !== tagId) throw new Error("Přiřazení nelze ověřit.");
}
