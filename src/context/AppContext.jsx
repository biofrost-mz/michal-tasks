import { TagMarks, useWorkspaceMarks } from "../pages/tags/useTagMarks.js";
import { useOutbox } from "../offline/useOutbox.js";
import { usePreferenceSync } from "../sync/usePreferenceSync.js";
import { useProjectIconUpload } from "../sync/projectIcons.js";
import { useSnapshotSaver } from "../boot/useSnapshotSaver.js";
import React, {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
  createContext,
  useContext,
} from "react";

import { supabase } from "../supabase.js";
import { useUiPreferences } from "./useUiPreferences.js";
import { ACCENT_THEMES } from "./appearance.js";
import theme from "../theme.js";
import { setGlobalProjects } from "../utils.js";
import {
  createTaskMutationTracker,
  resetTaskMutationTracker,
} from "../utils/taskMutationTracker.js";
import { useQuickTodoMutations } from "./mutations/useQuickTodoMutations.js";
import { writeTrash, trashTypes } from "../services/trashService.js";
import { useTagMutations } from "./mutations/useTagMutations.js";
import { useProjectMutations } from "./mutations/useProjectMutations.js";
import { useNoteMutations } from "./mutations/useNoteMutations.js";
import { useTaskMutations } from "./mutations/useTaskMutations.js";
import { useRealtimeSync } from "./mutations/useRealtimeSync.js";
import { useWorkspaceBootstrap } from "./mutations/useWorkspaceBootstrap.js";
import * as projectService from "../services/projectService.js";
import * as workspaceService from "../services/workspaceService.js";
import * as attachmentService from "../services/attachmentService.js";
import { markDataChange } from "../utils/dataActivity.js";
import { reportMessage } from "../services/errorMessageService.js";
import { canChangeMemberRole, canRemoveMember } from "../services/permissionService.js";
import { useToast } from "../components/Toast.jsx";

/* ─────────────────────────────────────────────
   Context
───────────────────────────────────────────── */
export const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

/* ─────────────────────────────────────────────
   Mobile detection hook
───────────────────────────────────────────── */
function useIsMobile() {
  const [isMobile, setIsMobile] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const handler = (e) => setIsMobile(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);
  return isMobile;
}

function parseHash() {
  if (typeof window === "undefined") return { page: null, selProject: null };
  const hash = window.location.hash || "";
  if (!hash || hash === "#") {
    return { page: null, selProject: null };
  }
  
  const hashContent = hash.substring(1); // remove '#'
  const [routePart, queryPart] = hashContent.split("?");
  
  const page = routePart || null;
  let selProject = null;
  
  if (queryPart) {
    const params = new URLSearchParams(queryPart);
    selProject = params.get("id") || null;
  }
  
  return { page, selProject };
}

