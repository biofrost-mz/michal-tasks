import { supabase } from "../supabase.js";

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
// 3.9 checks each original entry inside the RPC so unrelated edits can coexist.
export async function savePlan(scope, changes, proposalRevision) {
  const { workspace_id, user_id } = identity(scope);
  // null means the preview started without a plan. undefined is an ordinary edit.
  const proposal = proposalRevision !== undefined;
  const { data, error } = await supabase.rpc(proposal ? "accept_schedule_proposal" : "patch_work_plan", {
    ...(proposal ? { p_revision: proposalRevision } : {}),
    p_workspace: workspace_id,
    p_user: user_id,
    p_changes: changes,
  });
  if (error) throw error;
  if (!data?.revision || !data.plan) throw new Error("Chybí potvrzení plánu.");
  return data;
}

export async function fetchPlanHistory(scope) {
  const { data, error } = await supabase.from("work_plan_events")
    .select("id,occurred_at,field,item,old_value,new_value")
    .match(identity(scope)).order("id", { ascending: false }).limit(50);
  if (error) throw error;
  return data;
}
