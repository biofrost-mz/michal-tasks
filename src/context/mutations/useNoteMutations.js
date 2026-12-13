import { useCallback } from "react";
import { uuid4 } from "../../utils.js";
import { runOptimisticMutation } from "../../utils/optimistic.js";
import * as noteService from "../../services/noteService.js";

// Mutace poznámek, vyštěpené z AppContextu. Stav i settery zůstávají v AppContextu.
export function useNoteMutations({
  notes,
  deletedNotes,
  setNotes,
  setDeletedNotes,
  userId,
  activeWorkspaceId,
  reportError,
  guardContentEdit = () => true,
}) {
  const addNote = useCallback((opts = {}) => {
    if (!guardContentEdit()) return null;
    const note = {
      id: uuid4(),
      title: opts.title || "",
      content: opts.content || "",
      primaryProjectId: opts.primaryProjectId || null,
      primaryTaskId: opts.primaryTaskId || null,
      extraProjectIds: opts.extraProjectIds || [],
      extraTaskIds: opts.extraTaskIds || [],
      pinned: false,
      status: opts.status || "draft",
      icon: opts.icon || null,
      archived: false,
      tags: opts.tags || [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    if (!userId) {
      setNotes((prev) => [note, ...prev]);
      return note;
    }
    runOptimisticMutation({
      apply: () => setNotes((prev) => [note, ...prev]),
      persist: () => noteService.insertNote(note, userId, activeWorkspaceId),
      rollback: () => setNotes((prev) => prev.filter((n) => n.id !== note.id)),
      onError: reportError,
      errorMessage: "Poznámku se nepodařilo uložit",
    });
    return note;
  }, [userId, activeWorkspaceId, setNotes, reportError, guardContentEdit]);

  const updateNote = useCallback((id, u) => {
    if (!guardContentEdit()) return;
    const prevNote = notes.find((n) => n.id === id) ?? null;
    setNotes((prev) =>
      prev.map((n) => (n.id !== id ? n : { ...n, ...u, updatedAt: Date.now() }))
    );
    const payload = { updated_at: new Date().toISOString() };
    if (u.title !== undefined) payload.title = u.title;
    if (u.content !== undefined) payload.content = u.content;
    if (u.primaryProjectId !== undefined) payload.primary_project_id = u.primaryProjectId;
    if (u.primaryTaskId !== undefined) payload.primary_task_id = u.primaryTaskId;
    if (u.extraProjectIds !== undefined) payload.extra_project_ids = u.extraProjectIds?.length ? u.extraProjectIds : null;
    if (u.extraTaskIds !== undefined) payload.extra_task_ids = u.extraTaskIds?.length ? u.extraTaskIds : null;
    if (u.pinned !== undefined) payload.pinned = u.pinned;
    if (u.status !== undefined) payload.status = u.status;
    if (u.icon !== undefined) payload.icon = u.icon || null;
    if (u.archived !== undefined) payload.archived = u.archived;
    if (u.tags !== undefined) payload.tags = u.tags?.length ? u.tags : null;

    runOptimisticMutation({
      persist: () => noteService.updateNoteDB(id, payload),
      rollback: () => { if (prevNote) setNotes((prev) => prev.map((n) => n.id === id ? prevNote : n)); },
      onError: reportError,
      errorMessage: "Poznámku se nepodařilo aktualizovat",
    });
  }, [notes, setNotes, reportError, guardContentEdit]);

  const deleteNote = useCallback((id) => {
    if (!guardContentEdit()) return;
    const target = notes.find((n) => n.id === id) ?? null;
    if (!target) return;
    const updated = { ...target, status: "deleted", updatedAt: Date.now() };

    runOptimisticMutation({
      apply: () => {
        setNotes((prev) => prev.filter((n) => n.id !== id));
        setDeletedNotes((prev) => [...prev, updated]);
      },
      persist: () =>
        noteService.updateNoteDB(id, { status: "deleted", updated_at: new Date().toISOString() }),
      rollback: () => {
        setNotes((prev) => [...prev, target]);
        setDeletedNotes((prev) => prev.filter((x) => x.id !== id));
      },
      onError: reportError,
      errorMessage: "Poznámku se nepodařilo přesunout do koše",
    });
  }, [notes, setNotes, setDeletedNotes, reportError, guardContentEdit]);

  const restoreNote = useCallback((id) => {
    if (!guardContentEdit()) return;
    const target = deletedNotes.find((x) => x.id === id);
    if (!target) return;
    const restored = { ...target, status: "draft", updatedAt: Date.now() };

    runOptimisticMutation({
      apply: () => {
        setDeletedNotes((prev) => prev.filter((x) => x.id !== id));
        setNotes((prev) => [restored, ...prev]);
      },
      persist: () =>
        noteService.updateNoteDB(id, { status: "draft", updated_at: new Date().toISOString() }),
      rollback: () => {
        setDeletedNotes((prev) => [...prev, target]);
        setNotes((prev) => prev.filter((x) => x.id !== id));
      },
      onError: reportError,
      errorMessage: "Poznámku se nepodařilo obnovit",
    });
  }, [deletedNotes, setDeletedNotes, setNotes, reportError, guardContentEdit]);

  const hardDeleteNote = useCallback((id) => {
    if (!guardContentEdit()) return;
    const target = deletedNotes.find((x) => x.id === id);
    runOptimisticMutation({
      apply: () => setDeletedNotes((prev) => prev.filter((x) => x.id !== id)),
      persist: () => noteService.deleteNoteDB(id),
      rollback: () => { if (target) setDeletedNotes((prev) => [...prev, target]); },
      onError: reportError,
      errorMessage: "Poznámku se nepodařilo permanentně smazat",
    });
  }, [deletedNotes, setDeletedNotes, reportError, guardContentEdit]);

  return { addNote, updateNote, deleteNote, restoreNote, hardDeleteNote };
}
