import { supabase } from "../supabase.js";

export const trashTypes = {
  tasks: { restored: "todo", label: "Úkol" },
  projects: { restored: "active", label: "Projekt" },
  notes: { restored: "draft", label: "Poznámka" },
};

export async function writeTrash({
  type,
  id,
  workspaceId,
  action,
  restoredAt,
}) {
  const definition = trashTypes[type];
  if (!definition || !id || !workspaceId)
    throw new Error("Položka nebo prostor chybí.");
  if (!["restore", "delete", "undo"].includes(action))
    throw new Error("Neplatná akce.");
  const timestamp = new Date().toISOString();
  const status = action === "undo" ? definition.restored : "deleted";
  let query = supabase.from(type);
  query =
    action === "delete"
      ? query.delete()
      : query.update({
          status: action === "restore" ? definition.restored : "deleted",
          updated_at: timestamp,
          ...(type === "tasks" && action === "restore"
            ? { completed_at: null }
            : {}),
        });
  query = query
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .eq("status", status);
  if (action === "undo") {
    if (!restoredAt) throw new Error("Chybí čas obnovení.");
    query = query.eq("updated_at", restoredAt);
  }
  const { data, error } = await query.select("id,updated_at").single();
  if (error || data?.id !== id)
    throw error || new Error("Zápis se nepodařilo ověřit.");
  return { ok: true, restoredAt: data.updated_at || timestamp };
}
