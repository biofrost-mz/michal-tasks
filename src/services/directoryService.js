import { supabase } from "../supabase.js";
import { fetchAllRows } from "./fetchAllRows.js";

export async function fetchDirectory(space) {
  const entries = await fetchAllRows(() =>
    supabase.from("directory_entries").select("*").eq("workspace_id", space),
  );
  const links = await fetchAllRows(
    () =>
      supabase
        .from("directory_links")
        .select("entry_id,task_id,note_id,directory_entries(revision)")
        .eq("workspace_id", space),
    ["entry_id", "task_id", "note_id"],
  );
  const byId = new Map(
    entries.map((row) => [row.id, { ...row, tasks: [], notes: [] }]),
  );
  for (const link of links) {
    const row = byId.get(link.entry_id);
    if (!row || row.revision !== link.directory_entries?.revision)
      throw Error("directory_conflict");
    if (link.task_id) row.tasks.push(link.task_id);
    else row.notes.push(link.note_id);
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "cs"));
}

export async function saveDirectory(space, before, next) {
  const { data, error } = await supabase.rpc("save_directory_entry", {
    p_space: space,
    p_id: before?.id || next.id,
    p_revision: before?.revision || null,
    p_entry: next,
  });
  if (error) throw error;
  if (next && !data) throw Error("missing_revision");
  return next ? { ...next, workspace_id: space, revision: data } : null;
}