/* ─────────────────────────────────────────────
   AppProvider
───────────────────────────────────────────── */
export function AppProvider({ children }) {
  const toast = useToast();
  const initialRoute = useRef(parseHash().page);
  const [page, setPageRaw] = useState(() => {
    const parsed = parseHash();
    return parsed.page || "dashboard";
  });
  const pageRef = useRef(page);
  pageRef.current = page;
  const prevPageRef = useRef("dashboard");
  const setPage = useCallback((newPage) => {
    prevPageRef.current = pageRef.current;
    setPageRaw(newPage);
  }, []);
  const [timelineOffsetDays, setTimelineOffsetDays] = useState(0);
  const isMobile = useIsMobile();
  const [selProject, setSelProject] = useState(() => {
    const parsed = parseHash();
    return parsed.selProject;
  });

  const [projects, setProjects] = useState([]);
  const [deletedProjects, setDeletedProjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [deletedTasks, setDeletedTasks] = useState([]);
  const tasksRef = useRef([]);
  tasksRef.current = tasks;
  const taskMutationTrackerRef = useRef(null);
  if (!taskMutationTrackerRef.current) {
    taskMutationTrackerRef.current = createTaskMutationTracker();
  }
  const taskWriteQueueRef = useRef(null);
  if (!taskWriteQueueRef.current) {
    taskWriteQueueRef.current = new Map();
  }
  const mutationContextEpochRef = useRef(0);
  const loadedContextRef = useRef({ userId: null, workspaceId: null });

  const invalidateTaskMutationContext = useCallback(() => {
    mutationContextEpochRef.current += 1;
    taskWriteQueueRef.current.clear();
    resetTaskMutationTracker(taskMutationTrackerRef.current);
  }, []);
  const [tags, setTags] = useState([]);
  const [notes, setNotes] = useState([]);
  const [deletedNotes, setDeletedNotes] = useState([]);
  const [attachments, setAttachments] = useState([]);
  const [quickTodos, setQuickTodos] = useState([]);
  const [workspaces, setWorkspaces] = useState([]);
  const [activeWorkspaceId, setActiveWorkspaceIdRaw] = useState(null);
  const [workspaceMembers, setWorkspaceMembers] = useState([]);
  const [tasksPageFilter, setTasksPageFilter] = useState("active");

  useEffect(() => {
    setGlobalProjects(projects);
  }, [projects]);

  // Error queue for displaying DB errors as toasts
  const [errorQueue, setErrorQueue] = useState([]);
  const reportError = useCallback((msg, error) => {
    setErrorQueue((prev) => [...prev, reportMessage(msg, error)]);
  }, []);
  const clearErrors = useCallback(() => setErrorQueue([]), []);

  // Auth session, bootstrap dat prostoru, přepínání workspace, onboarding a odhlášení
  const {
    session,
    userId,
    userEmail,
    isSystemAdmin,
    systemAdminKnown,
    loaded,
    setLoaded,
    loadError,
    setLoadError,
    dataLoadedAt,
    onboarding,
    notesLoadError,
    refetchAll,
    refreshSilently,
    switchWorkspace,
    completeOnboarding,
    logout,
  } = useWorkspaceBootstrap({
    tasksRef,
    taskMutationTrackerRef,
    loadedContextRef,
    invalidateTaskMutationContext,
    setProjects,
    setDeletedProjects,
    setTasks,
    setDeletedTasks,
    setTags,
    setNotes,
    setDeletedNotes,
    setAttachments,
    setQuickTodos,
    setWorkspaces,
    setActiveWorkspaceIdRaw,
    setWorkspaceMembers,
    reportError,
  });

  // Kopie posledního stavu pro okamžitý start a start bez internetu.
  useSnapshotSaver(
    Boolean(loaded && userId && activeWorkspaceId && dataLoadedAt && !notesLoadError && loadedContextRef.current.workspaceId === activeWorkspaceId),
    { userId, workspaceId: activeWorkspaceId, savedAt: dataLoadedAt, onboardedAt: onboarding.at, workspaces, members: workspaceMembers,
      projects, deletedProjects, tasks, deletedTasks, tags, notes, deletedNotes, attachments, quickTodos },
  );

  // Role `viewer` = obsah jen ke čtení. Po přihlášení povolujeme editaci až
  // ve chvíli, kdy známe membership; server RLS zůstává skutečná hranice.
  const myMembership = workspaceMembers.find((m) => m.userId === userId) || null;
  const canEditContent = !userId || Boolean(myMembership && myMembership.role !== "viewer");
  const canEditRef = useRef(true);
  canEditRef.current = canEditContent;
  const guardContentEdit = useCallback(() => {
    if (canEditRef.current) {
      // Každá úprava jde přes tuto kontrolu: rozběhnutá tichá obnova pak starší data zahodí.
      markDataChange();
      return true;
    }
    toast("Tenhle prostor máš jen ke čtení", "error");
    return false;
  }, [toast]);

  const canDeleteProject = !userId || ["owner", "admin"].includes(myMembership?.role);
  const canDeleteProjectRef = useRef(canDeleteProject);
  canDeleteProjectRef.current = canDeleteProject;
  const guardProjectDelete = useCallback(() => {
    if (!guardContentEdit()) return false;
    if (canDeleteProjectRef.current) return true;
    toast("Projekt může smazat jen vlastník nebo správce prostoru", "error");
    return false;
  }, [guardContentEdit, toast]);

  const [openNoteId, setOpenNoteId] = useState(null);
  const [cmdOpen, setCmdOpen] = useState(false);

  const [{ id: taskDetail, section: taskDetailSection }, setTaskDetailRequest] = useState({
    id: null,
    section: null,
  });
  const setTaskDetail = useCallback((id, section = null) => {
    setTaskDetailRequest({ id, section: id ? section : null });
  }, []);
  const [search, setSearch] = useState("");
  const [dashFilter, setDashFilter] = useState(null);

  const onPreferencesLoad = useCallback((settings) => {
    if (settings.defaultPage !== "dashboard" && !initialRoute.current && pageRef.current === "dashboard") setPage(settings.defaultPage);
  }, [setPage]);
  const { uiSettings, updateUiSettings, dk, setDk, saveAppearance, settingsStatus, reloadSettings } =
    useUiPreferences(userId, { onLoad: onPreferencesLoad });

  // Hash Router: Listen to hashchange (e.g. browser back/forward)
  useEffect(() => {
    const handleHashChange = () => {
      const { page: newPage, selProject: newSelProject } = parseHash();
      if (newPage) {
        setPage(newPage);
      } else {
        setPage("dashboard");
      }
      setSelProject(newSelProject);
    };

    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, [setPage]);

  // Hash Router: Sync state changes back to hash
  useEffect(() => {
    const currentParsed = parseHash();
    if (currentParsed.page === page && currentParsed.selProject === selProject) {
      return;
    }

    let newHash = `#${page}`;
    if (page === "project-detail" && selProject) {
      newHash += `?id=${selProject}`;
    }

    window.location.hash = newHash;
  }, [page, selProject]);

  // Realtime tasks sync (vyštěpeno do useRealtimeSync)
  useRealtimeSync({
    activeWorkspaceId,
    loaded,
    tasksRef,
    setTasks,
    setDeletedTasks,
    taskMutationTrackerRef,
    mutationContextEpochRef,
  });

  // CRUD — Projects (vyštěpeno do useProjectMutations)
  const {
    addProject,
    updateProject,
    deleteProject,
    restoreProject,
    hardDeleteProject,
  } = useProjectMutations({
    projects,
    deletedProjects,
    setProjects,
    setDeletedProjects,
    selProject,
    setSelProject,
    setPage,
    userId,
    activeWorkspaceId,
    reportError,
    toast,
    guardContentEdit,
    guardProjectDelete,
  });

  const reorderProjects = useCallback((orderedProjects) => {
    if (!guardContentEdit()) return;
    let prevProjects = null;
    const updated = orderedProjects.map((p, i) => ({ ...p, position: (i + 1) * 1000 }));
    setProjects((prev) => {
      prevProjects = prev;
      const updatedMap = new Map(updated.map((p) => [p.id, p]));
      const rest = prev.filter((p) => !updatedMap.has(p.id));
      return [...updated, ...rest];
    });
    (async () => {
      try {
        await projectService.updateProjectPositions(updated);
      } catch {
        if (prevProjects) setProjects(prevProjects);
        reportError("Pořadí projektů se nepodařilo uložit");
      }
    })();
  }, [reportError, guardContentEdit]);

  // ── Undo stack ────────────────────────────────
  const undoStackRef = useRef([]);
  const [undoAvailable, setUndoAvailable] = useState(false);

  const pushUndo = useCallback((label, fn) => {
    undoStackRef.current = [{ label, fn }, ...undoStackRef.current].slice(0, 20);
    setUndoAvailable(true);
  }, []);

  const popUndo = useCallback(() => {
    const [top, ...rest] = undoStackRef.current;
    if (!top) return;
    undoStackRef.current = rest;
    setUndoAvailable(rest.length > 0);
    top.fn();
    toast(`Vráceno: ${top.label}`, "success");
  }, [toast]);

  // CRUD — Tasks (vyštěpeno do useTaskMutations)
  const {
    reorderTasks,
    addTask,
    updateTask,
    deleteTask,
    restoreTask,
    hardDeleteTask,
    unsavedTasks,
    retryUnsavedTasks,
    discardUnsavedTask,
  } = useTaskMutations({
    refreshSilently,
    tasksRef,
    deletedTasks,
    setTasks,
    setDeletedTasks,
    taskDetail,
    setTaskDetail,
    projects,
    workspaceMembers,
    userId,
    activeWorkspaceId,
    taskMutationTrackerRef,
    taskWriteQueueRef,
    mutationContextEpochRef,
    loadedContextRef,
    reportError,
    toast,
    pushUndo,
    guardContentEdit,
  });

  // Změny, které čekají na připojení
  const { waitingChanges, flushChanges } = useOutbox({
    pendingCreates: unsavedTasks.filter(t => !t.retryBlocked).length,
    userId, workspaceId: activeWorkspaceId, dataLoadedAt, enabled: canEditContent, retryUnsavedTasks, refreshSilently, reportError, toast,
  });
  usePreferenceSync({ userId, workspaceId: activeWorkspaceId, ready: Boolean(dataLoadedAt) });
  useProjectIconUpload({ projects, setProjects, workspaceId: activeWorkspaceId, enabled: Boolean(userId && dataLoadedAt && canEditContent) });

  // CRUD — Tags (vyštěpeno do useTagMutations)
  const { addTag, updateTag, deleteTag, commitTags } = useTagMutations({
    tasksRef, taskMutationTrackerRef, mutationContextEpochRef, setDeletedTasks,
    tags,
    tasks,
    setTags,
    setTasks,
    userId,
    activeWorkspaceId,
    reportError,
    guardContentEdit,
  });

  // CRUD — Notes (vyštěpeno do useNoteMutations)
  const {
    addNote,
    updateNote,
    retryNoteSave,
    resolveNoteConflict,
    restoreOrphanNoteDraft,
    deleteNote,
    restoreNote,
    hardDeleteNote,
    acceptTrashNote,
  } = useNoteMutations({
    notes,
    deletedNotes,
    setNotes,
    setDeletedNotes,
    userId,
    activeWorkspaceId,
    reportError,
    guardContentEdit,
  });

  // Server-confirmed trash actions. A previous workspace response must never
  // update the current workspace, including when a batch is interrupted.
  const commitTrash = useCallback(async (command) => {
    if (!isSystemAdmin || !guardContentEdit() || !activeWorkspaceId || loadedContextRef.current.workspaceId !== activeWorkspaceId) throw new Error("Koš není dostupný.");
    const epoch = mutationContextEpochRef.current;
    const { type, id, action } = command;
    if (type === "projects" && action !== "restore" && !guardProjectDelete()) throw new Error("Projekt může smazat jen vlastník nebo správce prostoru.");
    const collections = {
      tasks: [tasks, deletedTasks, setTasks, setDeletedTasks],
      projects: [projects, deletedProjects, setProjects, setDeletedProjects],
      notes: [notes, deletedNotes, setNotes, setDeletedNotes],
    };
    const collection = collections[type];
    const target = collection?.[action === "undo" ? 0 : 1].find(item => item.id === id);
    if (!target || command.workspaceId !== activeWorkspaceId) throw new Error("Položka již není dostupná v tomto prostoru.");
    const result = await writeTrash(command);
    if (epoch !== mutationContextEpochRef.current) return { ...result, contextChanged: true };
    const [, , setActive, setDeleted] = collection;
    const next = { ...target, status: action === "undo" ? "deleted" : trashTypes[type].restored,
      updatedAt: new Date(result.restoredAt).getTime(), ...(type === "tasks" && action === "restore" ? { completedAt: null } : {}) };
    const remove = list => list.filter(item => item.id !== id);
    const add = list => [...remove(list), next];
    if (action === "restore") { setDeleted(remove); setActive(add); }
    else if (action === "undo") { setActive(remove); setDeleted(add); }
    else setDeleted(remove);
    if (type === "notes") acceptTrashNote(id, action);
    if (type === "tasks") tasksRef.current = action === "restore" ? add(tasksRef.current) : remove(tasksRef.current);
    return result;
  }, [activeWorkspaceId, isSystemAdmin, guardContentEdit, guardProjectDelete, tasks, deletedTasks, projects, deletedProjects,
    notes, deletedNotes, acceptTrashNote]);

  const uploadAttachment = useCallback(async (file, { taskId = null, projectId = null, noteId = null } = {}) => {
    if (!userId) throw new Error("Nejdřív se přihlas.");
    if (!guardContentEdit()) throw new Error("Tenhle prostor máš jen ke čtení.");
    const storagePath = await attachmentService.uploadFile(file, userId);
    const attId = (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
    const att = {
      id: attId,
      taskId,
      projectId,
      noteId,
      name: file.name,
      size: file.size,
      mimeType: file.type || null,
      storagePath,
    };
    await attachmentService.insertAttachmentDB(att, userId, activeWorkspaceId);
    const result = { ...att, createdAt: Date.now() };
    setAttachments((prev) => [result, ...prev]);
    return result;
  }, [userId, activeWorkspaceId, guardContentEdit]);

  const deleteAttachment = useCallback(async (att) => {
    setAttachments((prev) => prev.filter((a) => a.id !== att.id));
    await attachmentService.deleteAttachmentDB(att);
  }, []);

  // CRUD — Quick Todos (vyštěpeno do useQuickTodoMutations)
  const {
    addQuickTodo,
    archiveQuickTodo,
    restoreQuickTodo,
    deleteQuickTodo,
    updateQuickTodo,
    clearArchivedQuickTodos,
  } = useQuickTodoMutations({
    quickTodos,
    setQuickTodos,
    userId,
    activeWorkspaceId,
    supabase,
    reportError,
    toast,
    guardContentEdit,
  });

  const renameWorkspace = useCallback(async (name) => {
    if (!activeWorkspaceId) return;
    const trimmed = await workspaceService.renameWorkspace(activeWorkspaceId, name, myMembership?.role);
    setWorkspaces((prev) => prev.map((w) => w.id === activeWorkspaceId ? { ...w, name: trimmed } : w));
  }, [activeWorkspaceId, myMembership?.role]);

  const updateMemberRole = useCallback(async (memberUserId, newRole) => {
    if (!activeWorkspaceId) return;
    const currentRole = myMembership?.role;
    const targetMember = workspaceMembers.find((m) => m.userId === memberUserId);
    if (!targetMember || !canChangeMemberRole(currentRole, targetMember.role) || !canChangeMemberRole(currentRole, newRole)) {
      throw new Error("Na tuto změnu role nemáš oprávnění.");
    }
    const role = await workspaceService.updateMemberRole(activeWorkspaceId, memberUserId, newRole, currentRole, targetMember.role);
    if (loadedContextRef.current.workspaceId === activeWorkspaceId) setWorkspaceMembers((prev) => prev.map((m) => m.userId === memberUserId ? { ...m, role } : m));
  }, [activeWorkspaceId, myMembership?.role, workspaceMembers]);

  const removeMember = useCallback(async (memberUserId) => {
    if (!activeWorkspaceId) return;
    const targetMember = workspaceMembers.find((m) => m.userId === memberUserId);
    if (!targetMember || !canRemoveMember(myMembership?.role, targetMember.role, { isSelf: memberUserId === userId })) {
      throw new Error("Na odebrání tohoto člena nemáš oprávnění.");
    }
    await workspaceService.removeWorkspaceMember(activeWorkspaceId, memberUserId, targetMember.role);
    if (loadedContextRef.current.workspaceId === activeWorkspaceId) setWorkspaceMembers((prev) => prev.filter((m) => m.userId !== memberUserId));
  }, [activeWorkspaceId, myMembership?.role, userId, workspaceMembers]);

  const leaveWorkspace = useCallback(async () => {
    if (!activeWorkspaceId || !userId) return;
    await workspaceService.leaveWorkspace(activeWorkspaceId, userId);
    const remaining = workspaces.filter((w) => w.id !== activeWorkspaceId);
    setWorkspaces(remaining);
    if (remaining.length > 0) {
      await switchWorkspace(remaining[0].id);
    } else {
      const newWsId = await workspaceService.ensurePersonalWorkspace(userId);
      const wsList = await workspaceService.fetchWorkspaces(userId);
      setWorkspaces(wsList);
      await switchWorkspace(newWsId);
    }
  }, [activeWorkspaceId, userId, workspaces, switchWorkspace]);

  const fetchWorkspaceInvites = useCallback(async (includeExpired = false) => {
    if (!activeWorkspaceId) return [];
    return workspaceService.fetchWorkspaceInvites(activeWorkspaceId, includeExpired);
  }, [activeWorkspaceId]);

  const revokeInvite = useCallback(async (inviteId) => {
    await workspaceService.revokeWorkspaceInvite(inviteId, activeWorkspaceId);
  }, [activeWorkspaceId]);

  const createWorkspace = useCallback(async (name) => {
    const newWs = await workspaceService.createWorkspace(name, userId);
    setWorkspaces((prev) => [...prev, newWs]);
    return newWs;
  }, [userId]);

  const generateInviteLink = useCallback(async (role = "member") => {
    const activeRole = workspaceMembers.find((m) => m.userId === userId)?.role ?? "viewer";
    if (role === "admin" && activeRole !== "owner") {
      throw new Error("Správce může pozvat jen vlastník prostoru.");
    }

    return workspaceService.generateWorkspaceInviteLink({
      workspaceId: activeWorkspaceId,
      role,
      currentUserRole: activeRole,
      userId,
      origin: window.location.origin,
    });
  }, [activeWorkspaceId, userId, workspaceMembers]);

  const acceptInvite = useCallback(async (token) => {
    return workspaceService.acceptWorkspaceInvite(token);
  }, []);

  // Pozvánka z adresy (?invite=…): přijmout jednou po načtení prostoru (etapa 7).
  // Výsledek uživatel vždy vidí; neplatný token z adresy zmizí, stránka v hashi zůstane.
  const inviteHandledRef = useRef(null);
  useEffect(() => {
    if (!userId || !loaded || !activeWorkspaceId) return;
    const params = new URLSearchParams(window.location.search);
    const token = params.get("invite");
    if (!token || inviteHandledRef.current === token) return;
    inviteHandledRef.current = token;
    const dropToken = () => {
      const url = new URL(window.location.href);
      url.searchParams.delete("invite");
      const search = url.searchParams.toString();
      window.history.replaceState(window.history.state, "", `${url.pathname}${search ? `?${search}` : ""}${url.hash}`);
    };
    (async () => {
      try {
        const wsId = await acceptInvite(token);
        dropToken();
        const wsList = await workspaceService.fetchWorkspaces(userId);
        setWorkspaces(wsList);
        await switchWorkspace(wsId);
      } catch (e) {
        const msg = String(e?.message || "");
        console.warn("invite accept:", msg);
        if (/invalid or expired|není platná/i.test(msg)) {
          dropToken();
          reportError("Pozvánka už neplatí: vypršela, byla zrušená nebo už byla použita. Požádej o novou.");
        } else {
          reportError("Pozvánku se nepodařilo přijmout. Zkontroluj připojení a otevři odkaz z pozvánky znovu.");
        }
      }
    })();
  }, [userId, loaded, activeWorkspaceId, acceptInvite, switchWorkspace, reportError]);

  const openNote = useCallback((id) => {
    setPage("notes");
    setOpenNoteId(id);
    setTaskDetail(null);
  }, [setPage, setTaskDetail]);

  const updateProfileDisplayName = useCallback(async (displayName) => {
    const trimmed = displayName.trim();
    if (!trimmed || !userId) throw new Error("Chybí jméno nebo přihlášený účet.");
    const { error } = await supabase.from("user_profiles").upsert(
      { id: userId, display_name: trimmed, email: session?.user?.email },
      { onConflict: "id" }
    );
    if (error) throw error;
    setWorkspaceMembers((prev) =>
      prev.map((m) => (m.userId === userId ? { ...m, displayName: trimmed } : m))
    );
  }, [userId, session]);

  const t = theme(dk, uiSettings.accent, uiSettings.customHex);

  const openProject = useCallback((id) => {
    setSelProject(id);
    setPage("project-detail");
  }, [setPage]);

  const ctx = useMemo(() => ({
    t,
    dk,
    setDk,
    pushUndo,
    popUndo,
    undoAvailable,
    uiSettings,
    saveAppearance, settingsStatus, reloadSettings,
    updateUiSettings,
    accentThemes: ACCENT_THEMES,
    loaded,
    loadError,
    dataLoadedAt,
    onboarding,
    completeOnboarding,
    setLoadError,
    setLoaded,
    updateProfileDisplayName,
    projects,
    deletedProjects,
    tasks,
    deletedTasks,
    tags,
    addProject,
    updateProject,
    deleteProject,
    restoreProject,
    hardDeleteProject,
    reorderProjects,
    reorderTasks,
    addTask,
    updateTask,
    deleteTask,
    restoreTask,
    hardDeleteTask,
    unsavedTasks,
    waitingChanges,
    flushChanges,
    discardUnsavedTask,
    addTag,
    updateTag,
    deleteTag,
    commitTags,
    page,
    prevPage: prevPageRef.current,
    setPage,
    timelineOffsetDays,
    setTimelineOffsetDays,
    selProject,
    setSelProject,
    openProject,
    taskDetail,
    taskDetailSection,
    setTaskDetail,
    search,
    setSearch,
    dashFilter,
    setDashFilter,
    tasksPageFilter,
    setTasksPageFilter,
    notes,
    deletedNotes,
    notesLoadError,
    addNote,
    updateNote,
    retryNoteSave,
    resolveNoteConflict,
    restoreOrphanNoteDraft,
    deleteNote,
    restoreNote,
    hardDeleteNote,
    openNote,
    openNoteId,
    setOpenNoteId,
    quickTodos,
    addQuickTodo,
    archiveQuickTodo,
    restoreQuickTodo,
    deleteQuickTodo,
    updateQuickTodo,
    clearArchivedQuickTodos,
    cmdOpen,
    setCmdOpen,
    isMobile,
    attachments,
    uploadAttachment,
    deleteAttachment,
    workspaces,
    activeWorkspaceId,
    workspaceMembers,
    workspaceRole: workspaceMembers.find((m) => m.userId === userId)?.role ?? "viewer",
    canEditContent,
    canDeleteProject,
    switchWorkspace,
    createWorkspace,
    generateInviteLink,
    acceptInvite,
    renameWorkspace,
    updateMemberRole,
    removeMember,
    leaveWorkspace,
    fetchWorkspaceInvites,
    revokeInvite,
    refetchAll,
    refreshSilently,
    userId,
    userEmail,
    isSystemAdmin,
    systemAdminKnown,
    logout,
    // Error queue
    errorQueue,
    clearErrors,
    // Koš — AdminPage čte `trash` + `permanentlyDelete*`; mapujeme na interní deleted*/hardDelete*
    commitTrash,
    trash: { tasks: deletedTasks, projects: deletedProjects, notes: deletedNotes },
    permanentlyDeleteTask: hardDeleteTask,
    permanentlyDeleteProject: hardDeleteProject,
    permanentlyDeleteNote: hardDeleteNote,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [t, dk, uiSettings, loaded, loadError, dataLoadedAt, onboarding, completeOnboarding, notesLoadError, projects, deletedProjects, tasks, deletedTasks, tags,
    notes, deletedNotes, quickTodos, attachments, workspaces, activeWorkspaceId, workspaceMembers,
    page, selProject, taskDetail, taskDetailSection, search, dashFilter, tasksPageFilter, openNoteId, cmdOpen,
    isMobile, errorQueue, userId, userEmail, isSystemAdmin, systemAdminKnown, undoAvailable, canEditContent, canDeleteProject,
    setDk, updateUiSettings, saveAppearance, settingsStatus, reloadSettings, setLoadError, setLoaded, updateProfileDisplayName, pushUndo, popUndo,
    addProject, updateProject, deleteProject, restoreProject, hardDeleteProject, reorderProjects,
    pushUndo, popUndo, undoAvailable,
    reorderTasks, addTask, updateTask, deleteTask, restoreTask, hardDeleteTask, unsavedTasks, waitingChanges, flushChanges, discardUnsavedTask,
    addTag, updateTag, deleteTag, commitTags, setPage, setTimelineOffsetDays, timelineOffsetDays,
    setSelProject, openProject, setTaskDetail, setSearch, setDashFilter, setTasksPageFilter,
    addNote, updateNote, retryNoteSave, resolveNoteConflict, restoreOrphanNoteDraft, deleteNote, restoreNote, hardDeleteNote, openNote, setOpenNoteId,
    addQuickTodo, archiveQuickTodo, restoreQuickTodo, deleteQuickTodo, updateQuickTodo,
    clearArchivedQuickTodos, setCmdOpen, uploadAttachment, deleteAttachment,
    switchWorkspace, createWorkspace, generateInviteLink, acceptInvite, renameWorkspace,
    updateMemberRole, removeMember, leaveWorkspace, fetchWorkspaceInvites, revokeInvite,
    commitTrash, refetchAll, refreshSilently, logout, clearErrors, hardDeleteTask, hardDeleteProject, hardDeleteNote]);

  const tagMarks = useWorkspaceMarks(ctx);
  return (
    <AppContext.Provider value={ctx}>
      <TagMarks.Provider value={tagMarks}>{children}</TagMarks.Provider>
    </AppContext.Provider>
  );
}
