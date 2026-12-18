// Serverové hledání napříč prostory (rozsah „Všechny prostory“).
// Hledá jen v prostorech, kde je účet členem (workspaceIds z workspace_members),
// a RLS na tabulkách to vynucuje znovu. Výsledky se navíc filtrují na klientu.
import { supabase } from "../supabase.js";
import { searchSpacesWith } from "./searchQuery.js";

export async function searchAllSpaces(query, workspaceIds, { client = supabase, limit = 8 } = {}) {
  return searchSpacesWith(client, query, workspaceIds, { limit });
}
