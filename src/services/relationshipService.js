import { supabase } from "../supabase.js";
import { fetchAllRows } from "./fetchAllRows.js";

const columns = ["source_kind", "source_id", "relation", "target_kind", "target_id"];

export function fetchRelationships(space) {
  if (!space) return Promise.resolve([]);
  return fetchAllRows(() => supabase.from("workspace_relationships")
    .select(["workspace_id", ...columns].join(","))
    .eq("workspace_id", space)
    .in("relation", ["belongs_to", "linked_to", "tagged"]), columns);
}
