import { useCallback, useEffect, useRef } from "react";
import { uuid4 } from "../../utils.js";
import { runOptimisticMutation } from "../../utils/optimistic.js";
import * as noteService from "../../services/noteService.js";
import { appendFriendlyError } from "../../services/errorMessageService.js";
import { clearNoteDraft, saveNoteDraft } from "../../utils/noteDraftStorage.js";

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj ?? {}, key);
}

const WRITABLE_NOTE_FIELDS = [
  "title",
  "content",
  "primaryProjectId",
  "primaryTaskId",
  "extraProjectIds",
  "extraTaskIds",
  "pinned",
  "status",
  "icon",
  "archived",
  "tags",
];

function sanitizeNotePatch(u) {
  if (!u || typeof u !== "object" || Array.isArray(u)) return {};
  const clean = {};
  for (const field of WRITABLE_NOTE_FIELDS) {
    if (hasOwn(u, field) && u[field] !== undefined) {
      clean[field] = u[field];
    }
  }
  return clean;
}

// Mutace poznámek, vyštěpené z AppContextu. Stav i settery zůstávají v AppContextu.
// Zápisy jedné poznámky běží sériově ve frontě, aby updateNote nikdy nepředběhl
// prvotní insert a aby UI dostalo pravdivý Promise výsledek DB persistence.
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
  const notesRef = useRef(notes);
  notesRef.current = notes;

  const deletedNotesRef = useRef(deletedNotes);
  deletedNotesRef.current = deletedNotes;

  const noteQueueRef = useRef(null);
  if (!noteQueueRef.current) noteQueueRef.current = new Map();

  const persistedMapRef = useRef(null);
  if (!persistedMapRef.current) persistedMapRef.current = new Map();

  const contextEpochRef = useRef(0);
  const prevScopeRef = useRef({ userId, activeWorkspaceId });

  useEffect(() => {
    const prev = prevScopeRef.current;
    if (prev.userId !== userId || prev.activeWorkspaceId !== activeWorkspaceId) {
      contextEpochRef.current += 1;
      noteQueueRef.current.clear();
      persistedMapRef.current.clear();
      prevScopeRef.current = { userId, activeWorkspaceId };
    }
  }, [userId, activeWorkspaceId]);

  const patchLocalNote = useCallback((id, patch) => {
    notesRef.current = notesRef.current.map((n) => (n.id === id ? { ...n, ...patch } : n));
    setNotes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)));
  }, [setNotes]);

  const enqueueNoteWrite = useCallback((noteId, taskFn) => {
    const prevQueue = noteQueueRef.current.get(noteId) ?? Promise.resolve();
    let releaseQueue;
    const nextQueue = new Promise((resolve) => {
      releaseQueue = resolve;
    });
    noteQueueRef.current.set(noteId, nextQueue);

    return (async () => {
      try {
        await prevQueue;
        const isLatestInQueue = () => noteQueueRef.current.get(noteId) === nextQueue;
        return await taskFn(isLatestInQueue);
      } finally {
        releaseQueue();
        if (noteQueueRef.current.get(noteId) === nextQueue) {
          noteQueueRef.current.delete(noteId);
        }
      }
    })();
  }, []);

  const addNote = useCallback((opts = {}) => {
    if (!guardContentEdit()) return null;
    if (userId && !activeWorkspaceId) {
      reportError?.("Poznámku nelze uložit bez aktivního pracovního prostoru");
      return null;
    }

    const now = Date.now();
    const isGuest = !userId;
    const note = {
      id: opts.id || uuid4(),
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
      workspaceId: activeWorkspaceId || null,
      createdAt: now,
      updatedAt: now,
      persisted: isGuest,
      saveError: null,
      lastSavedAt: isGuest ? now : null,
    };

    notesRef.current = [note, ...notesRef.current];
    setNotes((prev) => [note, ...prev]);

    if (isGuest) {
      note.persistPromise = Promise.resolve({ ok: true, id: note.id, savedAt: now });
      return note;
    }

    persistedMapRef.current.set(note.id, false);
    const targetUserId = userId;
    const targetWsId = activeWorkspaceId;
    const contextEpoch = contextEpochRef.current;

    saveNoteDraft(targetUserId, targetWsId, note.id, {
      title: note.title,
      content: note.content,
      updatedAt: now,
    });

    const persistPromise = enqueueNoteWrite(note.id, async (isLatestInQueue) => {
      if (contextEpochRef.current !== contextEpoch) {
        return { ok: false, reason: "context_changed" };
      }
      const latestNote = notesRef.current.find((n) => n.id === note.id) ?? note;
      try {
        await noteService.insertNote(latestNote, targetUserId, targetWsId);
        persistedMapRef.current.set(note.id, true);
        const savedAt = Date.now();
        if (isLatestInQueue()) {
          clearNoteDraft(targetUserId, targetWsId, note.id);
        }
        if (contextEpochRef.current === contextEpoch) {
          patchLocalNote(note.id, { persisted: true, saveError: null, lastSavedAt: savedAt });
        }
        return { ok: true, id: note.id, savedAt };
      } catch (error) {
        const friendly = appendFriendlyError("Poznámku se nepodařilo uložit", error);
        persistedMapRef.current.set(note.id, false);
        const latest = notesRef.current.find((n) => n.id === note.id) ?? latestNote;
        saveNoteDraft(targetUserId, targetWsId, note.id, {
          title: latest.title,
          content: latest.content,
          updatedAt: Date.now(),
        });
        if (contextEpochRef.current === contextEpoch) {
          patchLocalNote(note.id, { persisted: false, saveError: friendly });
          reportError?.(friendly, error);
        }
        return { ok: false, error, message: friendly };
      }
    });

    note.persistPromise = persistPromise;
    return note;
  }, [userId, activeWorkspaceId, setNotes, reportError, guardContentEdit, enqueueNoteWrite, patchLocalNote]);

  const updateNote = useCallback((id, u) => {
    if (!guardContentEdit()) return Promise.resolve({ ok: false, reason: "forbidden" });
    const current = notesRef.current.find((n) => n.id === id) ?? null;
    if (!current) return Promise.resolve({ ok: false, reason: "not_found" });

    const cleanU = sanitizeNotePatch(u);
    if (Object.keys(cleanU).length === 0) return Promise.resolve({ ok: false, reason: "noop" });

    const now = Date.now();
    const merged = { ...current, ...cleanU, updatedAt: now, saveError: null };
    notesRef.current = notesRef.current.map((n) => (n.id === id ? merged : n));
    setNotes((prev) => prev.map((n) => (n.id === id ? merged : n)));

    if (!userId) {
      patchLocalNote(id, { persisted: true, saveError: null, lastSavedAt: now });
      return Promise.resolve({ ok: true, savedAt: now });
    }

    const targetUserId = userId;
    const targetWsId = activeWorkspaceId;
    const contextEpoch = contextEpochRef.current;

    if (hasOwn(cleanU, "title") || hasOwn(cleanU, "content")) {
      saveNoteDraft(targetUserId, targetWsId, id, {
        title: merged.title,
        content: merged.content,
        updatedAt: now,
      });
    }

    const payload = { updated_at: new Date(now).toISOString() };
    if (hasOwn(cleanU, "title")) payload.title = cleanU.title;
    if (hasOwn(cleanU, "content")) payload.content = cleanU.content;
    if (hasOwn(cleanU, "primaryProjectId")) payload.primary_project_id = cleanU.primaryProjectId;
    if (hasOwn(cleanU, "primaryTaskId")) payload.primary_task_id = cleanU.primaryTaskId;
    if (hasOwn(cleanU, "extraProjectIds")) payload.extra_project_ids = cleanU.extraProjectIds?.length ? cleanU.extraProjectIds : null;
    if (hasOwn(cleanU, "extraTaskIds")) payload.extra_task_ids = cleanU.extraTaskIds?.length ? cleanU.extraTaskIds : null;
    if (hasOwn(cleanU, "pinned")) payload.pinned = cleanU.pinned;
    if (hasOwn(cleanU, "status")) payload.status = cleanU.status;
    if (hasOwn(cleanU, "icon")) payload.icon = cleanU.icon || null;
    if (hasOwn(cleanU, "archived")) payload.archived = cleanU.archived;
    if (hasOwn(cleanU, "tags")) payload.tags = cleanU.tags?.length ? cleanU.tags : null;

    return enqueueNoteWrite(id, async (isLatestInQueue) => {
      if (contextEpochRef.current !== contextEpoch) {
        return { ok: false, reason: "context_changed" };
      }

      const latest = notesRef.current.find((n) => n.id === id) ?? merged;
      const isPersisted = persistedMapRef.current.has(id)
        ? persistedMapRef.current.get(id)
        : current.persisted !== false;

      try {
        if (!isPersisted) {
          await noteService.upsertNoteDB(latest, targetUserId, targetWsId);
          persistedMapRef.current.set(id, true);
        } else {
          await noteService.updateNoteDB(id, payload);
        }

        const savedAt = Date.now();
        if (isLatestInQueue()) {
          clearNoteDraft(targetUserId, targetWsId, id);
        }
        if (contextEpochRef.current === contextEpoch) {
          patchLocalNote(id, { persisted: true, saveError: null, lastSavedAt: savedAt });
        }
        return { ok: true, savedAt };
      } catch (error) {
        const friendly = appendFriendlyError("Poznámku se nepodařilo uložit", error);
        const latestOnError = notesRef.current.find((n) => n.id === id) ?? latest;
        saveNoteDraft(targetUserId, targetWsId, id, {
          title: latestOnError.title,
          content: latestOnError.content,
          updatedAt: Date.now(),
        });
        if (contextEpochRef.current === contextEpoch) {
          // Zachováme rozepsaný text v UI i po selhání, aby uživatel nepřišel o práci a mohl kliknout na Zkusit znovu.
          patchLocalNote(id, { saveError: friendly });
          reportError?.(friendly, error);
        }
        return { ok: false, error, message: friendly };
      }
    });
  }, [userId, activeWorkspaceId, setNotes, reportError, guardContentEdit, enqueueNoteWrite, patchLocalNote]);

  const retryNoteSave = useCallback((id) => {
    const current = notesRef.current.find((n) => n.id === id) ?? null;
    if (!current) return Promise.resolve({ ok: false, reason: "not_found" });
    return updateNote(id, { title: current.title, content: current.content });
  }, [updateNote]);

  const deleteNote = useCallback((id) => {
    if (!guardContentEdit()) return Promise.resolve({ ok: false, reason: "forbidden" });
    const target = notesRef.current.find((n) => n.id === id) ?? null;
    if (!target) return Promise.resolve({ ok: false, reason: "not_found" });

    clearNoteDraft(userId, activeWorkspaceId, id);

    const isPersisted = persistedMapRef.current.has(id)
      ? persistedMapRef.current.get(id)
      : target.persisted !== false;

    if (!userId || !isPersisted) {
      notesRef.current = notesRef.current.filter((n) => n.id !== id);
      setNotes((prev) => prev.filter((n) => n.id !== id));
      persistedMapRef.current.delete(id);
      return Promise.resolve({ ok: true });
    }

    const updated = { ...target, status: "deleted", updatedAt: Date.now() };
    return enqueueNoteWrite(id, () =>
      runOptimisticMutation({
        apply: () => {
          notesRef.current = notesRef.current.filter((n) => n.id !== id);
          setNotes((prev) => prev.filter((n) => n.id !== id));
          setDeletedNotes((prev) => [...prev, updated]);
        },
        persist: () =>
          noteService.updateNoteDB(id, { status: "deleted", updated_at: new Date().toISOString() }),
        rollback: () => {
          notesRef.current = [target, ...notesRef.current];
          setNotes((prev) => [...prev, target]);
          setDeletedNotes((prev) => prev.filter((x) => x.id !== id));
        },
        onError: reportError,
        errorMessage: "Poznámku se nepodařilo přesunout do koše",
      })
    );
  }, [userId, activeWorkspaceId, setNotes, setDeletedNotes, reportError, guardContentEdit, enqueueNoteWrite]);

  const restoreNote = useCallback((id) => {
    if (!guardContentEdit()) return;
    const target = deletedNotesRef.current.find((x) => x.id === id);
    if (!target) return;
    const restored = { ...target, status: "draft", updatedAt: Date.now() };

    runOptimisticMutation({
      apply: () => {
        setDeletedNotes((prev) => prev.filter((x) => x.id !== id));
        notesRef.current = [restored, ...notesRef.current];
        setNotes((prev) => [restored, ...prev]);
      },
      persist: () =>
        noteService.updateNoteDB(id, { status: "draft", updated_at: new Date().toISOString() }),
      rollback: () => {
        setDeletedNotes((prev) => [...prev, target]);
        notesRef.current = notesRef.current.filter((x) => x.id !== id);
        setNotes((prev) => prev.filter((x) => x.id !== id));
      },
      onError: reportError,
      errorMessage: "Poznámku se nepodařilo obnovit",
    });
  }, [setDeletedNotes, setNotes, reportError, guardContentEdit]);

  const hardDeleteNote = useCallback((id) => {
    if (!guardContentEdit()) return;
    const target = deletedNotesRef.current.find((x) => x.id === id);
    clearNoteDraft(userId, activeWorkspaceId, id);
    persistedMapRef.current.delete(id);
    runOptimisticMutation({
      apply: () => setDeletedNotes((prev) => prev.filter((x) => x.id !== id)),
      persist: () => noteService.deleteNoteDB(id),
      rollback: () => { if (target) setDeletedNotes((prev) => [...prev, target]); },
      onError: reportError,
      errorMessage: "Poznámku se nepodařilo permanentně smazat",
    });
  }, [userId, activeWorkspaceId, setDeletedNotes, reportError, guardContentEdit]);

  return { addNote, updateNote, retryNoteSave, deleteNote, restoreNote, hardDeleteNote };
}
