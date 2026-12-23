import { supabase } from "../supabase.js";
import { uuid4 } from "../utils.js";

export async function fetchUserPreferences(userId, workspaceId) {
  const { data, error } = await supabase
    .from("user_preferences")
    .select("key,value,revision")
    .eq("user_id", userId)
    .or(`workspace_id.is.null,workspace_id.eq.${workspaceId}`);
  if (error) throw error;
  return data ?? [];
}

/** Vrátí novou revizi, nebo null, když nastavení mezitím změnilo jiné zařízení. */
export async function saveUserPreference(userId, { key, workspaceId, value }, previous) {
  const revision = uuid4();
  const table = supabase.from("user_preferences");
  const query = previous
    ? table.update({ value, revision }).eq("user_id", userId).eq("key", key).eq("revision", previous)
    : table.insert({ user_id: userId, workspace_id: workspaceId, key, value, revision });
  const { data, error } = await query.select("revision").maybeSingle();
  if (error?.code === "23505") return null;
  if (error) throw error;
  return data?.revision === revision ? revision : null;
}
