import { supabase } from "../supabase.js";
import { fetchAllRows } from "./fetchAllRows.js";

export function readEdges(space) {
  return fetchAllRows(
    () =>
      supabase
        .from("task_dependencies")
        .select("task_id,prerequisite_id")
        .eq("workspace_id", space),
    ["task_id", "prerequisite_id"],
  );
}

export async function writeEdge(space, task, prior, remove) {
  const edge = { workspace_id: space, task_id: task, prerequisite_id: prior };
  const table = supabase.from("task_dependencies");
  const { error } = await (
    remove ? table.delete().match(edge) : table.insert(edge)
  )
    .select("task_id")
    .single();
  if (error) throw error;
  window.dispatchEvent(new Event("zentero:edges"));
}
