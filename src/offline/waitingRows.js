// Čekající změny srozumitelně: jeden řádek na položku.
export function waitingRows({ unsavedTasks, waitingChanges, tasks, quickTodos }) {
  const rows = new Map(unsavedTasks.map((t) => [t.id, { id: t.id, title: t.title || "Bez názvu", what: "Nové", isNewTask: true }]));
  for (const { table, type, id, view = {} } of waitingChanges) {
    const isTask = table === "tasks";
    const saved = (isTask ? tasks : quickTodos).find((row) => row.id === id);
    const what = type === "insert" ? "Nové"
      : type === "delete" || view.status === "deleted" ? "Smazáno"
        : view.status === "done" || view.done ? "Hotovo" : "Upraveno";
    const known = rows.get(id);
    if (known) {
      if (known.what === "Upraveno") known.what = what;
      continue;
    }
    const title = isTask ? saved?.title || view.title || "Úkol" : view.text || saved?.text || "Položka seznamu";
    rows.set(id, { id, title, what, isNewTask: false });
  }
  return [...rows.values()];
}

export function waitingLabel(rows) {
  const n = rows.length;
  const words = rows.every((r) => r.isNewTask) ? ["úkol čeká", "úkoly čekají", "úkolů čeká"] : ["změna čeká", "změny čekají", "změn čeká"];
  return `${n} ${words[n === 1 ? 0 : n < 5 ? 1 : 2]}`;
}
