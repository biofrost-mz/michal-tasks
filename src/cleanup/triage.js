// AI třídění (etapa 9): kandidáti a bezpečný převod návrhů AI na úpravy úkolů.
// Doplňuje jen chybějící údaje a jen existující projekty a štítky.
export const PRIORITIES = { high: "Vysoká", medium: "Střední", low: "Nízká" };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function triageCandidates(tasks = []) {
  return tasks.filter((t) => t && t.status !== "done" && t.status !== "deleted" && (!t.projectId || !t.priority)).slice(0, 15);
}

export function missingLabel(t) {
  if (!t.projectId && !t.priority) return "chybí projekt a priorita";
  return !t.projectId ? "chybí projekt" : "chybí priorita";
}

export function triagePayload(candidates, { projects = [], tags = [], todayDate }) {
  return {
    action: "triage_inbox",
    todayDate,
    availableProjects: projects.filter((p) => p.status !== "deleted").map((p) => p.name),
    availableTags: tags.map((tg) => tg.name),
    tasks: candidates.map((t) => ({
      id: t.id,
      title: t.title,
      description: (t.description || "").slice(0, 400),
      dueDate: t.dueDate || "",
      priority: t.priority || "",
      hasProject: Boolean(t.projectId),
    })),
  };
}

export function mapTriage(parsed, candidates, { projects = [], tags = [] }) {
  if (!Array.isArray(parsed)) return null;
  const taskMap = new Map(candidates.map((t) => [t.id, t]));
  const projByName = new Map(projects.filter((p) => p.status !== "deleted").map((p) => [p.name.trim().toLowerCase(), p]));
  const tagByName = new Map(tags.map((tg) => [tg.name.trim().toLowerCase(), tg]));
  const seen = new Set();
  return parsed.map((row) => {
    const orig = taskMap.get(row?.id);
    if (!orig || seen.has(orig.id)) return null;
    seen.add(orig.id);
    const patch = {};
    const changes = [];
    if (!orig.projectId && typeof row?.suggestedProject === "string") {
      const p = projByName.get(row.suggestedProject.trim().toLowerCase());
      if (p) { patch.projectId = p.id; changes.push({ kind: "project", label: p.name }); }
    }
    if (!orig.priority && typeof row?.priority === "string") {
      const prio = row.priority.trim().toLowerCase();
      if (PRIORITIES[prio]) { patch.priority = prio; changes.push({ kind: "priority", label: `Priorita ${PRIORITIES[prio].toLowerCase()}` }); }
    }
    if (!orig.dueDate && typeof row?.dueDate === "string" && DATE_RE.test(row.dueDate.trim())) {
      patch.dueDate = row.dueDate.trim();
      changes.push({ kind: "due", label: `Termín ${patch.dueDate}` });
    }
    if (Array.isArray(row?.suggestedTags)) {
      const existing = Array.isArray(orig.tagIds) ? orig.tagIds : [];
      const added = [];
      for (const raw of row.suggestedTags) {
        const tg = tagByName.get(String(raw || "").trim().toLowerCase());
        if (tg && !existing.includes(tg.id) && !added.some((a) => a.id === tg.id)) added.push(tg);
      }
      if (added.length) {
        patch.tagIds = [...existing, ...added.map((a) => a.id)];
        added.forEach((tg) => changes.push({ kind: "tag", label: `#${tg.name}` }));
      }
    }
    return {
      id: orig.id,
      title: orig.title || "Bez názvu",
      reason: typeof row?.reason === "string" ? row.reason.trim().slice(0, 240) : "",
      patch,
      changes,
      hasChanges: Object.keys(patch).length > 0,
    };
  }).filter(Boolean);
}
