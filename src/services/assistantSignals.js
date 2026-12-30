import { supabase } from "../supabase.js";
import { fetchAllRows } from "./fetchAllRows.js";

export function readSignals(space, userId) {
  return fetchAllRows(
    () =>
      supabase
        .from("assistant_signals")
        .select("*")
        .eq("workspace_id", space)
        .eq("user_id", userId)
        .order("generated_at", { ascending: false }),
    ["task_id", "kind"],
  );
}

export async function deferSignal(space, userId, s, until) {
  const { error } = await supabase
    .from("assistant_signals")
    .update({ muted_until: until })
    .eq("workspace_id", space)
    .eq("user_id", userId)
    .eq("task_id", s.task_id)
    .eq("kind", s.kind)
    .eq("task_updated_at", s.task_updated_at)
    .select("task_id")
    .single();
  if (error) throw error;
}
