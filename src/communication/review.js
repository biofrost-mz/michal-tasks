// A legacy edit to waiting_for invalidates the previously negotiated date.
export function checkOn(task) {
  const c = task.waitingContext;
  return task.status === "waiting" &&
    c?.summary === task.waitingFor &&
    /^\d{4}-\d{2}-\d{2}$/.test(c?.checkOn)
    ? c.checkOn
    : null;
}
