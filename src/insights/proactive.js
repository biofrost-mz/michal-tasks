import { getPragueDateKey } from "../services/taskStatsService.js";
export function proactiveIdeas(
  signals,
  rows,
  entries,
  workspace,
  user,
  follow,
  now = Date.now(),
) {
  const context = new Map(rows.map((r) => [r.key, r]));
  const open = new Set(
    rows
      .filter((r) => r.type === "task" && r.status !== "done")
      .flatMap((r) => r.projects),
  );
  const groups = new Map();
  for (const s of signals) {
    if (
      s.workspace_id !== workspace ||
      s.user_id !== user ||
      s.muted_until === "infinity" ||
      Date.parse(s.muted_until) > now
    )
      continue;
    const task = context.get("task/" + s.task_id);
    if (!task || task.updated !== Date.parse(s.task_updated_at)) continue;
    const project = context.get("project/" + task.projects[0]);
    let title, reason, query, related;
    if (s.kind === "waiting" && follow && task.status === "waiting") {
      if (task.checkOn && task.checkOn > getPragueDateKey(now)) continue;
      const contacts = entries.filter(
        (e) => e.workspace_id === workspace && e.tasks.includes(task.id),
      );
      if (contacts.length === 1)
        related = context.get("contact/" + contacts[0].id);
      title = related?.title || task.title;
      reason = task.checkOn ? "Je čas ověřit slíbenou odpověď" : "Čekáš alespoň týden beze změny";
      query =
        "Připrav jeden stručný e-mail s dotazem na stav vybraných úkolů. Nevymýšlej termíny.";
    } else if (
      s.kind === "next" &&
      task.status === "done" &&
      project &&
      !open.has(project.id)
    ) {
      related = project;
      title = project.title;
      reason = "Po dokončení úkolu už projekt nemá další krok";
      query =
        "Navrhni jeden konkrétní další krok projektu, případně vysvětli, proč ho můžu uzavřít.";
    } else if (s.kind === "ready" && task.status === "todo" && task.unlocked) {
      title = task.title;
      reason = "Všechny předchozí úkoly jsou hotové";
      query =
        "Jak mám začít s odblokovaným úkolem? Navrhni první konkrétní krok.";
    } else continue;
    const id = s.kind + "/" + (related?.key || task.key);
    if (!groups.has(id))
      groups.set(id, {
        id,
        title,
        reason,
        query,
        related,
        tasks: [],
        signals: [],
      });
    const group = groups.get(id);
    if (group.tasks.length < 3) {
      group.tasks.push(task);
      group.signals.push(s);
    }
  }
  return [...groups.values()];
}
