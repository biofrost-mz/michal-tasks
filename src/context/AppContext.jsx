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
import theme from "../theme.js";
import { uuid4, useDebouncedEffect, setGlobalProjects } from "../utils.js";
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

/* ─────────────────────────────────────────────
   Storage keys
───────────────────────────────────────────── */
const SK = {
  SETTINGS: "mt3:settings",
};

const DEFAULT_UI_SETTINGS = {
  themeMode: "dark",
  accent: "amber",
  density: "comfortable",
  reducedMotion: false,
  defaultPage: "dashboard",
};

const ACCENT_THEMES = {
  amber: {
    label: "Amber",
    dark: { accent: "#e3a850", accent2: "#d4923a", rgb: "227, 168, 80", soft: "rgba(227, 168, 80, 0.10)", glow: "rgba(227, 168, 80, 0.25)" },
    light: { accent: "#c58a36", accent2: "#b07a2d", rgb: "197, 138, 54", soft: "rgba(197, 138, 54, 0.08)", glow: "rgba(197, 138, 54, 0.20)" },
  },
  emerald: {
    label: "Emerald",
    dark: { accent: "#34d399", accent2: "#10b981", rgb: "52, 211, 153", soft: "rgba(52, 211, 153, 0.11)", glow: "rgba(52, 211, 153, 0.24)" },
    light: { accent: "#059669", accent2: "#047857", rgb: "5, 150, 105", soft: "rgba(5, 150, 105, 0.09)", glow: "rgba(5, 150, 105, 0.18)" },
  },
  sky: {
    label: "Sky",
    dark: { accent: "#38bdf8", accent2: "#0ea5e9", rgb: "56, 189, 248", soft: "rgba(56, 189, 248, 0.12)", glow: "rgba(56, 189, 248, 0.24)" },
    light: { accent: "#0284c7", accent2: "#0369a1", rgb: "2, 132, 199", soft: "rgba(2, 132, 199, 0.09)", glow: "rgba(2, 132, 199, 0.18)" },
  },
  rose: {
    label: "Rose",
    dark: { accent: "#fb7185", accent2: "#f43f5e", rgb: "251, 113, 133", soft: "rgba(251, 113, 133, 0.11)", glow: "rgba(251, 113, 133, 0.23)" },
    light: { accent: "#e11d48", accent2: "#be123c", rgb: "225, 29, 72", soft: "rgba(225, 29, 72, 0.08)", glow: "rgba(225, 29, 72, 0.16)" },
  },
  violet: {
    label: "Violet",
    dark: { accent: "#a78bfa", accent2: "#8b5cf6", rgb: "167, 139, 250", soft: "rgba(167, 139, 250, 0.11)", glow: "rgba(167, 139, 250, 0.22)" },
    light: { accent: "#7c3aed", accent2: "#6d28d9", rgb: "124, 58, 237", soft: "rgba(124, 58, 237, 0.08)", glow: "rgba(124, 58, 237, 0.16)" },
  },
  slate: {
    label: "Slate",
    dark: { accent: "#cbd5e1", accent2: "#94a3b8", rgb: "203, 213, 225", soft: "rgba(203, 213, 225, 0.10)", glow: "rgba(203, 213, 225, 0.16)" },
    light: { accent: "#475569", accent2: "#334155", rgb: "71, 85, 105", soft: "rgba(71, 85, 105, 0.08)", glow: "rgba(71, 85, 105, 0.12)" },
  },
};

const VALID_PAGES = new Set(["dashboard", "tasks", "quick-todos", "projects", "timeline", "notes"]);

function localDateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function normalizeUiSettings(raw) {
  const migratedTheme = raw?.themeMode || (typeof raw?.dk === "boolean" ? (raw.dk ? "dark" : "light") : DEFAULT_UI_SETTINGS.themeMode);
  return {
    ...DEFAULT_UI_SETTINGS,
    ...raw,
    themeMode: ["dark", "light", "system"].includes(migratedTheme) ? migratedTheme : DEFAULT_UI_SETTINGS.themeMode,
    accent: ACCENT_THEMES[raw?.accent] ? raw.accent : DEFAULT_UI_SETTINGS.accent,
    density: ["comfortable", "compact"].includes(raw?.density) ? raw.density : DEFAULT_UI_SETTINGS.density,
    reducedMotion: !!raw?.reducedMotion,
    defaultPage: VALID_PAGES.has(raw?.defaultPage) ? raw.defaultPage : DEFAULT_UI_SETTINGS.defaultPage,
  };
}

