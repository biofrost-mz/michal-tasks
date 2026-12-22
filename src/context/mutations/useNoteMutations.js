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

const CONFLICT_MESSAGE = "Tuto poznámku mezitím upravilo jiné zařízení. Tvoje verze zůstala v tomto zařízení.";

function draftOf(note, updatedAt, baseRevision) {
  return {
    title: note.title,
    content: note.content,
    status: note.status,
    icon: note.icon,
    tags: note.tags,
    primaryProjectId: note.primaryProjectId,
    primaryTaskId: note.primaryTaskId,
    extraProjectIds: note.extraProjectIds,
    extraTaskIds: note.extraTaskIds,
    updatedAt,
    baseRevision,
  };
}

function serverTextOf(row, note) {
  return row?.updated_at ? { revision: row.updated_at, title: note.title || "", content: note.content || "" } : null;
}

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

  // Oddělené verze pro název (title) a obsah (content), aby uložení samotného
  // názvu ani dílčí mutace (pinned/icon) neodstranily neuložený koncept s obsahem.
  const titleDirtyVerRef = useRef(null);
  if (!titleDirtyVerRef.current) titleDirtyVerRef.current = new Map();

  const titleSavedVerRef = useRef(null);
  if (!titleSavedVerRef.current) titleSavedVerRef.current = new Map();

  const contentDirtyVerRef = useRef(null);
  if (!contentDirtyVerRef.current) contentDirtyVerRef.current = new Map();

  const contentSavedVerRef = useRef(null);
  if (!contentSavedVerRef.current) contentSavedVerRef.current = new Map();

  const deletedNoteIdsRef = useRef(null);
  if (!deletedNoteIdsRef.current) deletedNoteIdsRef.current = new Set();

  // Vlastní zápisy na sebe navazují: verze, ze které úprava vyšla → stav po našem uložení.
  // Díky tomu se rychlá uložení z jednoho editoru neberou jako změna z jiného zařízení.
  const successorRef = useRef(null);
  if (!successorRef.current) successorRef.current = new Map();

  const resolveBase = useCallback((id, base) => {
    const seen = new Set();
    let result = base ?? null;
    let key = `${id}:${result?.revision ?? ""}`;
    while (successorRef.current.has(key) && !seen.has(key)) {
      seen.add(key);
      result = successorRef.current.get(key);
      key = `${id}:${result.revision}`;
    }
    return result;
  }, []);

  const linkBase = useCallback((id, from, next) => {
    if (next?.revision && next.revision !== from?.revision) {
      successorRef.current.set(`${id}:${from?.revision ?? ""}`, next);
    }
  }, []);

  const contextEpochRef = useRef(0);
  const prevScopeRef = useRef({ userId, activeWorkspaceId });

  useEffect(() => {
    const prev = prevScopeRef.current;
    if (prev.userId !== userId || prev.activeWorkspaceId !== activeWorkspaceId) {
      contextEpochRef.current += 1;
      noteQueueRef.current.clear();
      persistedMapRef.current.clear();
      titleDirtyVerRef.current.clear();
      titleSavedVerRef.current.clear();
      contentDirtyVerRef.current.clear();
      contentSavedVerRef.current.clear();
      deletedNoteIdsRef.current.clear();
      successorRef.current.clear();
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
      hasUnsavedContent: false,
      localDraftSaved: true,
      saveError: null,
      lastSavedAt: isGuest ? now : null,
    };

    notesRef.current = [note, ...notesRef.current];
    setNotes((prev) => [note, ...prev]);

    if (isGuest) {
      note.persistPromise = Promise.resolve({ ok: true, id: note.id, savedAt: now });
      return note;
    }

    deletedNoteIdsRef.current.delete(note.id);
    persistedMapRef.current.set(note.id, false);
    titleDirtyVerRef.current.set(note.id, 1);
    titleSavedVerRef.current.set(note.id, 0);
    contentDirtyVerRef.current.set(note.id, 1);
    contentSavedVerRef.current.set(note.id, 0);
    const targetUserId = userId;
    const targetWsId = activeWorkspaceId;
    const contextEpoch = contextEpochRef.current;

    const initialDraftSaved = saveNoteDraft(targetUserId, targetWsId, note.id, draftOf(note, now));
    if (!initialDraftSaved) {
      note.localDraftSaved = false;
      patchLocalNote(note.id, { localDraftSaved: false });
    }

    const persistPromise = enqueueNoteWrite(note.id, async () => {
      if (contextEpochRef.current !== contextEpoch) {
        return { ok: false, reason: "context_changed" };
      }
      if (deletedNoteIdsRef.current.has(note.id)) {
        return { ok: false, reason: "deleted" };
      }
      const latestNote = notesRef.current.find((n) => n.id === note.id) ?? note;
      const flushedTitleVer = titleDirtyVerRef.current.get(note.id) ?? 1;
      const flushedContentVer = contentDirtyVerRef.current.get(note.id) ?? 1;
      try {
        const row = await noteService.insertNote(latestNote, targetUserId, targetWsId);
        const base = serverTextOf(row, latestNote);
        linkBase(note.id, null, base);
        persistedMapRef.current.set(note.id, true);
        if (deletedNoteIdsRef.current.has(note.id)) {
          return { ok: true, id: note.id, deletedInFlight: true };
        }
        const savedAt = Date.now();
        const prevTitleSaved = titleSavedVerRef.current.get(note.id) ?? 0;
        const nextTitleSaved = Math.max(prevTitleSaved, flushedTitleVer);
        titleSavedVerRef.current.set(note.id, nextTitleSaved);

        const prevContentSaved = contentSavedVerRef.current.get(note.id) ?? 0;
        const nextContentSaved = Math.max(prevContentSaved, flushedContentVer);
        contentSavedVerRef.current.set(note.id, nextContentSaved);

        const stillHasUnsavedContent =
          (titleDirtyVerRef.current.get(note.id) ?? 0) > nextTitleSaved
          || (contentDirtyVerRef.current.get(note.id) ?? 0) > nextContentSaved;

        if (!stillHasUnsavedContent) {
          clearNoteDraft(targetUserId, targetWsId, note.id);
        }
        if (contextEpochRef.current === contextEpoch) {
          patchLocalNote(note.id, {
            persisted: true,
            ...(base ? { server: base } : {}),
            hasUnsavedContent: stillHasUnsavedContent,
            localDraftSaved: true,
            saveError: null,
            ...(stillHasUnsavedContent ? {} : { lastSavedAt: savedAt }),
          });
        }
        return { ok: true, id: note.id, savedAt, contentDirty: stillHasUnsavedContent };
      } catch (error) {
        if (deletedNoteIdsRef.current.has(note.id)) {
          return { ok: false, reason: "deleted", error };
        }
        const friendly = appendFriendlyError("Poznámku se nepodařilo uložit", error);
        persistedMapRef.current.set(note.id, false);
        const latest = notesRef.current.find((n) => n.id === note.id) ?? latestNote;
        const draftSaved = saveNoteDraft(targetUserId, targetWsId, note.id, draftOf(latest, Date.now()));
        if (contextEpochRef.current === contextEpoch) {
          patchLocalNote(note.id, {
            persisted: false,
            hasUnsavedContent: true,
            localDraftSaved: draftSaved,
            saveError: friendly,
          });
          reportError?.(friendly, error);
        }
        return { ok: false, error, message: friendly, localDraftSaved: draftSaved };
      }
    });

    note.persistPromise = persistPromise;
    return note;
  }, [userId, activeWorkspaceId, setNotes, reportError, guardContentEdit, enqueueNoteWrite, patchLocalNote, linkBase]);

  // `options.base` je text a verze, ze kterých editor vyšel; jinak poslední známý stav serveru.
  const updateNote = useCallback((id, u, options = {}) => {
    if (!guardContentEdit()) return Promise.resolve({ ok: false, reason: "forbidden" });
    const current = notesRef.current.find((n) => n.id === id) ?? null;
    if (!current || deletedNoteIdsRef.current.has(id)) return Promise.resolve({ ok: false, reason: "not_found" });

    const cleanU = sanitizeNotePatch(u);
    if (Object.keys(cleanU).length === 0) return Promise.resolve({ ok: false, reason: "noop" });

    const base = options.base ?? current.server ?? null;
    const now = Date.now();
    const hasTitle = hasOwn(cleanU, "title");
    const hasContent = hasOwn(cleanU, "content");
    const hasContentFields = hasTitle || hasContent;

    const nextTitleDirtyVer = hasTitle
      ? (titleDirtyVerRef.current.get(id) ?? 0) + 1
      : (titleDirtyVerRef.current.get(id) ?? 0);
    if (hasTitle) {
      titleDirtyVerRef.current.set(id, nextTitleDirtyVer);
    }

    const nextContentDirtyVer = hasContent
      ? (contentDirtyVerRef.current.get(id) ?? 0) + 1
      : (contentDirtyVerRef.current.get(id) ?? 0);
    if (hasContent) {
      contentDirtyVerRef.current.set(id, nextContentDirtyVer);
    }

    const hasUnsavedTitleNow = (titleDirtyVerRef.current.get(id) ?? 0) > (titleSavedVerRef.current.get(id) ?? 0);
    const hasUnsavedBodyNow = (contentDirtyVerRef.current.get(id) ?? 0) > (contentSavedVerRef.current.get(id) ?? 0);
    const preserveUnsaved = hasUnsavedTitleNow || hasUnsavedBodyNow;

    // Pokud selhal obsah a uživatel změní jen název (nebo naopak), neztratíme saveError druhého pole.
    const shouldKeepExistingError =
      (hasTitle && !hasContent && hasUnsavedBodyNow)
      || (hasContent && !hasTitle && hasUnsavedTitleNow)
      || !hasContentFields;

    const merged = {
      ...current,
      ...cleanU,
      updatedAt: now,
      hasUnsavedContent: hasContentFields ? true : Boolean(current.hasUnsavedContent || preserveUnsaved),
      saveError: shouldKeepExistingError ? current.saveError : null,
    };
    notesRef.current = notesRef.current.map((n) => (n.id === id ? merged : n));
    setNotes((prev) => prev.map((n) => (n.id === id ? merged : n)));

    if (!userId) {
      if (hasTitle) titleSavedVerRef.current.set(id, nextTitleDirtyVer);
      if (hasContent) contentSavedVerRef.current.set(id, nextContentDirtyVer);
      patchLocalNote(id, { persisted: true, hasUnsavedContent: false, saveError: null, lastSavedAt: now });
      return Promise.resolve({ ok: true, savedAt: now });
    }

    const targetUserId = userId;
    const targetWsId = activeWorkspaceId;
    const contextEpoch = contextEpochRef.current;

    let draftSaved = merged.localDraftSaved !== false;
    if (hasContentFields) {
      draftSaved = saveNoteDraft(targetUserId, targetWsId, id, draftOf(merged, now, resolveBase(id, base)?.revision));
      if (!draftSaved) {
        patchLocalNote(id, { localDraftSaved: false });
      }
    }

    // Do rozhodnutí o střetu se text ukládá jen do zařízení.
    if (hasContentFields && current.conflict) {
      patchLocalNote(id, { saveError: CONFLICT_MESSAGE });
      return Promise.resolve({ ok: false, reason: "conflict", message: CONFLICT_MESSAGE, localDraftSaved: draftSaved });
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

    return enqueueNoteWrite(id, async () => {
      if (contextEpochRef.current !== contextEpoch) {
        return { ok: false, reason: "context_changed" };
      }
      if (deletedNoteIdsRef.current.has(id)) {
        return { ok: false, reason: "deleted" };
      }

      const latest = notesRef.current.find((n) => n.id === id) ?? merged;
      const isPersisted = persistedMapRef.current.has(id)
        ? persistedMapRef.current.get(id)
        : current.persisted !== false;

      // Při upsertu neperzistovaného řádku zapíšeme nejnovější stav z `latest`, u update jen změněná textová pole.
      const flushedTitleVer = !isPersisted
        ? (titleDirtyVerRef.current.get(id) ?? 0)
        : (hasTitle ? nextTitleDirtyVer : null);
      const flushedContentVer = !isPersisted
        ? (contentDirtyVerRef.current.get(id) ?? 0)
        : (hasContent ? nextContentDirtyVer : null);

      try {
        const from = resolveBase(id, base);
        let saved;
        if (!isPersisted) {
          const row = await noteService.upsertNoteDB(latest, targetUserId, targetWsId);
          persistedMapRef.current.set(id, true);
          const server = serverTextOf(row, latest);
          saved = { server, base: server };
        } else {
          saved = await noteService.saveNoteDB(id, payload, from);
        }
        linkBase(id, from, saved.base);

        if (deletedNoteIdsRef.current.has(id)) {
          return { ok: true, deletedInFlight: true };
        }

        const savedAt = Date.now();
        if (flushedTitleVer !== null) {
          const prevTitleSaved = titleSavedVerRef.current.get(id) ?? 0;
          titleSavedVerRef.current.set(id, Math.max(prevTitleSaved, flushedTitleVer));
        }
        if (flushedContentVer !== null) {
          const prevContentSaved = contentSavedVerRef.current.get(id) ?? 0;
          contentSavedVerRef.current.set(id, Math.max(prevContentSaved, flushedContentVer));
        }

        const stillHasUnsavedTitle =
          (titleDirtyVerRef.current.get(id) ?? 0) > (titleSavedVerRef.current.get(id) ?? 0);
        const stillHasUnsavedBody =
          (contentDirtyVerRef.current.get(id) ?? 0) > (contentSavedVerRef.current.get(id) ?? 0);
        const stillHasUnsavedContent = stillHasUnsavedTitle || stillHasUnsavedBody;

        const latestAfterSave = notesRef.current.find((n) => n.id === id);
        if (!stillHasUnsavedContent) {
          clearNoteDraft(targetUserId, targetWsId, id);
        } else if (latestAfterSave && saved.base) {
          saveNoteDraft(targetUserId, targetWsId, id, draftOf(latestAfterSave, Date.now(), saved.base.revision));
        }

        if (contextEpochRef.current === contextEpoch) {
          patchLocalNote(id, {
            persisted: true,
            // Bez rozepsaného textu převezmeme i to, co mezitím změnilo jiné zařízení.
            ...(saved.server && !stillHasUnsavedContent
              ? { title: saved.server.title, content: saved.server.content, server: saved.server }
              : {}),
            hasUnsavedContent: stillHasUnsavedContent,
            localDraftSaved: stillHasUnsavedContent ? draftSaved : true,
            saveError: stillHasUnsavedContent ? (latestAfterSave?.saveError || "Část poznámky stále čeká na uložení") : null,
            ...(stillHasUnsavedContent ? {} : { lastSavedAt: savedAt }),
          });
        }
        return { ok: true, savedAt, base: saved.base, contentDirty: stillHasUnsavedContent };
      } catch (error) {
        if (deletedNoteIdsRef.current.has(id)) {
          return { ok: false, reason: "deleted", error };
        }
        const isConflict = error?.code === "NOTE_CONFLICT";
        const friendly = isConflict ? CONFLICT_MESSAGE : appendFriendlyError("Poznámku se nepodařilo uložit", error);
        const latestOnError = notesRef.current.find((n) => n.id === id) ?? latest;
        const fallbackDraftSaved = saveNoteDraft(targetUserId, targetWsId, id, draftOf(latestOnError, Date.now(), resolveBase(id, base)?.revision));
        const dirtyAfterErr =
          (titleDirtyVerRef.current.get(id) ?? 0) > (titleSavedVerRef.current.get(id) ?? 0)
          || (contentDirtyVerRef.current.get(id) ?? 0) > (contentSavedVerRef.current.get(id) ?? 0);
        if (contextEpochRef.current === contextEpoch) {
          // Zachováme rozepsaný text v UI i po selhání, aby uživatel nepřišel o práci a mohl kliknout na Zkusit znovu.
          patchLocalNote(id, {
            hasUnsavedContent: dirtyAfterErr || hasContentFields,
            localDraftSaved: fallbackDraftSaved,
            saveError: friendly,
            ...(isConflict ? { conflict: error.server } : {}),
          });
          // Uložení, která už čekala ve frontě, stejný střet nehlásí znovu.
          if (!isConflict) reportError?.(friendly, error);
          else if (!latestOnError.conflict) reportError?.(friendly);
        }
        return { ok: false, ...(isConflict ? { reason: "conflict" } : {}), error, message: friendly, localDraftSaved: fallbackDraftSaved };
      }
    });
  }, [userId, activeWorkspaceId, setNotes, reportError, guardContentEdit, enqueueNoteWrite, patchLocalNote, resolveBase, linkBase]);

  const restoreOrphanNoteDraft = useCallback((draft) => {
    if (!guardContentEdit()) return null;
    if (!draft?.id) return null;
    const existing = notesRef.current.find((n) => n.id === draft.id);
    if (existing) return existing;
    if (deletedNotesRef.current.some((n) => n.id === draft.id)) return null;

    const now = draft.updatedAt || Date.now();
    const note = {
      id: draft.id,
      title: draft.title || "",
      content: draft.content || "",
      primaryProjectId: draft.primaryProjectId || null,
      primaryTaskId: draft.primaryTaskId || null,
      extraProjectIds: Array.isArray(draft.extraProjectIds) ? draft.extraProjectIds : [],
      extraTaskIds: Array.isArray(draft.extraTaskIds) ? draft.extraTaskIds : [],
      pinned: false,
      status: draft.status || "draft",
      icon: draft.icon || null,
      archived: false,
      tags: Array.isArray(draft.tags) ? draft.tags : [],
      workspaceId: activeWorkspaceId || null,
      createdAt: now,
      updatedAt: now,
      persisted: false,
      hasUnsavedContent: true,
      localDraftSaved: true,
      saveError: null,
      lastSavedAt: null,
    };

    deletedNoteIdsRef.current.delete(note.id);
    persistedMapRef.current.set(note.id, false);
    titleDirtyVerRef.current.set(note.id, 1);
    titleSavedVerRef.current.set(note.id, 0);
    contentDirtyVerRef.current.set(note.id, 1);
    contentSavedVerRef.current.set(note.id, 0);
    notesRef.current = [note, ...notesRef.current];
    setNotes((prev) => (prev.some((n) => n.id === note.id) ? prev : [note, ...prev]));
    return note;
  }, [activeWorkspaceId, guardContentEdit, setNotes]);

  const retryNoteSave = useCallback((id) => {
    const current = notesRef.current.find((n) => n.id === id) ?? null;
    if (!current) return Promise.resolve({ ok: false, reason: "not_found" });
    return updateNote(id, { title: current.title, content: current.content });
  }, [updateNote]);

  // Rozhodnutí o střetu dvou zařízení. `mine` je aktuální text z editoru.
  const resolveNoteConflict = useCallback(async (id, choice, mine) => {
    if (!guardContentEdit()) return { ok: false, reason: "forbidden" };
    const current = notesRef.current.find((n) => n.id === id);
    const theirs = current?.conflict;
    if (!theirs) return { ok: false, reason: "not_found" };

    if (choice === "mine") {
      patchLocalNote(id, { conflict: null });
      return updateNote(id, { title: mine.title, content: mine.content }, { base: theirs });
    }

    let copy = null;
    if (choice === "both") {
      copy = addNote({
        ...current,
        id: undefined,
        title: `${mine.title || "Bez názvu"} (moje verze)`,
        content: mine.content,
      });
      if (!copy) return { ok: false, reason: "forbidden" };
    }
    titleSavedVerRef.current.set(id, titleDirtyVerRef.current.get(id) ?? 0);
    contentSavedVerRef.current.set(id, contentDirtyVerRef.current.get(id) ?? 0);
    clearNoteDraft(userId, activeWorkspaceId, id);
    patchLocalNote(id, {
      title: theirs.title,
      content: theirs.content,
      server: theirs,
      conflict: null,
      hasUnsavedContent: false,
      saveError: null,
    });
    // Neuložená kopie má vlastní koncept i hlášku, novější verze už je na serveru.
    if (copy) await copy.persistPromise;
    return { ok: true, copyId: copy?.id ?? null };
  }, [userId, activeWorkspaceId, guardContentEdit, patchLocalNote, updateNote, addNote]);

  const deleteNote = useCallback((id) => {
    if (!guardContentEdit()) return Promise.resolve({ ok: false, reason: "forbidden" });
    const target = notesRef.current.find((n) => n.id === id) ?? null;
    if (!target) return Promise.resolve({ ok: false, reason: "not_found" });

    deletedNoteIdsRef.current.add(id);
    clearNoteDraft(userId, activeWorkspaceId, id);
    titleDirtyVerRef.current.delete(id);
    titleSavedVerRef.current.delete(id);
    contentDirtyVerRef.current.delete(id);
    contentSavedVerRef.current.delete(id);

    const updated = { ...target, status: "deleted", updatedAt: Date.now() };
    const targetUserId = userId;
    const contextEpoch = contextEpochRef.current;

    // Okamžité optimistické odebrání ze seznamu; skutečný stav v DB se vyhodnotí až ve frontě za běžícím insertem.
    notesRef.current = notesRef.current.filter((n) => n.id !== id);
    setNotes((prev) => prev.filter((n) => n.id !== id));
    setDeletedNotes((prev) => (prev.some((x) => x.id === id) ? prev : [...prev, updated]));

    if (!targetUserId) {
      persistedMapRef.current.delete(id);
      return Promise.resolve({ ok: true });
    }

    return enqueueNoteWrite(id, async () => {
      if (contextEpochRef.current !== contextEpoch) {
        return { ok: false, reason: "context_changed" };
      }
      const isPersisted = persistedMapRef.current.has(id)
        ? persistedMapRef.current.get(id)
        : target.persisted !== false;

      if (!isPersisted) {
        persistedMapRef.current.delete(id);
        return { ok: true };
      }

      return runOptimisticMutation({
        apply: () => {},
        persist: () =>
          noteService.updateNoteDB(id, { status: "deleted", updated_at: new Date().toISOString() }),
        rollback: () => {
          deletedNoteIdsRef.current.delete(id);
          notesRef.current = [target, ...notesRef.current];
          setNotes((prev) => (prev.some((x) => x.id === id) ? prev : [...prev, target]));
          setDeletedNotes((prev) => prev.filter((x) => x.id !== id));
        },
        onError: reportError,
        errorMessage: "Poznámku se nepodařilo přesunout do koše",
      });
    });
  }, [userId, activeWorkspaceId, setNotes, setDeletedNotes, reportError, guardContentEdit, enqueueNoteWrite]);

  const restoreNote = useCallback((id) => {
    if (!guardContentEdit()) return;
    const target = deletedNotesRef.current.find((x) => x.id === id);
    if (!target) return;
    deletedNoteIdsRef.current.delete(id);
    const restored = { ...target, status: "draft", updatedAt: Date.now() };

    return runOptimisticMutation({
      apply: () => {
        setDeletedNotes((prev) => prev.filter((x) => x.id !== id));
        notesRef.current = [restored, ...notesRef.current];
        setNotes((prev) => [restored, ...prev]);
      },
      // Ve frontě poznámky: rychlé „Vrátit“ nesmí předběhnout přesun do koše.
      persist: () => enqueueNoteWrite(id, () =>
        noteService.updateNoteDB(id, { status: "draft", updated_at: new Date().toISOString() })),
      rollback: () => {
        setDeletedNotes((prev) => [...prev, target]);
        notesRef.current = notesRef.current.filter((x) => x.id !== id);
        setNotes((prev) => prev.filter((x) => x.id !== id));
      },
      onError: reportError,
      errorMessage: "Poznámku se nepodařilo obnovit",
    });
  }, [setDeletedNotes, setNotes, reportError, guardContentEdit, enqueueNoteWrite]);

  const hardDeleteNote = useCallback((id) => {
    if (!guardContentEdit()) return;
    const target = deletedNotesRef.current.find((x) => x.id === id);
    deletedNoteIdsRef.current.add(id);
    clearNoteDraft(userId, activeWorkspaceId, id);
    titleDirtyVerRef.current.delete(id);
    titleSavedVerRef.current.delete(id);
    contentDirtyVerRef.current.delete(id);
    contentSavedVerRef.current.delete(id);
    persistedMapRef.current.delete(id);
    runOptimisticMutation({
      apply: () => setDeletedNotes((prev) => prev.filter((x) => x.id !== id)),
      persist: () => noteService.deleteNoteDB(id),
      rollback: () => { if (target) setDeletedNotes((prev) => [...prev, target]); },
      onError: reportError,
      errorMessage: "Poznámku se nepodařilo trvale smazat",
    });
  }, [userId, activeWorkspaceId, setDeletedNotes, reportError, guardContentEdit]);

  // Server-confirmed operations from the redesigned trash.
  const acceptTrashNote = useCallback((id, action) => {
    if (action === "restore") deletedNoteIdsRef.current.delete(id);
    else deletedNoteIdsRef.current.add(id);
    if (action === "delete") {
      clearNoteDraft(userId, activeWorkspaceId, id);
      persistedMapRef.current.delete(id);
      titleDirtyVerRef.current.delete(id);
      titleSavedVerRef.current.delete(id);
      contentDirtyVerRef.current.delete(id);
      contentSavedVerRef.current.delete(id);
    }
  }, [userId, activeWorkspaceId]);

  return { addNote, updateNote, retryNoteSave, resolveNoteConflict, restoreOrphanNoteDraft, deleteNote, restoreNote, hardDeleteNote, acceptTrashNote };
}
