import { undoFields } from "./work.js";
// Keep the exact fields we wrote. A later edit must win over the undo button.
export async function change(app, task, makePatch, toast, title) {
  let before, after;
  const saved = await app.updateTask(
    task.id,
    (current) => {
      if (current.workspaceId !== task.workspaceId) return {};
      before = current;
      after = makePatch(current);
      return after;
    },
    { silent: true },
  );
  if (!saved?.ok) {
    toast(
      "Změnu se nepodařilo uložit. Zkontroluj aktuální stav úkolu.",
      "error",
    );
    return false;
  }
  if (saved.data?.queued) {
    toast("Změna čeká na odeslání.", "info");
    return true;
  }
  const undo = () =>
    app.updateTask(
      task.id,
      (current) =>
        current.workspaceId === task.workspaceId
          ? undoFields(before, after, current)
          : {},
      { silent: true },
    );
  toast({ title, action: { label: "Vrátit", run: undo } }, "success");
  return true;
}
