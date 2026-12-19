// waiting_for remains the readable compatibility field. If an older client
// changes it independently, the unstructured text takes precedence.
export function readWaitingContext(task) {
  const context = task?.waitingContext;
  if (context && context.summary === task.waitingFor && Array.isArray(context.people) && typeof context.reason === "string") {
    return {people: context.people.filter(name => typeof name === "string" && name.trim()), reason: context.reason};
  }
  return {people: [], reason: task?.waitingFor || ""};
}
export function waitingPatch(people, reason) {
  const unique = new Map();
  for(const name of people){const value=name.trim(),key=value.toLocaleLowerCase("cs");if(value&&!unique.has(key))unique.set(key,value);}
  const names=[...unique.values()];
  const detail = reason.trim();
  const summary = names.length && detail ? `${names.join(", ")}: ${detail}` : names.join(", ") || detail;
  return {waitingFor: summary || null, waitingContext: summary ? {people:names,reason:detail,summary} : null};
}
export function formatEstimate(minutes) {
  if (!Number.isInteger(minutes) || minutes<=0) return "Bez odhadu";
  const hours=Math.floor(minutes/60),remaining=minutes%60;
  return [hours?`${hours} h`:"",remaining?`${remaining} min`:""].filter(Boolean).join(" ");
}
export function dueUrgency(task, today, tomorrow) {
  if (!task.dueDate || task.status === "done") return "normal";
  if (task.dueDate < today) return "late";
  if (task.dueDate === today) return "today";
  if (task.dueDate === tomorrow) return "soon";
  return "normal";
}
