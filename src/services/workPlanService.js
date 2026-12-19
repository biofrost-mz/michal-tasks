import { supabase } from "../supabase.js";
import { uuid4 } from "../utils.js";

function identity({ userId, activeWorkspaceId }) {
  if (!userId || !activeWorkspaceId)
    throw new Error("Chybí účet nebo pracovní prostor.");
  return { user_id: userId, workspace_id: activeWorkspaceId };
}
export async function fetchPlan(scope) {
  const { data, error } = await supabase
    .from("personal_work_plans")
    .select("revision,plan")
    .match(identity(scope))
    .maybeSingle();
  if (error) throw error;
  return data || { revision: null, plan: {} };
}
// Compare revisions to avoid overwriting a newer plan from another device.
export async function savePlan(scope, previous, plan) {
  const owner = identity(scope),
    revision = uuid4();
  const table = supabase.from("personal_work_plans");
  const query = previous
    ? table.update({ plan, revision }).match(owner).eq("revision", previous)
    : table.insert({ ...owner, plan, revision });
  const { data, error } = await query.select("revision").maybeSingle();
  if (error) throw error;
  if (data?.revision !== revision) throw new Error("Plán se mezitím změnil.");
  return { plan, revision };
}
