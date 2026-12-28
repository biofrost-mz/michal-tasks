import { czechStem } from "../components/quickadd/czechHistory.js";

const scope = (user, space) =>
  "zentero:choices:" + JSON.stringify([user, space]);
const terms = (text) =>
  [
    ...new Set(
      text
        .toLowerCase()
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .match(/[a-z0-9]{2,}/g) || [],
    ),
  ]
    .filter(
      (w) =>
        ![
          "pro",
          "na",
          "od",
          "do",
          "upravit",
          "pripravit",
          "poslat",
          "udelat",
        ].includes(w),
    )
    .map(czechStem)
    .slice(0, 8);
export function readChoices(user, space) {
  try {
    const rows = JSON.parse(localStorage.getItem(scope(user, space)));
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}
// Only store identifiers. Re-read titles, tags and projects so later corrections count.
export function rememberChoice(user, space, task, title) {
  if (!user || !space || !task) return;
  const tokens = terms(title);
  if (!tokens.length) return;
  try {
    localStorage.setItem(
      scope(user, space),
      JSON.stringify(
        [
          { task },
          ...readChoices(user, space).filter((r) => r.task !== task),
        ].slice(0, 120),
      ),
    );
  } catch {
    /* optional local preference */
  }
}
export function learned(index, title) {
  const tokens = terms(title);
  if (!tokens.length) return [];
  const byId = new Map(index.rows.map((r) => [r.task.id, r.task]));
  const rows = (index.choices || [])
    .map((r) => byId.get(r?.task))
    .filter((t) => {
      if (!t) return false;
      const saved = terms(t.title || "");
      return (
        saved.filter((w) => tokens.includes(w)).length >=
        Math.min(2, Math.max(tokens.length, saved.length))
      );
    });
  if (rows.length < 2) return [];
  return rows.slice(0, 5);
}
export function frequent(ids) {
  return ids.find(
    (id) =>
      id && ids.filter((x) => x === id).length >= Math.max(2, ids.length * 0.6),
  );
}

// Corrections only count after a confirmed write. Read the resulting assignment
// from the live task, so deleting or moving it also changes future suggestions.
export function rememberCorrection(user, space, task, patch, result) {
  if (!result?.ok || result.data?.queued || !task?.id || !user || !space)
    return;
  const changedProject =
    Object.hasOwn(patch, "projectId") && patch.projectId !== task.projectId;
  const removed = Array.isArray(patch.tagIds)
    ? (task.tagIds || []).filter((t) => !patch.tagIds.includes(t))
    : [];
  if (
    !changedProject &&
    !removed.length &&
    !patch.tagIds?.some((t) => !task.tagIds?.includes(t))
  )
    return;
  const previous = readChoices(user, space);
  const old = previous.find((r) => r?.task === task.id);
  const row = {
    task: task.id,
    project: changedProject || !!old?.project,
    tags: !!patch.tagIds || !!old?.tags,
    removed: [...new Set([...(old?.removed || []), ...removed])].filter(
      (t) => !(patch.tagIds || task.tagIds || []).includes(t),
    ),
  };
  try {
    localStorage.setItem(
      scope(user, space),
      JSON.stringify(
        [row, ...previous.filter((r) => r?.task !== task.id)].slice(0, 120),
      ),
    );
  } catch {
    /* optional */
  }
}

export function corrections(index, title, field) {
  const choices = (index.choices || []).filter((r) => r?.[field] === true);
  const matching = learned(
    { ...index, rows: index.rows.filter((r) => r.meanings !== null), choices },
    title,
  );
  return matching.map((task) => ({
    task,
    removed: choices.find((r) => r.task === task.id).removed || [],
  }));
}
