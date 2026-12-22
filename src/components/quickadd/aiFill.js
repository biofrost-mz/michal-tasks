// Návrh AI jen doplní, co je prázdné. `before` slouží ke zrušení návrhu.
const isEmpty = (v) => v == null || (Array.isArray(v) ? !v.length : !String(v).trim());

export function fillFromDraft(form, draft) {
  const patch = {}, before = {};
  const put = (field) => { patch[field] = draft[field]; before[field] = form[field]; };
  for (const field of ["title", "projectId", "dueDate", "priority", "tagIds", "description", "subtasks", "collaborators"]) {
    if (isEmpty(form[field]) && !isEmpty(draft[field])) put(field);
  }
  if (form.status === "todo" && draft.status && draft.status !== "todo") {
    put("status");
    if (!isEmpty(draft.waitingFor)) put("waitingFor");
  }
  return { patch, before };
}
