import { supabase } from "../supabase.js";

export async function fetchTaskHistory(workspaceId, taskId) {
  const { data, error } = await supabase.from("task_field_events")
    .select("id,occurred_at,field,old_value,new_value")
    .match({ workspace_id: workspaceId, task_id: taskId })
    .order("id", { ascending: false }).limit(50);
  if (error) throw error;
  return data;
}
