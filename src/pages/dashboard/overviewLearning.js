import { kindFor } from "../../insights/recommendations.js";
import { dailyProfile, soleMember } from "../../insights/dailyLearning.js";
import { signalProfile } from "../../insights/signalLearning.js";

// Only use visible work and the signed-in user's existing Assistant preferences.
export function overviewLearning({
  app,
  memory,
  plan,
  events,
  today,
  feedback,
}) {
  const space = app.activeWorkspaceId;
  if (
    !space ||
    !app.userId ||
    app.demo ||
    memory.busy ||
    memory.notice ||
    !memory.learning?.enabled
  )
    return null;
  const projects = app.projects.filter(
    (p) => p.status === "active" && (!p.workspaceId || p.workspaceId === space),
  );
  const active = new Set(projects.map((p) => p.id));
  const tasks = app.tasks.filter(
    (t) =>
      t.workspaceId === space &&
      t.status !== "deleted" &&
      (!t.projectId || active.has(t.projectId)),
  );
  const rows = [
    ...tasks.map((t) => ({ type: "task", id: t.id })),
    ...projects.map((p) => ({
      type: "project",
      id: p.id,
      title: p.name,
      status: p.status,
    })),
  ];
  const profile = dailyProfile({
    soloUser: soleMember(app),
    learning: memory.learning,
    rows,
    tasks,
    events,
    plan,
    space,
    today,
  });
  const ready = signalProfile(memory.signalChoices, rows, today).find(
    (s) => s.kind === "ready",
  );
  if (
    !profile.hasPattern &&
    !ready.score &&
    !profile.regularlyOutside &&
    !feedback
  )
    return null;
  const byId = new Map(tasks.map((t) => [t.id, t]));
  return (task, unlocked, unlocks) => {
    const original = byId.get(task.id);
    if (!original) return { value: 0 };
    const base = profile.score(original);
    const preference = unlocked ? ready.score : 0;
    const reaction = feedback?.score(
      task.id,
      original.projectId,
      kindFor(task, unlocked, unlocks),
    );
    const reasons = [];
    if (reaction?.value) reasons.push(reaction.reason);
    if (base.value)
      reasons.push(base.reason || "V tomto projektu úkoly častěji odkládáš.");
    if (preference)
      reasons.push(
        preference > 0
          ? "Často přijímáš návrhy na odblokované úkoly."
          : "Návrhy na odblokované úkoly většinou odmítáš.",
      );
    return {
      value: base.value + preference + (reaction?.value || 0),
      reason: reasons.join(" · "),
      outside:
        profile.regularlyOutside &&
        !feedback?.cooled.has(task.id) &&
        original.createdBy === app.userId &&
        (!original.assigneeUserId || original.assigneeUserId === app.userId),
    };
  };
}