function systemPrefersDark() {
  if (typeof window === "undefined" || !window.matchMedia) return true;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function resolveThemeMode(mode) {
  return mode === "system" ? systemPrefersDark() : mode !== "light";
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

// Storage adapter: optional window.storage -> localStorage
const storage = {
  async get(key) {
    if (typeof window !== "undefined" && window.storage?.get) {
      const r = await window.storage.get(key);
      return r?.value ?? null;
    }
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  async set(key, value) {
    if (typeof window !== "undefined" && window.storage?.set) {
      await window.storage.set(key, value);
      return;
    }
    try {
      localStorage.setItem(key, value);
    } catch {
      // Storage can be unavailable in private/sandboxed browser contexts.
    }
  },
};

async function load(key, fallback = null) {
  try {
    const raw = await storage.get(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}
async function save(key, val) {
  try {
    await storage.set(key, JSON.stringify(val));
  } catch (e) {
    console.error(e);
  }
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
  const [uiSettings, setUiSettings] = useState(DEFAULT_UI_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [dk, setDkRaw] = useState(true);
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

  // Monotónní token pro všechna workspace-load načítání (initial load i switch).
  // Každé nové načtení token zvýší; starší (pomalejší) odpověď se zahodí a
  // nepřepíše novější stav — jinak by rychlé A→B→A přepínání ukázalo cizí data.
  const wsLoadTokenRef = useRef(0);

  const switchingToWsRef = useRef(null);
  const setActiveWorkspaceId = useCallback(async (wsId) => {
    setActiveWorkspaceIdRaw(wsId);
    if (wsId) {
      localStorage.setItem("lastWorkspaceId", wsId);
      switchingToWsRef.current = wsId;
      const normalized = await workspaceService.fetchMembers(wsId);
      if (switchingToWsRef.current === wsId) {
        setWorkspaceMembers(normalized);
      }
    } else {
      switchingToWsRef.current = null;
      setWorkspaceMembers([]);
    }
  }, []);

  const [openNoteId, setOpenNoteId] = useState(null);
  const [cmdOpen, setCmdOpen] = useState(false);

  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(null);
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
      if (error) {
        setIsSystemAdmin(isSystemAdminEmail(userEmail));
        return;
      }
      setIsSystemAdmin(Boolean(data));
    })();
    return () => { cancelled = true; };
  }, [userId, userEmail]);

  const updateUiSettings = useCallback((patch) => {
    setUiSettings((prev) => normalizeUiSettings({
      ...prev,
      ...(typeof patch === "function" ? patch(prev) : patch),
    }));
  }, []);

  const setDk = useCallback((next) => {
    setDkRaw((prev) => {
      const resolved = typeof next === "function" ? next(prev) : next;
      setUiSettings((current) => normalizeUiSettings({
        ...current,
        themeMode: resolved ? "dark" : "light",
      }));
      return resolved;
    });
  }, []);

  // Load UI settings
  useEffect(() => {
    (async () => {
      const s = normalizeUiSettings(await load(SK.SETTINGS, DEFAULT_UI_SETTINGS));
      setUiSettings(s);
      setDkRaw(resolveThemeMode(s.themeMode));
      if (s.defaultPage !== "dashboard") {
        const parsed = parseHash();
        if (!parsed.page) {
          setPage(s.defaultPage);
        }
      }
      setSettingsLoaded(true);
    })();
  }, [setPage]);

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

  // Sync theme class + CSS tokens to document.documentElement
  useEffect(() => {
    const root = document.documentElement;
    if (dk) {
      root.classList.add("dark");
      root.classList.remove("light");
    } else {
      root.classList.add("light");
      root.classList.remove("dark");
    }

    // Accent tokeny (přepíší fallback v tokens.css)
    const palette = ACCENT_THEMES[uiSettings.accent]?.[dk ? "dark" : "light"] || ACCENT_THEMES.amber[dk ? "dark" : "light"];
    root.style.setProperty("--accent", palette.accent);
    root.style.setProperty("--accent-2", palette.accent2);
    root.style.setProperty("--accent-rgb", palette.rgb);
    root.style.setProperty("--accent-soft", palette.soft);
    root.style.setProperty("--accent-glow", palette.glow);

    // Color tokeny — nastavíme inline aby přebily tokens.css pro daný mód
    // (tokens.css řeší .dark/.light, tady jen accent-dependent border-h)
    root.style.setProperty("--border-h",
      dk
        ? `color-mix(in srgb, ${palette.accent} 28%, transparent)`
        : `color-mix(in srgb, ${palette.accent} 35%, transparent)`
    );

    root.dataset.density = uiSettings.density;
    root.dataset.motion = uiSettings.reducedMotion ? "reduced" : "full";
  }, [dk, uiSettings.accent, uiSettings.density, uiSettings.reducedMotion]);

  useEffect(() => {
    if (uiSettings.themeMode !== "system" || typeof window === "undefined") return undefined;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handleSystemTheme = (event) => setDkRaw(event.matches);
    setDkRaw(mq.matches);
    mq.addEventListener("change", handleSystemTheme);
    return () => mq.removeEventListener("change", handleSystemTheme);
  }, [uiSettings.themeMode]);

  // Load from Supabase after login
  useEffect(() => {
    if (!userId) {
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
    const timeout = setTimeout(() => {
      if (!isStale()) setLoadError("Načítání trvá déle než obvykle. Data se stále načítají.");
    }, 10_000);

    (async () => {
      try {
        setLoaded(false);
        setLoadError(null);
        await supabase.from("user_profiles").upsert(
          {
            id: userId,
            email: userEmail,
            last_seen_at: new Date().toISOString(),
            ...(userDisplayName ? { display_name: userDisplayName } : {})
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
        const userOnboardedInDb = hasOwn(profileRow, "onboarded_at") && profileRow.onboarded_at;
        const userOnboardedLocally = localStorage.getItem(`mt3:onboarding_done:${userId}`);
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
        const isSameContext =
          loadedContextRef.current.userId === userId
          && loadedContextRef.current.workspaceId === wsId;
        if (!isSameContext) {
          invalidateTaskMutationContext();
          loadedContextRef.current = { userId, workspaceId: wsId };
        }
        setActiveWorkspaceIdRaw(wsId);
        if (wsId !== personalWsId) localStorage.setItem("lastWorkspaceId", wsId);
        const normalized = await workspaceService.fetchMembers(wsId);
        setWorkspaceMembers(normalized);
        await workspaceService.seedIfEmpty(userId, wsId);
        const data = await dbFetchAll(userId, wsId);
        if (isStale()) return;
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
      } catch (e) {
        if (isStale()) return;
        console.error("load error:", e);
        setLoadError(e?.message || "Nepodařilo se načíst data");
      } finally {
        clearTimeout(timeout);
        if (!isStale()) setLoaded(true);
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(timeout);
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

  // Save UI preferences
  useDebouncedEffect(() => {
    if (settingsLoaded) save(SK.SETTINGS, uiSettings);
  }, [uiSettings, settingsLoaded], 350);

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
  });

  // Přeuspořádání úkolů — přijme nové pole úkolů v požadovaném pořadí
  const reorderTasks = useCallback((orderedTasks) => {
    if (!guardContentEdit()) return;
    const prevTasks = tasksRef.current;
    const updated = orderedTasks.map((tk, i) => ({ ...tk, position: (i + 1) * 1000 }));
    setTasks((prev) => {
      const updatedMap = new Map(updated.map((tk) => [tk.id, tk]));
      return prev.map((tk) => updatedMap.has(tk.id) ? updatedMap.get(tk.id) : tk);
    });
    (async () => {
      try {
        await taskService.updateTaskPositions(updated);
      } catch {
        // Rollback na původní pořadí + hlášení; jinak by se UI tiše rozešlo s DB.
        setTasks(prevTasks);
        reportError("Pořadí úkolů se nepodařilo uložit");
      }
    })();
  }, [reportError, guardContentEdit]);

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
      completedAt: null,
      starred: !!task?.starred,
      recurrence: task?.recurrence ?? null,
      remindAt: task?.remindAt ?? null,
      assigneeUserId: task?.assigneeUserId ?? null,
      waitingFor: task?.waitingFor ?? null,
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
            await taskService.insertTaskTags(tsk.id, tsk.tagIds, userId);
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
                persist: () => taskService.updateTaskDB(id, effectiveDbPayload),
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
    (id) => {
      if (!guardContentEdit()) return;
      const target = tasksRef.current.find((x) => x.id === id) ?? null;
      if (!target) return;
      const updated = { ...target, status: "deleted", updatedAt: Date.now() };

      if (taskDetail === id) setTaskDetail(null);
      runOptimisticMutation({
        apply: () => {
          setTasks((p) => p.filter((x) => x.id !== id));
          setDeletedTasks((prev) => [...prev, updated]);
        },
        persist: () =>
          taskService.updateTaskDB(id, { status: "deleted", updated_at: new Date().toISOString() }),
        rollback: () => {
          setTasks((p) => [...p, target]);
          setDeletedTasks((prev) => prev.filter((x) => x.id !== id));
        },
        onError: reportError,
        errorMessage: "Úkol se nepodařilo přesunout do koše",
      });

      const snapshot = { ...target };
      pushUndo(`"${snapshot.title?.slice(0, 40) || "Bez názvu"}"`, () => runOptimisticMutation({
        apply: () => {
          setDeletedTasks((prev) => prev.filter((x) => x.id !== snapshot.id));
          setTasks((prev) => [...prev, { ...snapshot, status: "todo", updatedAt: Date.now() }]);
        },
        persist: () => taskService.updateTaskDB(snapshot.id, { status: "todo", updated_at: new Date().toISOString() }),
        rollback: () => setTasks((prev) => prev.filter((t) => t.id !== snapshot.id)),
        onError: reportError,
      }));
      toast("Úkol přesunut do koše · Cmd+Z pro vrácení", "success");
    },
    [taskDetail, reportError, toast, pushUndo, guardContentEdit]
  );

  // CRUD — Tags (vyštěpeno do useTagMutations)
  const { addTag, updateTag, deleteTag } = useTagMutations({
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

  const restoreTask = useCallback((id) => {
    if (!guardContentEdit()) return;
    const target = deletedTasks.find((x) => x.id === id);
    if (!target) return;
    const restored = { ...target, status: "todo", updatedAt: Date.now() };

    runOptimisticMutation({
      apply: () => {
        setDeletedTasks((prev) => prev.filter((x) => x.id !== id));
        setTasks((prev) => [...prev, restored]);
      },
      persist: () =>
        taskService.updateTaskDB(id, { status: "todo", updated_at: new Date().toISOString() }),
      rollback: () => {
        setDeletedTasks((prev) => [...prev, target]);
        setTasks((prev) => prev.filter((x) => x.id !== id));
      },
      onError: reportError,
      errorMessage: "Úkol se nepodařilo obnovit",
    });
  }, [deletedTasks, reportError, guardContentEdit]);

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

  const switchWorkspace = useCallback(async (wsId) => {
    if (wsId === activeWorkspaceId) return;
    loadedContextRef.current = { userId, workspaceId: wsId };
    invalidateTaskMutationContext();
    const loadToken = ++wsLoadTokenRef.current;
    const isStale = () => loadToken !== wsLoadTokenRef.current;
    setLoaded(false);
    setNotes([]);
    setDeletedNotes([]);
    setNotesLoadError(null);
    try {
      await setActiveWorkspaceId(wsId);
      const data = await dbFetchAll(userId, wsId);
      // Pomalejší přepnutí zahodíme — jinak by přepsalo novější workspace.
      if (isStale()) return;
      const loadedProjects = data.projects || [];
      const loadedTasks = data.tasks || [];
      const loadedNotes = data.notes || [];

      setProjects(loadedProjects.filter((p) => p.status !== "deleted"));
      setDeletedProjects(loadedProjects.filter((p) => p.status === "deleted"));

      setTasks(loadedTasks.filter((t) => t.status !== "deleted"));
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
    } catch (e) {
      if (isStale()) return;
      console.error("switchWorkspace error:", e);
    } finally {
      if (!isStale()) setLoaded(true);
    }
  }, [userId, activeWorkspaceId, setActiveWorkspaceId, invalidateTaskMutationContext, reportError]);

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
    setWorkspaceMembers((prev) => prev.map((m) => m.userId === memberUserId ? { ...m, role } : m));
  }, [activeWorkspaceId, myMembership?.role, workspaceMembers]);

  const removeMember = useCallback(async (memberUserId) => {
    if (!activeWorkspaceId) return;
    const targetMember = workspaceMembers.find((m) => m.userId === memberUserId);
    if (!targetMember || !canRemoveMember(myMembership?.role, targetMember.role, { isSelf: memberUserId === userId })) {
      throw new Error("Na odebrání tohoto člena nemáš oprávnění.");
    }
    await workspaceService.removeWorkspaceMember(activeWorkspaceId, memberUserId);
    setWorkspaceMembers((prev) => prev.filter((m) => m.userId !== memberUserId));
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

  const fetchWorkspaceInvites = useCallback(async () => {
    if (!activeWorkspaceId) return [];
    return workspaceService.fetchWorkspaceInvites(activeWorkspaceId);
  }, [activeWorkspaceId]);

  const revokeInvite = useCallback(async (inviteId) => {
    await workspaceService.revokeWorkspaceInvite(inviteId);
  }, []);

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

  // Handle invite token from URL on login
  useEffect(() => {
    if (!userId || !loaded) return;
    const params = new URLSearchParams(window.location.search);
    const token = params.get("invite");
    if (!token) return;
    (async () => {
      try {
        const wsId = await acceptInvite(token);
        const wsList = await workspaceService.fetchWorkspaces(userId);
        setWorkspaces(wsList);
        await switchWorkspace(wsId);
        window.history.replaceState({}, "", window.location.pathname);
      } catch (e) {
        console.error("invite accept error:", e);
      }
    })();
  }, [userId, loaded, acceptInvite, switchWorkspace]);

  const openNote = useCallback((id) => {
    setPage("notes");
    setOpenNoteId(id);
    setTaskDetail(null);
  }, [setPage]);

  const updateProfileDisplayName = useCallback(async (displayName) => {
    const trimmed = displayName.trim();
    if (!trimmed) return;
    if (!userId) return;
    const { error } = await supabase.from("user_profiles").upsert(
      { id: userId, display_name: trimmed, email: session?.user?.email },
      { onConflict: "id" }
    );
    if (error) throw error;
    setWorkspaceMembers((prev) =>
      prev.map((m) => (m.userId === userId ? { ...m, displayName: trimmed } : m))
    );
  }, [userId, session]);

  const t = theme(dk, uiSettings.accent);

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
    updateUiSettings,
    accentThemes: ACCENT_THEMES,
    loaded,
    loadError,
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
    logout,
    // Error queue
    errorQueue,
    clearErrors,
    // Koš — AdminPage čte `trash` + `permanentlyDelete*`; mapujeme na interní deleted*/hardDelete*
    trash: { tasks: deletedTasks, projects: deletedProjects, notes: deletedNotes },
    permanentlyDeleteTask: hardDeleteTask,
    permanentlyDeleteProject: hardDeleteProject,
    permanentlyDeleteNote: hardDeleteNote,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [t, dk, uiSettings, loaded, loadError, notesLoadError, projects, deletedProjects, tasks, deletedTasks, tags,
    notes, deletedNotes, quickTodos, attachments, workspaces, activeWorkspaceId, workspaceMembers,
    page, selProject, taskDetail, search, dashFilter, tasksPageFilter, openNoteId, cmdOpen,
    isMobile, errorQueue, userId, userEmail, isSystemAdmin, undoAvailable, canEditContent,
    setDk, updateUiSettings, setLoadError, setLoaded, updateProfileDisplayName, pushUndo, popUndo,
    addProject, updateProject, deleteProject, restoreProject, hardDeleteProject, reorderProjects,
    pushUndo, popUndo, undoAvailable,
    reorderTasks, addTask, updateTask, deleteTask, restoreTask, hardDeleteTask,
    addTag, updateTag, deleteTag, setPage, setTimelineOffsetDays, timelineOffsetDays,
    setSelProject, openProject, setTaskDetail, setSearch, setDashFilter, setTasksPageFilter,
    addNote, updateNote, retryNoteSave, restoreOrphanNoteDraft, deleteNote, restoreNote, hardDeleteNote, openNote, setOpenNoteId,
    addQuickTodo, archiveQuickTodo, restoreQuickTodo, deleteQuickTodo, updateQuickTodo,
    clearArchivedQuickTodos, setCmdOpen, uploadAttachment, deleteAttachment,
    switchWorkspace, createWorkspace, generateInviteLink, acceptInvite, renameWorkspace,
    updateMemberRole, removeMember, leaveWorkspace, fetchWorkspaceInvites, revokeInvite,
    refetchAll, logout, clearErrors, hardDeleteTask, hardDeleteProject, hardDeleteNote]);

  return (
    <AppContext.Provider value={ctx}>
      {children}
    </AppContext.Provider>
  );
}
