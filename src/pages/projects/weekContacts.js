import { waitingGroups } from "../tags/relationships.js";

export function weekContacts(rows, entries, workspace) {
  const local = entries.filter((entry) => entry.workspace_id === workspace);
  const groups = waitingGroups(
    rows.map((row) => row.task),
    local,
  );
  const labels = new Map();
  for (const group of groups) {
    for (const task of group.tasks) {
      const name = group.contacts.length === 1 ? group.contacts[0].name : null;
      const label = name
        ? (task.waitingFor?.trim() ? "Ověřit odpověď · " : "Možný kontakt · ") +
          name
        : task.waitingFor?.trim() || "Upřesnit kontakt";
      labels.set(task.id, label);
    }
  }
  return rows.map(({ task, details }) => ({
    task,
    details: [labels.get(task.id), ...details],
  }));
}
