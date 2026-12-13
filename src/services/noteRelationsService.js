// Sdílená doménová logika vazeb poznámek na projekty a úkoly.
//
// Pravidlo archivace napříč kontexty:
// - Archivované poznámky (`archived: true`) zůstávají dostupné v `NotesPage` (záložka Archiv),
//   ale v kontextu detailu úkolu, detailu projektu a AI projektového chatu se výchozím směrem
//   nezobrazují (`includeArchived: false`).
// - Smazané poznámky (`status === "deleted"`) se jako aktivní nezobrazují nikdy.

function uniqueIds(list) {
  const seen = new Set();
  const out = [];
  for (const id of list) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function getNoteProjectIds(note) {
  if (!note) return [];
  return uniqueIds([
    note.primaryProjectId || null,
    ...(Array.isArray(note.extraProjectIds) ? note.extraProjectIds : []),
  ]);
}

export function getNoteTaskIds(note) {
  if (!note) return [];
  return uniqueIds([
    note.primaryTaskId || null,
    ...(Array.isArray(note.extraTaskIds) ? note.extraTaskIds : []),
  ]);
}

export function isNoteLinkedToProject(note, projectId) {
  if (!projectId || !note) return false;
  return getNoteProjectIds(note).includes(projectId);
}

export function isNoteLinkedToTask(note, taskId) {
  if (!taskId || !note) return false;
  return getNoteTaskIds(note).includes(taskId);
}

export function isNoteUnlinked(note) {
  return getNoteProjectIds(note).length === 0 && getNoteTaskIds(note).length === 0;
}

export function stripNotePlainText(content = "") {
  return String(content || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function getRelatedNotes(
  notes = [],
  { projectId = null, taskId = null, workspaceId = null, includeArchived = false } = {},
) {
  if (!Array.isArray(notes) || (!projectId && !taskId)) return [];
  const seenIds = new Set();
  const result = [];

  for (const note of notes) {
    if (!note?.id || seenIds.has(note.id)) continue;
    if (note.status === "deleted") continue;
    if (!includeArchived && note.archived) continue;
    if (workspaceId && note.workspaceId != null && note.workspaceId !== workspaceId) continue;

    const matches =
      (projectId && isNoteLinkedToProject(note, projectId))
      || (taskId && isNoteLinkedToTask(note, taskId));
    if (!matches) continue;

    seenIds.add(note.id);
    result.push(note);
  }

  return result;
}

export function prepareProjectChatNotes(
  notes = [],
  { projectId = null, workspaceId = null, includeArchived = false, maxNotes = 20, maxContentChars = 500 } = {},
) {
  if (!Array.isArray(notes)) return [];
  const candidates = projectId
    ? getRelatedNotes(notes, { projectId, workspaceId, includeArchived })
    : notes.filter((note) => {
        if (!note?.id || note.status === "deleted") return false;
        if (!includeArchived && note.archived) return false;
        if (workspaceId && note.workspaceId != null && note.workspaceId !== workspaceId) return false;
        return true;
      });

  const sorted = [...candidates].sort((a, b) => {
    if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
    return (b.updatedAt || 0) - (a.updatedAt || 0);
  });

  return sorted.slice(0, maxNotes).map((n) => ({
    title: n.title || "Bez názvu",
    content: stripNotePlainText(n.content || "").slice(0, maxContentChars),
  }));
}
