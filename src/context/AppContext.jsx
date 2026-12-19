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
import { localOnboardedAt, onboardingKey } from "../onboarding/onboarding.js";
import { markOnboardedDB } from "../services/onboardingService.js";
import { useUiPreferences } from "./useUiPreferences.js";
import { ACCENT_THEMES } from "./appearance.js";
import theme from "../theme.js";
import { uuid4, setGlobalProjects } from "../utils.js";
import { runOptimisticMutation } from "../utils/optimistic.js";
import {
  applyRealtimeTaskUpdate,
  beginTaskMutation,
  clearTaskMutation,
  commitTaskMutation,
  createTaskMutationTracker,
  getTaskMutationBase,
  mergeIntoTaskMutationBase,
  resetTaskMutationTracker,
  rollbackTaskMutation,
  updatePendingTaskMutationPatch,
} from "../utils/taskMutationTracker.js";
import { useQuickTodoMutations } from "./mutations/useQuickTodoMutations.js";
import { writeTrash, trashTypes } from "../services/trashService.js";
import { useTagMutations } from "./mutations/useTagMutations.js";
import { useProjectMutations } from "./mutations/useProjectMutations.js";
import { useNoteMutations } from "./mutations/useNoteMutations.js";
import * as taskService from "../services/taskService.js";
import * as noteService from "../services/noteService.js";
import * as projectService from "../services/projectService.js";
import * as tagService from "../services/tagService.js";
import * as workspaceService from "../services/workspaceService.js";
import * as attachmentService from "../services/attachmentService.js";
import { getFriendlyErrorMessage } from "../services/errorMessageService.js";
import { canChangeMemberRole, canRemoveMember } from "../services/permissionService.js";
import { getNextRecurrenceDueDate, shouldCreateRecurringTask } from "../services/recurrenceService.js";
import { useToast } from "../components/Toast.jsx";
import { STATUSES, PRIORITIES } from "../constants.js";

/* ─────────────────────────────────────────────
   Context
───────────────────────────────────────────── */
export const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

function localDateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object ?? {}, key);
}

function buildTaskMutationData(rawPatch, baseTask) {
  const u = taskService.sanitizeTaskPatch(rawPatch);
  if (Object.keys(u).length === 0) return null;

  const derivedCompletedAt = u.status !== undefined
    ? (u.status === "done"
        ? (baseTask?.status === "done" && baseTask?.completedAt ? baseTask.completedAt : Date.now())
        : null)
    : undefined;

  const optimisticPatch = {
    ...u,
    ...(derivedCompletedAt !== undefined ? { completedAt: derivedCompletedAt } : {}),
    updatedAt: Date.now(),
  };

  const dbPayload = taskService.toTaskUpdatePayload({
    ...u,
    ...(derivedCompletedAt !== undefined
      ? { completedAt: derivedCompletedAt === null ? null : new Date(derivedCompletedAt).toISOString() }
      : {}),
  });

  return { u, optimisticPatch, dbPayload };
}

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

/* ─────────────────────────────────────────────
   DB fetch all (uses service normalizers)
───────────────────────────────────────────── */
async function dbFetchAll(userId, workspaceId) {
  const [
    { data: projects, error: pErr },
    rawTasks,
    { data: tags, error: gErr },
    { data: notes, error: nErr },
    { data: atts, error: aErr },
    { data: qts, error: qtErr },
  ] = await Promise.all([
    supabase.from("projects").select("*").eq("workspace_id", workspaceId).order("position", { ascending: true, nullsFirst: false }),
    taskService.fetchTasks(workspaceId),
    supabase.from("tags").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: true }),
    supabase.from("notes").select("*").eq("workspace_id", workspaceId).order("updated_at", { ascending: false }),
    supabase.from("attachments").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
    supabase.from("quick_todos").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
  ]);

  if (pErr) throw pErr;
  if (gErr) throw gErr;
  if (nErr) console.warn("notes table:", nErr.message);
  if (aErr) console.warn("attachments table:", aErr.message);
  if (qtErr) console.warn("quick_todos table:", qtErr.message);

  const taskIds = rawTasks.map((t) => t.id);
  const rawTaskTags = await taskService.fetchTaskTags(taskIds);

  const tagMap = new Map();
  rawTaskTags.forEach((x) => {
    if (!tagMap.has(x.task_id)) tagMap.set(x.task_id, []);
    tagMap.get(x.task_id).push(x.tag_id);
  });

  return {
    projects: (projects || []).map((p, i) => projectService.normalizeProject(p, i)),
    tasks: rawTasks.map((t) => taskService.normalizeTask(t, tagMap.get(t.id) || [])),
    tags: (tags || []).map(tagService.normalizeTag),
    notes: (notes || []).map(noteService.normalizeNote),
    notesError: nErr || null,
    attachments: (atts || []).map((a) => ({
      id: a.id,
      taskId: a.task_id ?? null,
      projectId: a.project_id ?? null,
      noteId: a.note_id ?? null,
      name: a.name,
      size: a.size ?? null,
      mimeType: a.mime_type ?? null,
      storagePath: a.storage_path,
      createdAt: a.created_at ? new Date(a.created_at).getTime() : Date.now(),
    })),
    quickTodos: (qts || []).map((q) => ({
      id: q.id,
      text: q.text || "",
      done: !!q.done,
      createdAt: q.created_at ? new Date(q.created_at).getTime() : Date.now(),
      priority: q.priority ?? null,
      dueDate: q.due_date ?? null,
      tags: q.tags ?? null,
      description: q.description ?? null,
    })),
  };
}

