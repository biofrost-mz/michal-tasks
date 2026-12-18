// Dotaz serverového hledání bez vazby na konkrétního klienta (aplikace i živé RLS kontroly).
import { ilikePattern } from "../navigation/search.js";

const TABLES = [
  { kind: "task", table: "tasks", column: "title", select: "id,title,status,workspace_id,project_id" },
  { kind: "project", table: "projects", column: "name", select: "id,name,status,workspace_id" },
  { kind: "note", table: "notes", column: "title", select: "id,title,status,archived,workspace_id" },
];

export async function searchSpacesWith(client, query, workspaceIds, { limit = 8 } = {}) {
  const pattern = ilikePattern(query);
  const allowed = new Set((workspaceIds || []).filter(Boolean));
  if (!pattern || allowed.size === 0) return [];
  const ids = [...allowed];
  const results = await Promise.all(TABLES.map(async ({ kind, table, column, select }) => {
    const { data, error } = await client
      .from(table)
      .select(select)
      .in("workspace_id", ids)
      .neq("status", "deleted")
      .ilike(column, pattern)
      .limit(limit);
    if (error) throw error;
    return (data || [])
      .filter((row) => allowed.has(row.workspace_id) && row.status !== "deleted")
      .map((row) => ({
        kind,
        id: row.id,
        workspaceId: row.workspace_id,
        title: row[column] || (kind === "note" ? "Poznámka bez názvu" : "Bez názvu"),
        meta: row.status === "done" ? "hotovo" : row.status === "archived" || row.archived ? "archiv" : "",
        done: row.status === "done" || row.status === "archived" || !!row.archived,
      }));
  }));
  return results.flat();
}
