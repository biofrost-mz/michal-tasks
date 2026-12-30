import { supabase } from "../supabase.js";
import { uuid4 } from "../utils.js";
export async function saveReplies(space, contact, items) {
  const changes = items.map(
    ({ task: t, text, action, who, promised, checkOn }) => ({
      id: t.id,
      status: t.status,
      title: t.title,
      project: t.projectId,
      phases: t.phases,
      waiting: t.waitingFor,
      context: t.waitingContext,
      text: text.trim(),
      action,
      who: action === "promise" ? who.trim() : null,
      promised: action === "promise" ? promised : null,
      checkOn: action === "promise" ? checkOn : null,
    }),
  );
  const { data, error } = await supabase.rpc("record_task_replies", {
    p_space: space,
    p_batch: uuid4(),
    p_contact: contact?.id || null,
    p_changes: changes,
  });
  if (error || data !== items.length) throw error || Error("reply_failed");
}
