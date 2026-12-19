import { supabase } from "../supabase.js";

const MAX = 50;

// Historie chatu k projektu uložená v DB (sdílená per workspace).
// Volající si ošetří chyby — když tabulka neexistuje / jsme offline,
// komponenta spadne zpět na localStorage.

export async function fetchProjectChat(projectId, limit = MAX) {
  const { data, error } = await supabase
    .from("project_chats")
    .select("role, content, created_at")
    .eq("project_id", projectId)
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) throw error;
  return (data || []).map((m) => ({
    role: m.role,
    content: m.content,
    ts: new Date(m.created_at).getTime(),
  }));
}

export async function insertProjectChat({
  projectId,
  workspaceId,
  userId,
  role,
  content,
}) {
  const { error } = await supabase.from("project_chats").insert({
    project_id: projectId,
    workspace_id: workspaceId,
    owner: userId,
    role,
    content,
  });
  if (error) throw error;
}

export async function clearProjectChat(projectId) {
  const { error } = await supabase
    .from("project_chats")
    .delete()
    .eq("project_id", projectId);
  if (error) throw error;
}

// Shared project assistant. Keep the original panel compatible before rollout.
export async function readConversations(
  { workspaceId, projectId },
  limit = MAX,
) {
  if (!workspaceId || !projectId)
    throw new Error("Chybí prostor nebo projekt.");
  const query = (fields) =>
    supabase
      .from("project_chats")
      .select("id,role,content,created_at,workspace_id,project_id" + fields)
      .eq("workspace_id", workspaceId)
      .eq("project_id", projectId)
      .order("created_at", { ascending: false })
      .order("role", { ascending: true })
      .order("id", { ascending: false })
      .limit(limit + 1);
  let result = await query(",thread_id,chat_context");
  const legacy = ["42703", "PGRST204"].includes(result.error?.code);
  if (legacy) result = await query("");
  if (result.error) throw result.error;
  const rows = (result.data || []).filter(
    (r) => r.workspace_id === workspaceId && r.project_id === projectId,
  );
  return {
    legacy,
    more: rows.length > limit,
    rows: rows.slice(0, limit).reverse(),
  };
}

// Save a question and its response together. Neither is written on an AI failure.
export async function saveTurn(
  { workspaceId, projectId, userId },
  rows,
  legacy,
) {
  if (!workspaceId || !projectId || !userId)
    throw new Error("Chybí přihlášení.");
  const { error } = await supabase.from("project_chats").insert(
    rows.map((row) => ({
      id: row.id,
      project_id: projectId,
      workspace_id: workspaceId,
      owner: userId,
      role: row.role,
      content: row.content,
      ...(!legacy && {
        thread_id: row.thread_id,
        chat_context: row.chat_context,
      }),
    })),
  );
  if (error) throw error;
}

export async function deleteConversation(
  { workspaceId, projectId },
  threadId,
  legacy,
) {
  if (!workspaceId || !projectId)
    throw new Error("Chybí prostor nebo projekt.");
  let query = supabase
    .from("project_chats")
    .delete()
    .eq("workspace_id", workspaceId)
    .eq("project_id", projectId);
  if (!legacy)
    query = threadId
      ? query.eq("thread_id", threadId)
      : query.is("thread_id", null);
  const { data, error } = await query.select("id");
  if (error || !data?.length)
    throw error || new Error("Smazání nebylo potvrzeno.");
}