function isSystemAdminEmail(email) {
  const raw = import.meta.env.VITE_SYSTEM_ADMIN_EMAILS || "";
  if (!email || !raw.trim()) return false;
  const allowed = raw
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(email.toLowerCase());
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
  const [session, setSession] = useState(null);
  const userId = session?.user?.id ?? null;
  const userEmail = session?.user?.email ?? null;
  const userDisplayName = session?.user?.user_metadata?.display_name ?? null;
  const [isSystemAdmin, setIsSystemAdmin] = useState(false);
  // Pro kterého uživatele už ověření správce doběhlo (přímé otevření #admin čeká na výsledek).
  const [systemAdminCheckedFor, setSystemAdminCheckedFor] = useState(null);
  const systemAdminKnown = Boolean(userId) && systemAdminCheckedFor === userId;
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
    setErrorQueue((prev) => [...prev, error ? getFriendlyErrorMessage(error, msg) : msg]);
  }, []);
  const clearErrors = useCallback(() => setErrorQueue([]), []);

  // Role `viewer` = obsah jen ke čtení. Po přihlášení povolujeme editaci až
  // ve chvíli, kdy známe membership; server RLS zůstává skutečná hranice.
  const myMembership = workspaceMembers.find((m) => m.userId === userId) || null;
  const canEditContent = !userId || Boolean(myMembership && myMembership.role !== "viewer");
  const canEditRef = useRef(true);
  canEditRef.current = canEditContent;
  const guardContentEdit = useCallback(() => {
    if (canEditRef.current) return true;
    toast("Máš roli viewer — obsah je jen ke čtení.", "error");
    return false;
  }, [toast]);

  const canDeleteProject = !userId || ["owner", "admin"].includes(myMembership?.role);
  const canDeleteProjectRef = useRef(canDeleteProject);
  canDeleteProjectRef.current = canDeleteProject;
  const guardProjectDelete = useCallback(() => {
    if (!guardContentEdit()) return false;
    if (canDeleteProjectRef.current) return true;
    toast("Projekty může smazat jen vlastník nebo správce prostoru.", "error");
    return false;
  }, [guardContentEdit, toast]);

  // Monotónní token pro všechna workspace-load načítání (initial load i switch).
  // Každé nové načtení token zvýší; starší (pomalejší) odpověď se zahodí a
  // nepřepíše novější stav — jinak by rychlé A→B→A přepínání ukázalo cizí data.
  const wsLoadTokenRef = useRef(0);

  // Cíl právě rozběhnutého přepnutí prostoru (null = žádné neprobíhá).
  const switchingToWsRef = useRef(null);

  const [openNoteId, setOpenNoteId] = useState(null);
  const [cmdOpen, setCmdOpen] = useState(false);

  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [dataLoadedAt, setDataLoadedAt] = useState(null);
  // První spuštění (etapa 7): known = profil načten, at = kdy uživatel dokončil/přeskočil průvodce.
  const [onboarding, setOnboarding] = useState({ known: false, at: null }); // čas posledního úspěšného načtení (offline lišta)
  const [notesLoadError, setNotesLoadError] = useState(null);
  const [refreshCount, setRefreshCount] = useState(0);
  const refetchAll = useCallback(() => setRefreshCount((c) => c + 1), []);

  const [taskDetail, setTaskDetail] = useState(null);
  const [search, setSearch] = useState("");
  const [dashFilter, setDashFilter] = useState(null);

  // Auth session (Supabase)
  useEffect(() => {
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        // Invalid/expired refresh token — clear storage and force re-login
        supabase.auth.signOut();
        return;
      }
      setSession(data.session ?? null);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (event === "TOKEN_REFRESHED" || event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        setSession(newSession ?? null);
      }
    });
    return () => sub?.subscription?.unsubscribe?.();
  }, []);

  useEffect(() => {
    if (!userId) {
      setIsSystemAdmin(false);
      return;
    }
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase.rpc("current_user_is_system_admin");
      if (cancelled) return;
      setIsSystemAdmin(error ? isSystemAdminEmail(userEmail) : Boolean(data));
      setSystemAdminCheckedFor(userId);
    })();
    return () => { cancelled = true; };
  }, [userId, userEmail]);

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

  // Load from Supabase after login
  useEffect(() => {
    if (!userId) {
      setOnboarding({ known: false, at: null });
      loadedContextRef.current = { userId: null, workspaceId: null };
      invalidateTaskMutationContext();
      setNotesLoadError(null);
      setLoaded(true);
      return;
    }

    if (loadedContextRef.current.userId && loadedContextRef.current.userId !== userId) {
      invalidateTaskMutationContext();
    }
    let cancelled = false;
    const loadToken = ++wsLoadTokenRef.current;
    const isStale = () => cancelled || loadToken !== wsLoadTokenRef.current;
    // Pomalý start řeší startovací obrazovka (src/boot); loadError je jen skutečná chyba.

    (async () => {
      try {
        setLoaded(false);
        setLoadError(null);
        await supabase.from("user_profiles").upsert(
          {
            id: userId,
            email: userEmail,
            last_seen_at: new Date().toISOString(),
          },
          { onConflict: "id", ignoreDuplicates: false }
        );
        if (isStale()) return;
        const { data: profileRow, error: profileError } = await supabase
          .from("user_profiles")
          .select("*")
          .eq("id", userId)
          .maybeSingle();
        if (profileError) console.warn("profile onboarding state:", profileError.message);
        // Registration metadata can be older than a name edited in Settings.
        if (isStale()) return;
        const initialName = typeof userDisplayName === "string" ? userDisplayName.trim() : "";
        if (!profileError && profileRow?.display_name === null && initialName) {
          const { error } = await supabase.from("user_profiles")
            .update({ display_name: initialName })
            .eq("id", userId).is("display_name", null);
          if (error) console.warn("profile name initialization:", error.message);
          if (isStale()) return;
        }
        const userOnboardedInDb = hasOwn(profileRow, "onboarded_at") && profileRow.onboarded_at;
        const userOnboardedLocally = localStorage.getItem(onboardingKey(userId));
        {
          const localAt = localOnboardedAt(userOnboardedLocally);
          // Bez načteného profilu průvodce raději neukážeme (mohl by se vrátit už nastavenému účtu).
          setOnboarding({ known: !profileError || Boolean(localAt), at: userOnboardedInDb || localAt || null });
        }
        if (!isStale() && (userOnboardedInDb || userOnboardedLocally)) {
          localStorage.setItem("mt3:onboarding_done", "1");
          window.dispatchEvent(new Event("mt3:onboarding_done"));
        }
        if (isStale()) return;
        const personalWsId = await workspaceService.ensurePersonalWorkspace(userId);
        if (isStale()) return;
        const wsList = await workspaceService.fetchWorkspaces(userId);
        if (isStale()) return;
        setWorkspaces(wsList);
        const savedWsId = localStorage.getItem("lastWorkspaceId");
        const wsId = savedWsId && wsList.find((w) => w.id === savedWsId) ? savedWsId : personalWsId;
        const normalized = await workspaceService.fetchMembers(wsId);
        if (isStale()) return;
        // Ukázková data jsou jen pohodlí: jejich selhání nesmí zablokovat načtení prostoru.
        try {
          await workspaceService.seedIfEmpty(userId, wsId);
        } catch (seedError) {
          console.warn("seedIfEmpty:", seedError?.message || seedError);
        }
        if (isStale()) return;
        const data = await dbFetchAll(userId, wsId);
        if (isStale()) return;
        // Prostor, členy i data potvrdíme najednou až po úspěšném načtení,
        // aby nikdy nebyl aktivní prostor A se zobrazenými daty prostoru B.
        const isSameContext =
          loadedContextRef.current.userId === userId
          && loadedContextRef.current.workspaceId === wsId;
        if (!isSameContext) {
          invalidateTaskMutationContext();
          loadedContextRef.current = { userId, workspaceId: wsId };
        }
        switchingToWsRef.current = null;
        setActiveWorkspaceIdRaw(wsId);
        if (wsId !== personalWsId) localStorage.setItem("lastWorkspaceId", wsId);
        setWorkspaceMembers(normalized);
        setLoadError(null);
        const loadedProjects = data.projects || [];
        const loadedTasks = data.tasks || [];
        const loadedNotes = data.notes || [];

        setProjects(loadedProjects.filter((p) => p.status !== "deleted"));
        setDeletedProjects(loadedProjects.filter((p) => p.status === "deleted"));

        const activeLoadedTasks = loadedTasks.filter((t) => t.status !== "deleted");
        if (isSameContext) {
          const reconciledTasks = activeLoadedTasks.map((t) =>
            applyRealtimeTaskUpdate(taskMutationTrackerRef.current, t)
          );
          tasksRef.current = reconciledTasks;
          setTasks(reconciledTasks);
        } else {
          tasksRef.current = activeLoadedTasks;
          setTasks(activeLoadedTasks);
          resetTaskMutationTracker(taskMutationTrackerRef.current);
        }
        setDeletedTasks(loadedTasks.filter((t) => t.status === "deleted"));

        setTags(data.tags || []);

        if (data.notesError) {
          const notesErrMsg = data.notesError?.message || "Poznámky se nepodařilo načíst z databáze";
          setNotesLoadError(notesErrMsg);
          if (!isSameContext) {
            setNotes([]);
            setDeletedNotes([]);
          }
          reportError("Poznámky se nepodařilo načíst z databáze", data.notesError);
        } else {
          setNotesLoadError(null);
          setNotes(loadedNotes.filter((n) => n.status !== "deleted"));
          setDeletedNotes(loadedNotes.filter((n) => n.status === "deleted"));
        }

        setAttachments(data.attachments ?? []);
        setQuickTodos(data.quickTodos ?? []);
        setDataLoadedAt(Date.now());
      } catch (e) {
        if (isStale()) return;
        console.error("load error:", e);
        setLoadError(e?.message || "Nepodařilo se načíst data");
        // Už zobrazená data zůstávají; uživatel musí vědět, že se neobnovila.
        if (loadedContextRef.current.workspaceId) reportError("Data se nepodařilo obnovit. Zobrazuji naposledy načtená.", e);
      } finally {
        if (!isStale()) setLoaded(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId, userEmail, userDisplayName, refreshCount, invalidateTaskMutationContext, reportError]);

  // Realtime tasks sync
  useEffect(() => {
    if (!activeWorkspaceId || !loaded) return;

    // Payload z tabulky `tasks` neobsahuje vazby z `task_tags`. U úkolů, které
    // vidíme poprvé (INSERT nebo UPDATE úkolu, co ještě nemáme lokálně), by tak
    // tagy zmizely. Dohydratujeme je best-effort samostatným dotazem.
    const hydrateTaskTags = async (taskId) => {
      try {
        const rows = await taskService.fetchTaskTags([taskId]);
        const tagIds = rows.map((r) => r.tag_id);
        const patch = (list) => {
          const current = list.find((x) => x.id === taskId);
          if (!current) return list;
          const same =
            current.tagIds.length === tagIds.length &&
            current.tagIds.every((id) => tagIds.includes(id));
          return same ? list : list.map((x) => (x.id === taskId ? { ...x, tagIds } : x));
        };
        setTasks((prev) => patch(prev));
        setDeletedTasks((prev) => patch(prev));
      } catch {
        // best-effort — tagy se doplní při příštím refetchi
      }
    };

    const channel = supabase
      .channel(`tasks-rt-${activeWorkspaceId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks", filter: `workspace_id=eq.${activeWorkspaceId}` }, (payload) => {
        if (payload.eventType === "UPDATE") {
          const wasKnown = tasksRef.current.some((t) => t.id === payload.new.id);
          if (!wasKnown && payload.new.status !== "deleted") hydrateTaskTags(payload.new.id);
          const isDeleted = payload.new.status === "deleted";
          if (isDeleted) {
            clearTaskMutation(taskMutationTrackerRef.current, payload.new.id);
            tasksRef.current = tasksRef.current.filter((t) => t.id !== payload.new.id);
            setTasks((prev) => prev.filter((t) => t.id !== payload.new.id));
            setDeletedTasks((prev) => {
              const existing = prev.find((t) => t.id === payload.new.id);
              const tagIds = existing ? existing.tagIds : [];
              const updated = taskService.normalizeTask(payload.new, tagIds);
              return prev.some((t) => t.id === payload.new.id)
                ? prev.map((t) => t.id === payload.new.id ? updated : t)
                : [...prev, updated];
            });
          } else {
            setDeletedTasks((prev) => prev.filter((t) => t.id !== payload.new.id));
            const existing = tasksRef.current.find((t) => t.id === payload.new.id) || null;
            const tagIds = existing ? existing.tagIds : [];
            const normalized = taskService.normalizeTask(payload.new, tagIds);
            const reconciled = applyRealtimeTaskUpdate(taskMutationTrackerRef.current, normalized);
            tasksRef.current = existing
              ? tasksRef.current.map((t) => (t.id === payload.new.id ? reconciled : t))
              : [...tasksRef.current, reconciled];
            setTasks((prev) =>
              prev.some((t) => t.id === payload.new.id)
                ? prev.map((t) => (t.id === payload.new.id ? reconciled : t))
                : [...prev, reconciled]
            );
          }
        } else if (payload.eventType === "INSERT") {
          const isDeleted = payload.new.status === "deleted";
          const normalized = taskService.normalizeTask(payload.new, []);
          if (isDeleted) {
            setDeletedTasks((prev) => prev.some((t) => t.id === payload.new.id) ? prev : [...prev, normalized]);
          } else {
            tasksRef.current = tasksRef.current.some((t) => t.id === payload.new.id)
              ? tasksRef.current
              : [...tasksRef.current, normalized];
            setTasks((prev) => prev.some((t) => t.id === payload.new.id) ? prev : [...prev, normalized]);
          }
          hydrateTaskTags(payload.new.id);
        } else if (payload.eventType === "DELETE") {
          clearTaskMutation(taskMutationTrackerRef.current, payload.old.id);
          tasksRef.current = tasksRef.current.filter((t) => t.id !== payload.old.id);
          setTasks((prev) => prev.filter((t) => t.id !== payload.old.id));
          setDeletedTasks((prev) => prev.filter((t) => t.id !== payload.old.id));
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [activeWorkspaceId, loaded]);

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
    guardContentEdit,
    guardProjectDelete,
  });

  // Přeuspořádání úkolů — přijme nové pole úkolů v požadovaném pořadí
  const reorderTasks = useCallback(async (orderedTasks) => {
    if (!guardContentEdit() || (userId && (!activeWorkspaceId ||
        loadedContextRef.current.workspaceId !== activeWorkspaceId))) return { ok: false };
    const epoch = mutationContextEpochRef.current;
    const ids = new Set(tasksRef.current.map(t => t.id));
    if (orderedTasks.some(t => !ids.has(t.id))) return { ok: false };
    const updated = orderedTasks.map(({ id }, i) => ({ id, position: (i + 1) * 1000 }));
    const positions = new Map(updated.map(t => [t.id, t.position]));
    try {
      if (userId) await taskService.updateTaskPositions(updated);
      if (epoch !== mutationContextEpochRef.current) return { ok: false };
      setTasks(prev => prev.map(t => positions.has(t.id) ? { ...t, position: positions.get(t.id) } : t));
      return { ok: true };
    } catch {
      // Rollback na původní pořadí + hlášení; jinak by se UI tiše rozešlo s DB.
      // Pořadí nyní zveřejníme až po potvrzení, takže souběžné editace zůstanou zachované.
      if (epoch === mutationContextEpochRef.current) reportError("Pořadí úkolů se nepodařilo uložit");
      return { ok: false };
    }
  }, [reportError, guardContentEdit, userId, activeWorkspaceId]);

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
    toast(`↩ Vráceno: ${top.label}`, "success");
  }, [toast]);

  // CRUD — Tasks
  const addTask = useCallback((task, options = {}) => {
    if (!guardContentEdit()) return null;
    const tsk = {
      id: task?.id || uuid4(),
      title: (task?.title || "").trim(),
      description: task?.description || "",
      status: task?.status || "todo",
      priority: task?.priority ?? null,
      dueDate: task?.dueDate ?? null,
      projectId: task?.projectId ?? null,
      tagIds: task?.tagIds || [],
      phases: [],
      subtasks: task?.subtasks || [],
      position: Date.now(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      completedAt: task?.status === "done" ? Date.now() : null,
      starred: !!task?.starred,
      recurrence: task?.recurrence ?? null,
      remindAt: task?.remindAt ?? null,
      assigneeUserId: task?.assigneeUserId ?? null,
      waitingFor: task?.waitingFor ?? null,
      waitingContext: task?.waitingContext ?? null,
      estimateMinutes: task?.estimateMinutes ?? null,
      collaborators: Array.isArray(task?.collaborators) ? task.collaborators : [],
      workspaceId: activeWorkspaceId ?? null,
    };
    if (tsk.title && !options.silent) toast("Úkol vytvořen", "success");
    if (!userId) {
      setTasks((p) => [...p, tsk]);
      tsk.persistPromise = Promise.resolve({ ok: true, id: tsk.id });
      return tsk;
    }
    const persistPromise = runOptimisticMutation({
      apply: () => setTasks((p) => [...p, tsk]),
      persist: async () => {
        await taskService.insertTask(tsk, userId, activeWorkspaceId);
        let tagsPersisted = true;
        if (tsk.tagIds?.length) {
          try {
            tagsPersisted = (await taskService.insertTaskTags(tsk.id, tsk.tagIds, userId)) !== false;
          } catch (tagErr) {
            tagsPersisted = false;
            console.warn("insertTaskTags failed after task insert:", tagErr);
          }
        }
        return { id: tsk.id, taskPersisted: true, tagsPersisted };
      },
      rollback: () => setTasks((p) => p.filter((t) => t.id !== tsk.id)),
      onError: reportError,
      errorMessage: "Úkol se nepodařilo uložit",
    });
    tsk.persistPromise = persistPromise;
    if (tsk.title && !options.skipUndo) {
      pushUndo(`"${tsk.title.slice(0, 40)}"`, () => runOptimisticMutation({
        apply: () => setTasks((p) => p.filter((t) => t.id !== tsk.id)),
        persist: () => taskService.updateTaskDB(tsk.id, { status: "deleted", updated_at: new Date().toISOString() }),
        rollback: () => setTasks((p) => [...p, tsk]),
        onError: reportError,
      }));
    }
    return tsk;
  }, [userId, activeWorkspaceId, reportError, toast, pushUndo, guardContentEdit]);

  /**
   * Optimisticky aktualizuje úkol v UI a změnu uloží do Supabase.
   *
   * Návratová hodnota `{ ok: true }` potvrzuje, že hlavní zápis do tabulky `tasks`
   * v databázi skutečně upravil daný řádek (nebo neobsahoval žádná DB pole úkolu).
   * Synchronizace tagů (`syncTaskTags`) a vytváření navazujícího opakovaného
   * úkolu běží jako samostatné operace.
   */
  const updateTask = useCallback(
    (id, uOrUpdater, options = {}) => {
      if (!guardContentEdit()) return Promise.resolve({ ok: false, reason: "forbidden" });
      // Compute prev/next synchronně z ref — vyhne se stale closure a race condition
      const prevTask = tasksRef.current.find((x) => x.id === id) ?? null;
      if (!prevTask) return Promise.resolve({ ok: false, reason: "not_found" });
      const isFunctionalUpdater = typeof uOrUpdater === "function";
      const rawPatch = isFunctionalUpdater ? uOrUpdater(prevTask) : uOrUpdater;
      const initialMutation = buildTaskMutationData(rawPatch, prevTask);
      if (!initialMutation) return Promise.resolve({ ok: false, reason: "noop" });

      const { u: initialU, optimisticPatch, dbPayload } = initialMutation;
      const hasDbChanges = Object.keys(dbPayload).length > 0;
      const contextEpoch = mutationContextEpochRef.current;

      let mutationSeq = null;
      let nextTask;
      if (hasDbChanges) {
        const started = beginTaskMutation(taskMutationTrackerRef.current, id, prevTask, optimisticPatch);
        mutationSeq = started.seq;
        nextTask = started.task;
      } else {
        nextTask = { ...prevTask, ...optimisticPatch };
        mergeIntoTaskMutationBase(taskMutationTrackerRef.current, id, optimisticPatch);
      }

      tasksRef.current = tasksRef.current.map((x) => (x.id === id ? nextTask : x));
      setTasks((p) => p.map((x) => (x.id === id ? nextTask : x)));

      const silent = options.silent ?? false;
      if (!silent) {
        if (initialU.status !== undefined && prevTask.status !== initialU.status) {
          const label = STATUSES[initialU.status]?.label || initialU.status;
          toast(`Stav úkolu změněn na "${label}"`, "success");
        } else if (initialU.priority !== undefined && prevTask.priority !== initialU.priority) {
          const labels = { low: "Nízká", medium: "Střední", high: "Vysoká" };
          const label = labels[initialU.priority] || "Žádná";
          toast(`Priorita úkolu změněna na "${label}"`, "success");
        } else if (initialU.projectId !== undefined && prevTask.projectId !== initialU.projectId) {
          const proj = projects.find(p => p.id === initialU.projectId);
          const label = proj ? proj.name : "Inbox";
          toast(`Úkol přesunut do projektu "${label}"`, "success");
        } else if (initialU.dueDate !== undefined && prevTask.dueDate !== initialU.dueDate) {
          if (initialU.dueDate) {
            toast(`Termín splnění nastaven na ${initialU.dueDate}`, "success");
          } else {
            toast("Termín splnění byl odebrán", "success");
          }
        } else if (initialU.assigneeUserId !== undefined && prevTask.assigneeUserId !== initialU.assigneeUserId) {
          const member = workspaceMembers?.find(m => m.userId === initialU.assigneeUserId);
          const label = member?.displayName || member?.email || "nepřiřazeno";
          toast(`Řešitel změněn na "${label}"`, "success");
        } else if (initialU.title !== undefined && prevTask.title !== initialU.title) {
          toast("Název úkolu byl uložen", "success");
        } else if (initialU.description !== undefined && prevTask.description !== initialU.description) {
          toast("Popis úkolu byl uložen", "success");
        } else if (initialU.remindAt !== undefined && prevTask.remindAt !== initialU.remindAt) {
          if (initialU.remindAt) {
            toast("Připomenutí bylo nastaveno", "success");
          } else {
            toast("Připomenutí bylo zrušeno", "success");
          }
        }
      }

      if (initialU.status === "done" && prevTask.status !== "done") {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const todayKey = localDateKey(today);
        const celebrationKey = `mt:done-3-celebrated:${todayKey}`;
        const doneToday = tasksRef.current.filter((t) => {
          if (t.id === id) return false;
          if (t.status !== "done") return false;
          const stamp = t.completedAt || t.updatedAt;
          return stamp && stamp >= today.getTime();
        }).length + 1;

        try {
          if (doneToday === 3 && localStorage.getItem(celebrationKey) !== "1") {
            localStorage.setItem(celebrationKey, "1");
            setTimeout(() => toast("3 hotové dnes. Dobrá jízda.", "success"), 180);
          }
        } catch {
          if (doneToday === 3) setTimeout(() => toast("3 hotové dnes. Dobrá jízda.", "success"), 180);
        }
      }

      const prevQueue = hasDbChanges ? (taskWriteQueueRef.current.get(id) ?? Promise.resolve()) : null;
      let releaseQueue = null;
      let nextQueue = null;
      if (hasDbChanges) {
        nextQueue = new Promise((resolve) => {
          releaseQueue = resolve;
        });
        taskWriteQueueRef.current.set(id, nextQueue);
      }

      return (async () => {
        let effectiveU = initialU;
        let committedTaskForSideEffects = { ...prevTask, ...optimisticPatch };
        let baseForSideEffects = prevTask;

        if (hasDbChanges) {
          try {
            await prevQueue;
            if (mutationContextEpochRef.current !== contextEpoch) {
              return { ok: false, reason: "context_changed" };
            }

            const confirmedBefore = getTaskMutationBase(taskMutationTrackerRef.current, id) ?? prevTask;
            baseForSideEffects = confirmedBefore;

            let effectiveDbPayload = dbPayload;
            if (isFunctionalUpdater) {
              const latestBase = confirmedBefore
                ?? tasksRef.current.find((x) => x.id === id)
                ?? prevTask;
              baseForSideEffects = latestBase;
              const recomputed = buildTaskMutationData(uOrUpdater(latestBase), latestBase);
              if (!recomputed) {
                const reverted = rollbackTaskMutation(taskMutationTrackerRef.current, id, mutationSeq);
                if (reverted && mutationContextEpochRef.current === contextEpoch) {
                  tasksRef.current = tasksRef.current.map((x) => (x.id === id ? reverted : x));
                  setTasks((p) => p.map((x) => (x.id === id ? reverted : x)));
                }
                return { ok: false, reason: "noop" };
              }
              effectiveU = recomputed.u;
              effectiveDbPayload = recomputed.dbPayload;
              committedTaskForSideEffects = { ...latestBase, ...recomputed.optimisticPatch };
              const updatedOptimistic = updatePendingTaskMutationPatch(
                taskMutationTrackerRef.current,
                id,
                mutationSeq,
                recomputed.optimisticPatch,
              );
              if (updatedOptimistic && mutationContextEpochRef.current === contextEpoch) {
                tasksRef.current = tasksRef.current.map((x) => (x.id === id ? updatedOptimistic : x));
                setTasks((p) => p.map((x) => (x.id === id ? updatedOptimistic : x)));
              }
            }

            if (Object.keys(effectiveDbPayload).length > 0) {
              // Optimistický update už proběhl výše; zde zápisy stejného úkolu běží
              // sériově ve frontě a při chybě vrátí tracker pouze neúspěšná pole.
              const res = await runOptimisticMutation({
                persist: () => taskService.updateTaskDB(id, effectiveDbPayload, options.handoff, activeWorkspaceId),
                rollback: () => {
                  if (mutationContextEpochRef.current !== contextEpoch) return;
                  const reconciled = rollbackTaskMutation(taskMutationTrackerRef.current, id, mutationSeq);
                  if (!reconciled) return;
                  tasksRef.current = tasksRef.current.map((x) => (x.id === id ? reconciled : x));
                  setTasks((p) => p.map((x) => (x.id === id ? reconciled : x)));
                },
                onError: (msg, err) => {
                  if (mutationContextEpochRef.current === contextEpoch) reportError(msg, err);
                },
                errorMessage: "Úkol se nepodařilo aktualizovat",
              });
              if (mutationContextEpochRef.current !== contextEpoch) {
                return { ok: false, reason: "context_changed" };
              }
              if (!res.ok) return { ok: false, error: res.error };

              const committed = commitTaskMutation(taskMutationTrackerRef.current, id, mutationSeq);
              if (committed) {
                committedTaskForSideEffects = committed.base;
                tasksRef.current = tasksRef.current.map((x) => (x.id === id ? committed.task : x));
                setTasks((p) => p.map((x) => (x.id === id ? committed.task : x)));
              }
            } else {
              const committed = commitTaskMutation(taskMutationTrackerRef.current, id, mutationSeq);
              if (committed) {
                committedTaskForSideEffects = committed.base;
                tasksRef.current = tasksRef.current.map((x) => (x.id === id ? committed.task : x));
                setTasks((p) => p.map((x) => (x.id === id ? committed.task : x)));
              }
            }
          } finally {
            releaseQueue?.();
            if (taskWriteQueueRef.current.get(id) === nextQueue) {
              taskWriteQueueRef.current.delete(id);
            }
          }
        }

        if (mutationContextEpochRef.current !== contextEpoch) {
          return { ok: false, reason: "context_changed" };
        }

        if (shouldCreateRecurringTask(baseForSideEffects, committedTaskForSideEffects, effectiveU)) {
          const nextDue = getNextRecurrenceDueDate(committedTaskForSideEffects.recurrence, committedTaskForSideEffects.dueDate);
          if (nextDue) {
            const newTask = {
              id: uuid4(),
              title: committedTaskForSideEffects.title,
              estimateMinutes: committedTaskForSideEffects.estimateMinutes ?? null,
              description: committedTaskForSideEffects.description,
              status: "todo",
              priority: committedTaskForSideEffects.priority,
              dueDate: nextDue,
              projectId: committedTaskForSideEffects.projectId,
              tagIds: committedTaskForSideEffects.tagIds || [],
              phases: [],
              subtasks: (committedTaskForSideEffects.subtasks || []).map((sb) => ({ ...sb, done: false })),
              position: Date.now() + 10,
              createdAt: Date.now(),
              updatedAt: Date.now(),
              completedAt: null,
              starred: committedTaskForSideEffects.starred,
              recurrence: committedTaskForSideEffects.recurrence,
              assigneeUserId: committedTaskForSideEffects.assigneeUserId ?? null,
              remindAt: null,
              workspaceId: activeWorkspaceId ?? null,
            };
            runOptimisticMutation({
              apply: () => setTasks((p) => [...p, newTask]),
              persist: async () => {
                await taskService.insertTask(newTask, userId, activeWorkspaceId);
                if (newTask.tagIds?.length) {
                  await taskService.insertTaskTags(newTask.id, newTask.tagIds, userId);
                }
              },
              rollback: () => setTasks((p) => p.filter((t) => t.id !== newTask.id)),
              // bez onError — selhání rekurentní kopie je tiché jako v původním kódu
            });
          }
        }

        if (effectiveU.tagIds !== undefined) {
          // Tag sync je nekritický — žádný rollback celého updatu, jen hlášení.
          await runOptimisticMutation({
            persist: () => taskService.syncTaskTags(id, baseForSideEffects?.tagIds || [], effectiveU.tagIds || [], userId),
            onError: (msg, err) => {
              if (mutationContextEpochRef.current === contextEpoch) reportError(msg, err);
            },
            errorMessage: "Tagy se nepodařilo synchronizovat",
          });
        }
        return { ok: true };
      })();
    },
    [userId, activeWorkspaceId, reportError, projects, workspaceMembers, toast, guardContentEdit]
  );

  const deleteTask = useCallback(
    async (id, { fromReview = false } = {}) => {
      const epoch = mutationContextEpochRef.current;
      const inScope = () => epoch === mutationContextEpochRef.current &&
        (!userId || (activeWorkspaceId && loadedContextRef.current.workspaceId === activeWorkspaceId && loadedContextRef.current.userId === userId));
      if (!inScope() || !guardContentEdit()) return { ok: false };
      const target = tasksRef.current.find((x) => x.id === id) ?? null;
      if (!target) return { ok: false };
      const updated = { ...target, status: "deleted", updatedAt: Date.now() };

      if (taskDetail === id) setTaskDetail(null);
      const result = await runOptimisticMutation({
        apply: () => {
          setTasks((p) => p.filter((x) => x.id !== id));
          setDeletedTasks((prev) => [...prev, updated]);
        },
        persist: () =>
          userId ? taskService.updateTaskDB(id, { status: "deleted", updated_at: new Date().toISOString() }, null, activeWorkspaceId) : Promise.resolve(),
        rollback: () => {
          if (!inScope()) return;
          setTasks((p) => [...p.filter(t => t.id !== id), target]);
          setDeletedTasks((prev) => prev.filter((x) => x.id !== id));
        },
        onError: reportError,
        errorMessage: "Úkol se nepodařilo přesunout do koše",
      });

      if (!result.ok || !inScope() || fromReview) return result;
      const snapshot = { ...target };
      pushUndo(`"${snapshot.title?.slice(0, 40) || "Bez názvu"}"`, () => inScope() && guardContentEdit() && runOptimisticMutation({
        apply: () => {
          setDeletedTasks((prev) => prev.filter((x) => x.id !== snapshot.id));
          setTasks((prev) => [...prev, { ...snapshot, updatedAt: Date.now() }]);
        },
        persist: () => userId ? taskService.updateTaskDB(snapshot.id, { status: snapshot.status, updated_at: new Date().toISOString() }, null, activeWorkspaceId) : Promise.resolve(),
        rollback: () => {
          if (!inScope()) return;
          setTasks((prev) => prev.filter((t) => t.id !== snapshot.id));
          setDeletedTasks((prev) => [...prev.filter(t => t.id !== id), updated]);
        },
        onError: reportError,
      }));
      toast("Úkol přesunut do koše · Cmd+Z pro vrácení", "success");
      return result;
    },
    [taskDetail, reportError, toast, pushUndo, guardContentEdit, activeWorkspaceId, userId]
  );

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

  const restoreTask = useCallback((id, options = {}) => {
    const epoch = mutationContextEpochRef.current;
    const status = ["doing", "waiting"].includes(options.status) ? options.status : "todo";
    if (userId && (!activeWorkspaceId || loadedContextRef.current.workspaceId !== activeWorkspaceId)) return;
    if (!guardContentEdit()) return;
    const target = deletedTasks.find((x) => x.id === id);
    if (!target) return;
    const restored = { ...target, status, updatedAt: Date.now() };

    return runOptimisticMutation({
      apply: () => {
        setDeletedTasks((prev) => prev.filter((x) => x.id !== id));
        setTasks((prev) => [...prev, restored]);
      },
      persist: () =>
        userId ? taskService.updateTaskDB(id, { status, updated_at: new Date().toISOString() }, null, activeWorkspaceId) : Promise.resolve(),
      rollback: () => {
        if (epoch !== mutationContextEpochRef.current) return;
        setDeletedTasks((prev) => [...prev, target]);
        setTasks((prev) => prev.filter((x) => x.id !== id));
      },
      onError: reportError,
      errorMessage: "Úkol se nepodařilo obnovit",
    });
  }, [deletedTasks, reportError, guardContentEdit, userId, activeWorkspaceId]);

  const hardDeleteTask = useCallback((id) => {
    if (!guardContentEdit()) return;
    const target = deletedTasks.find((x) => x.id === id);
    runOptimisticMutation({
      apply: () => setDeletedTasks((prev) => prev.filter((x) => x.id !== id)),
      persist: () => taskService.deleteTaskDB(id),
      rollback: () => { if (target) setDeletedTasks((prev) => [...prev, target]); },
      onError: reportError,
      errorMessage: "Úkol se nepodařilo permanentně smazat",
    });
  }, [deletedTasks, reportError, guardContentEdit]);

  const uploadAttachment = useCallback(async (file, { taskId = null, projectId = null, noteId = null } = {}) => {
    if (!userId) throw new Error("Not logged in");
    if (!guardContentEdit()) throw new Error("Viewer role — obsah je jen ke čtení.");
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

  // Přepnutí prostoru je transakční: nový prostor se stane aktivním až ve chvíli,
  // kdy jsou načteni jeho členové i všechna data. Při selhání zůstává aktivní
  // původní prostor i s jeho daty (dřív se změnilo activeWorkspaceId, ale
  // zůstala zobrazená data předchozího prostoru). Zápisy během načítání míří
  // do původního prostoru; jejich kontext se zneplatní až při potvrzení přepnutí.
  const switchWorkspace = useCallback(async (wsId) => {
    if (!wsId || !userId) return;
    if (wsId === loadedContextRef.current.workspaceId) {
      // Návrat do zobrazeného prostoru zruší případné rozběhnuté přepnutí jinam.
      if (switchingToWsRef.current) {
        wsLoadTokenRef.current += 1;
        switchingToWsRef.current = null;
        setLoaded(true);
      }
      return;
    }
    const loadToken = ++wsLoadTokenRef.current;
    // Pomalejší přepnutí zahodíme — jinak by přepsalo novější workspace.
    const isStale = () => loadToken !== wsLoadTokenRef.current;
    switchingToWsRef.current = wsId;
    setLoaded(false);
    try {
      const [members, data] = await Promise.all([
        workspaceService.fetchMembers(wsId),
        dbFetchAll(userId, wsId),
      ]);
      if (isStale()) return;

      loadedContextRef.current = { userId, workspaceId: wsId };
      invalidateTaskMutationContext();
      localStorage.setItem("lastWorkspaceId", wsId);
      setActiveWorkspaceIdRaw(wsId);
      setWorkspaceMembers(members);

      const loadedProjects = data.projects || [];
      const loadedTasks = data.tasks || [];
      const loadedNotes = data.notes || [];

      setProjects(loadedProjects.filter((p) => p.status !== "deleted"));
      setDeletedProjects(loadedProjects.filter((p) => p.status === "deleted"));

      const activeLoadedTasks = loadedTasks.filter((t) => t.status !== "deleted");
      tasksRef.current = activeLoadedTasks;
      setTasks(activeLoadedTasks);
      setDeletedTasks(loadedTasks.filter((t) => t.status === "deleted"));
      resetTaskMutationTracker(taskMutationTrackerRef.current);

      setTags(data.tags || []);

      if (data.notesError) {
        const notesErrMsg = data.notesError?.message || "Poznámky se nepodařilo načíst z databáze";
        setNotesLoadError(notesErrMsg);
        setNotes([]);
        setDeletedNotes([]);
        reportError("Poznámky se nepodařilo načíst z databáze", data.notesError);
      } else {
        setNotesLoadError(null);
        setNotes(loadedNotes.filter((n) => n.status !== "deleted"));
        setDeletedNotes(loadedNotes.filter((n) => n.status === "deleted"));
      }

      setAttachments(data.attachments ?? []);
      setQuickTodos(data.quickTodos ?? []);
      setDataLoadedAt(Date.now());
    } catch (e) {
      if (isStale()) return;
      console.error("switchWorkspace error:", e);
      reportError("Prostor se nepodařilo otevřít. Zůstáváš v původním prostoru.", e);
    } finally {
      if (!isStale()) {
        switchingToWsRef.current = null;
        setLoaded(true);
      }
    }
  }, [userId, invalidateTaskMutationContext, reportError]);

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
      throw new Error("Admin pozvánky může vytvářet jen owner workspace.");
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

  // Dokončení nebo přeskočení průvodce: hned lokálně pro tento účet, pak do profilu.
  const completeOnboarding = useCallback(async () => {
    if (!userId) return;
    const at = new Date().toISOString();
    try { localStorage.setItem(onboardingKey(userId), at); } catch { /* omezený prohlížeč */ }
    setOnboarding({ known: true, at });
    try {
      await markOnboardedDB(userId, at);
    } catch (e) {
      console.warn("onboarded_at:", e?.message || e);
    }
  }, [userId]);

  const openNote = useCallback((id) => {
    setPage("notes");
    setOpenNoteId(id);
    setTaskDetail(null);
  }, [setPage]);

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

  const logout = useCallback(async () => {
    try {
      await supabase.auth.signOut();
    } catch (e) {
      console.warn("signOut error", e);
    }
    Object.keys(localStorage).forEach(key => {
      if (key.startsWith("sb-")) localStorage.removeItem(key);
    });
    window.location.reload();
  }, []);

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
    page, selProject, taskDetail, search, dashFilter, tasksPageFilter, openNoteId, cmdOpen,
    isMobile, errorQueue, userId, userEmail, isSystemAdmin, systemAdminKnown, undoAvailable, canEditContent, canDeleteProject,
    setDk, updateUiSettings, saveAppearance, settingsStatus, reloadSettings, setLoadError, setLoaded, updateProfileDisplayName, pushUndo, popUndo,
    addProject, updateProject, deleteProject, restoreProject, hardDeleteProject, reorderProjects,
    pushUndo, popUndo, undoAvailable,
    reorderTasks, addTask, updateTask, deleteTask, restoreTask, hardDeleteTask,
    addTag, updateTag, deleteTag, commitTags, setPage, setTimelineOffsetDays, timelineOffsetDays,
    setSelProject, openProject, setTaskDetail, setSearch, setDashFilter, setTasksPageFilter,
    addNote, updateNote, retryNoteSave, restoreOrphanNoteDraft, deleteNote, restoreNote, hardDeleteNote, openNote, setOpenNoteId,
    addQuickTodo, archiveQuickTodo, restoreQuickTodo, deleteQuickTodo, updateQuickTodo,
    clearArchivedQuickTodos, setCmdOpen, uploadAttachment, deleteAttachment,
    switchWorkspace, createWorkspace, generateInviteLink, acceptInvite, renameWorkspace,
    updateMemberRole, removeMember, leaveWorkspace, fetchWorkspaceInvites, revokeInvite,
    commitTrash, refetchAll, logout, clearErrors, hardDeleteTask, hardDeleteProject, hardDeleteNote]);

  return (
    <AppContext.Provider value={ctx}>
      {children}
    </AppContext.Provider>
  );
}
