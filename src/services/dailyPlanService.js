export const DAILY_PLAN_NO_DUE_DATE_NOTE = "Termíny úkolů zůstanou beze změny.";

export function resolveDailyPlanTasks(plan, tasks = [], activeWorkspaceId = null) {
  if (!plan || !Array.isArray(tasks) || tasks.length === 0) {
    return {
      mentionedTasks: [],
      topCandidates: [],
      targetsToStar: [],
      alreadyStarredCount: 0,
      ambiguousTitles: [],
    };
  }

  const eligible = tasks.filter((t) => {
    if (!t || !t.id) return false;
    if (t.status === "done" || t.status === "deleted") return false;
    if (activeWorkspaceId && t.workspaceId !== activeWorkspaceId) return false;
    return true;
  });

  const titleCounts = new Map();
  for (const t of eligible) {
    const norm = String(t.title || "").trim().toLowerCase();
    if (norm.length < 3) continue;
    titleCounts.set(norm, (titleCounts.get(norm) || 0) + 1);
  }

  const planLower = plan.toLowerCase();
  const ambiguousTitles = [];
  const seenAmbiguous = new Set();
  const matches = [];

  for (const t of eligible) {
    const norm = String(t.title || "").trim().toLowerCase();
    if (norm.length < 3) continue;
    const pos = planLower.indexOf(norm);
    if (pos < 0) continue;

    if ((titleCounts.get(norm) || 0) > 1) {
      if (!seenAmbiguous.has(norm)) {
        seenAmbiguous.add(norm);
        ambiguousTitles.push(t.title.trim());
      }
      continue;
    }

    matches.push({ task: t, pos });
  }

  matches.sort((a, b) => a.pos - b.pos);

  const mentionedTasks = [];
  const seenIds = new Set();
  for (const item of matches) {
    if (seenIds.has(item.task.id)) continue;
    seenIds.add(item.task.id);
    mentionedTasks.push(item.task);
    if (mentionedTasks.length >= 6) break;
  }

  const topCandidates = mentionedTasks.slice(0, 3);
  const targetsToStar = topCandidates.filter((t) => !t.starred);
  const alreadyStarredCount = topCandidates.length - targetsToStar.length;

  return {
    mentionedTasks,
    topCandidates,
    targetsToStar,
    alreadyStarredCount,
    ambiguousTitles,
  };
}

export async function applyDailyPlanTopTasks({
  targetsToStar = [],
  tasks = [],
  activeWorkspaceId = null,
  canEditContent = false,
  updateTask,
  isStillActive = () => true,
  toast,
}) {
  if (!canEditContent) {
    return { ok: false, reason: "forbidden", updatedIds: [], failedIds: [] };
  }
  if (isStillActive && !isStillActive()) {
    return { ok: false, reason: "stale", updatedIds: [], failedIds: [] };
  }
  if (typeof updateTask !== "function") {
    return { ok: false, reason: "invalid", updatedIds: [], failedIds: [] };
  }

  const taskById = new Map();
  for (const t of tasks) {
    if (t && t.id) taskById.set(t.id, t);
  }

  const validTargets = [];
  const seenTargetIds = new Set();

  for (const candidate of targetsToStar) {
    const id = candidate?.id;
    if (!id || seenTargetIds.has(id)) continue;
    seenTargetIds.add(id);

    const current = taskById.get(id);
    if (!current) continue;
    if (current.status === "done" || current.status === "deleted") continue;
    if (activeWorkspaceId && current.workspaceId !== activeWorkspaceId) continue;
    if (current.starred) continue;

    validTargets.push(current);
  }

  if (validTargets.length === 0) {
    return { ok: true, reason: "noop", updatedIds: [], failedIds: [] };
  }

  const results = await Promise.all(
    validTargets.map(async (target) => {
      if (isStillActive && !isStillActive()) {
        return { id: target.id, ok: false, stale: true };
      }
      const res = await updateTask(target.id, { starred: true }, { silent: true });
      return { id: target.id, ok: Boolean(res?.ok), stale: false };
    }),
  );

  if (isStillActive && !isStillActive()) {
    return {
      ok: false,
      reason: "stale",
      updatedIds: results.filter((r) => r.ok).map((r) => r.id),
      failedIds: results.filter((r) => !r.ok).map((r) => r.id),
    };
  }

  const updatedIds = results.filter((r) => r.ok).map((r) => r.id);
  const failedIds = results.filter((r) => !r.ok).map((r) => r.id);

  if (failedIds.length === 0 && updatedIds.length > 0) {
    toast?.(`Přidáno ${updatedIds.length} mezi Top úkoly ⭐`, "success");
  } else if (updatedIds.length > 0 && failedIds.length > 0) {
    toast?.(
      `Přidáno ${updatedIds.length} z ${validTargets.length} mezi Top úkoly (zbytek se nepodařilo uložit)`,
      "warning",
    );
  }

  return {
    ok: failedIds.length === 0,
    updatedIds,
    failedIds,
  };
}
