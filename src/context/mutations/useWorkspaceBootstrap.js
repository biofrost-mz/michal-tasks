import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../supabase.js";
import { localOnboardedAt, onboardingKey } from "../../onboarding/onboarding.js";
import { markOnboardedDB } from "../../services/onboardingService.js";
import {
  applyRealtimeTaskUpdate,
  resetTaskMutationTracker,
} from "../../utils/taskMutationTracker.js";
import { activityMark, isQuietSince, keepUnsavedNotes, reuseUnchanged } from "../../utils/dataActivity.js";
import { clearSnapshots, quickSession, readSnapshot, requireSession, settleSession } from "../../boot/offlineStart.js";
import { fetchAllRows } from "../../services/fetchAllRows.js";
import { withPending } from "../../offline/outbox.js";
import * as taskService from "../../services/taskService.js";
import * as noteService from "../../services/noteService.js";
import * as projectService from "../../services/projectService.js";
import * as tagService from "../../services/tagService.js";
import * as workspaceService from "../../services/workspaceService.js";

function hasOwn(object, key) {
  return Object.prototype.hasOwnProperty.call(object ?? {}, key);
}

/* ─────────────────────────────────────────────
   DB fetch all (uses service normalizers)
───────────────────────────────────────────── */
export async function dbFetchAll(userId, workspaceId) {
  const rows = (table, column, options) =>
    fetchAllRows(() => supabase.from(table).select("*").eq("workspace_id", workspaceId).order(column, options));
  // Poznámky a přílohy smí selhat samostatně; volající pak nechá na obrazovce, co už tam je.
  const orError = (promise) => promise.then((data) => ({ data, error: null }), (error) => ({ data: [], error }));
  const [projects, rawTasks, tags, qts, { data: notes, error: nErr }, { data: atts, error: aErr }] = await Promise.all([
    rows("projects", "position", { ascending: true, nullsFirst: false }),
    taskService.fetchTasks(workspaceId),
    rows("tags", "created_at", { ascending: true }),
    rows("quick_todos", "created_at", { ascending: false }),
    orError(rows("notes", "updated_at", { ascending: false })),
    orError(rows("attachments", "created_at", { ascending: false })),
  ]);
  if (nErr) console.warn("notes table:", nErr.message);
  if (aErr) console.warn("attachments table:", aErr.message);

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
    attachmentsError: aErr || null,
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

// Zapíše poslední návštěvu, doplní jméno z registrace a zjistí, zda už proběhl průvodce.
async function loadProfile({ userId, userEmail, userDisplayName, isStale, setOnboarding }) {
  await supabase.from("user_profiles").upsert(
    { id: userId, email: userEmail, last_seen_at: new Date().toISOString() },
    { onConflict: "id", ignoreDuplicates: false }
  );
  if (isStale()) return;
  const { data: profileRow, error: profileError } = await supabase
    .from("user_profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();
  if (profileError) console.warn("profile onboarding state:", profileError.message);
  if (isStale()) return;
  // Registration metadata can be older than a name edited in Settings.
  const initialName = typeof userDisplayName === "string" ? userDisplayName.trim() : "";
  if (!profileError && profileRow?.display_name === null && initialName) {
    const { error } = await supabase.from("user_profiles")
      .update({ display_name: initialName })
      .eq("id", userId).is("display_name", null);
    if (error) console.warn("profile name initialization:", error.message);
    if (isStale()) return;
  }
  const inDb = hasOwn(profileRow, "onboarded_at") && profileRow.onboarded_at;
  const locally = localStorage.getItem(onboardingKey(userId));
  const localAt = localOnboardedAt(locally);
  // Bez načteného profilu průvodce raději neukážeme (mohl by se vrátit už nastavenému účtu).
  setOnboarding((prev) => ({ known: !profileError || Boolean(localAt) || prev.known, at: inDb || localAt || prev.at || null }));
  if (inDb || locally) {
    localStorage.setItem("mt3:onboarding_done", "1");
    window.dispatchEvent(new Event("mt3:onboarding_done"));
  }
}

// Auth session, bootstrap dat prostoru, transakční přepínání workspace,
// onboarding a odhlášení — vyštěpeno z AppContextu.
export function useWorkspaceBootstrap({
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
  retryDelay = 1500,
}) {
  const [session, setSession] = useState(null);
  const userId = session?.user?.id ?? null;
  const userEmail = session?.user?.email ?? null;
  const userDisplayName = session?.user?.user_metadata?.display_name ?? null;
  const [isSystemAdmin, setIsSystemAdmin] = useState(false);
  // Pro kterého uživatele už ověření správce doběhlo (přímé otevření #admin čeká na výsledek).
  const [systemAdminCheckedFor, setSystemAdminCheckedFor] = useState(null);
  const systemAdminKnown = Boolean(userId) && systemAdminCheckedFor === userId;

  // Monotónní token pro všechna workspace-load načítání (initial load i switch).
  // Každé nové načtení token zvýší; starší (pomalejší) odpověď se zahodí a
  // nepřepíše novější stav — jinak by rychlé A→B→A přepínání ukázalo cizí data.
  const wsLoadTokenRef = useRef(0);

  // Cíl právě rozběhnutého přepnutí prostoru (null = žádné neprobíhá).
  const switchingToWsRef = useRef(null);

  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [dataLoadedAt, setDataLoadedAt] = useState(null);
  // První spuštění (etapa 7): known = profil načten, at = kdy uživatel dokončil/přeskočil průvodce.
  const [onboarding, setOnboarding] = useState({ known: false, at: null }); // čas posledního úspěšného načtení (offline lišta)
  const [notesLoadError, setNotesLoadError] = useState(null);
  const [refreshCount, setRefreshCount] = useState(0);
  const refetchAll = useCallback(() => setRefreshCount((c) => c + 1), []);

  // Jediné místo, kde se stažená data prostoru promítnou do stavu. Ve stejném prostoru
  // se zachovají rozběhnuté změny úkolů a poznámky s neuloženým textem.
  const applyData = useCallback((loadedData, { sameContext }) => {
    // Změny čekající na odeslání mají přednost před staženým stavem.
    const data = withPending(loadedContextRef.current, loadedData);
    const merge = (next) => (prev) => (sameContext ? reuseUnchanged(prev, next) : next);
    const loadedProjects = data.projects || [];
    const loadedTasks = data.tasks || [];
    const loadedNotes = data.notes || [];

    setProjects(merge(loadedProjects.filter((p) => p.status !== "deleted")));
    setDeletedProjects(merge(loadedProjects.filter((p) => p.status === "deleted")));

    let activeTasks = loadedTasks.filter((t) => t.status !== "deleted");
    if (sameContext) {
      activeTasks = reuseUnchanged(
        tasksRef.current,
        activeTasks.map((t) => applyRealtimeTaskUpdate(taskMutationTrackerRef.current, t)),
      );
    } else {
      resetTaskMutationTracker(taskMutationTrackerRef.current);
    }
    tasksRef.current = activeTasks;
    setTasks(activeTasks);
    setDeletedTasks(merge(loadedTasks.filter((t) => t.status === "deleted")));
    setTags(merge(data.tags || []));

    if (data.notesError) {
      setNotesLoadError(data.notesError?.message || "Poznámky se nepodařilo načíst z databáze");
      if (!sameContext) {
        setNotes([]);
        setDeletedNotes([]);
      }
      reportError("Poznámky se nepodařilo načíst z databáze", data.notesError);
    } else {
      const activeNotes = loadedNotes.filter((n) => n.status !== "deleted");
      setNotesLoadError(null);
      setNotes((prev) => (sameContext ? reuseUnchanged(prev, keepUnsavedNotes(prev, activeNotes)) : activeNotes));
      setDeletedNotes(merge(loadedNotes.filter((n) => n.status === "deleted")));
    }

    if (data.attachmentsError) {
      if (!sameContext) setAttachments([]);
      reportError("Přílohy se nepodařilo načíst", data.attachmentsError);
    } else setAttachments(merge(data.attachments ?? []));
    setQuickTodos(merge(data.quickTodos ?? []));
  }, [reportError, loadedContextRef, tasksRef, taskMutationTrackerRef, setProjects, setDeletedProjects, setTasks, setDeletedTasks,
    setTags, setNotes, setDeletedNotes, setAttachments, setQuickTodos]);

  // Obnova na pozadí po návratu do aplikace: bez načítací obrazovky a bez hlášek.
  // Vrací true, když se na obrazovku dostala čerstvá data.
  const refreshingRef = useRef(null);
  const refreshSilently = useCallback(({ retryDelay = 1500 } = {}) => {
    if (refreshingRef.current) return refreshingRef.current;
    const { userId: loadedUser, workspaceId } = loadedContextRef.current;
    if (!userId || loadedUser !== userId || !workspaceId) return Promise.resolve(false);
    const token = wsLoadTokenRef.current;
    const isStale = () => token !== wsLoadTokenRef.current
      || loadedContextRef.current.userId !== userId
      || loadedContextRef.current.workspaceId !== workspaceId;
    const run = (async () => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        if (attempt) await new Promise((resolve) => setTimeout(resolve, retryDelay));
        if (isStale()) return false;
        const mark = activityMark();
        if (!isQuietSince(mark)) continue;
        try {
          await requireSession(supabase.auth, userId);
          const [members, data] = await Promise.all([
            workspaceService.fetchMembers(workspaceId),
            dbFetchAll(userId, workspaceId),
          ]);
          if (isStale()) return false;
          if (!isQuietSince(mark)) continue;
          if (data.notesError || data.attachmentsError) return false;
          setWorkspaceMembers(members);
          applyData(data, { sameContext: true });
          setDataLoadedAt(Date.now());
          return true;
        } catch (e) {
          console.warn("silent refresh:", e?.message || e);
          return false;
        }
      }
      return false;
    })().finally(() => { refreshingRef.current = null; });
    refreshingRef.current = run;
    return run;
  }, [userId, loadedContextRef, applyData, setWorkspaceMembers]);

  // Auth session (Supabase)
  useEffect(() => {
    let settled = false;
    settleSession(supabase.auth).then(({ session: verified, invalid }) => {
      settled = true;
      // Neplatný klíč: uklidit úložiště a vyžádat nové přihlášení.
      if (invalid) supabase.auth.signOut();
      setSession(verified);
    });
    // Známé zařízení nečeká na ověření klíče po síti, poslední stav ukáže hned.
    quickSession(supabase.auth).then((known) => { if (known && !settled) setSession(known); });
    const { data: sub } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (event === "TOKEN_REFRESHED" || event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
        setSession(newSession ?? null);
      }
      if (event === "SIGNED_OUT") clearSnapshots();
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
      let fromDevice = false;
      try {
        const snapshot = loadedContextRef.current.workspaceId ? null : await readSnapshot(userId);
        if (isStale()) return;
        if (snapshot) {
          fromDevice = true;
          invalidateTaskMutationContext();
          loadedContextRef.current = { userId, workspaceId: snapshot.workspaceId };
          setWorkspaces(snapshot.workspaces);
          setActiveWorkspaceIdRaw(snapshot.workspaceId);
          setWorkspaceMembers(snapshot.members);
          setOnboarding({ known: Boolean(snapshot.onboardedAt), at: snapshot.onboardedAt });
          applyData(snapshot.data, { sameContext: false });
          setDataLoadedAt(snapshot.savedAt);
          setLoaded(true);
        } else setLoaded(false);
        setLoadError(null);
        await requireSession(supabase.auth, userId);
        if (isStale()) return;
        // Profil a průvodce jedou souběžně, data na ně nečekají.
        const profile = loadProfile({ userId, userEmail, userDisplayName, isStale, setOnboarding })
          .catch((e) => console.warn("profile:", e?.message || e));
        let wsList = await workspaceService.fetchWorkspaces(userId);
        if (isStale()) return;
        if (!wsList.length) {
          // Nový účet: osobní prostor se zakládá až po profilu.
          await profile;
          if (isStale()) return;
          await workspaceService.ensurePersonalWorkspace(userId);
          wsList = await workspaceService.fetchWorkspaces(userId);
          if (isStale()) return;
        }
        if (!wsList.length) throw new Error("Prostor se nepodařilo založit.");
        setWorkspaces(wsList);
        const personalWsId = wsList.reduce((first, w) => ((w.joinedAt ?? 0) < (first.joinedAt ?? 0) ? w : first)).id;
        const savedWsId = localStorage.getItem("lastWorkspaceId");
        const wsId = savedWsId && wsList.find((w) => w.id === savedWsId) ? savedWsId : personalWsId;
        const loadSpace = () => Promise.all([workspaceService.fetchMembers(wsId), dbFetchAll(userId, wsId)]);
        let normalized;
        let data;
        for (let attempt = 0; ; attempt += 1) {
          const mark = activityMark();
          [normalized, data] = await loadSpace();
          if (isStale()) return;
          if (!fromDevice || isQuietSince(mark)) break;
          // Uživatel mezitím něco změnil: starší stažená data by to přepsala.
          if (attempt >= 5) return;
          await new Promise((resolve) => setTimeout(resolve, retryDelay));
          if (isStale()) return;
        }
        // Ukázková data jsou jen pohodlí: jejich selhání nesmí zablokovat načtení prostoru.
        if (!fromDevice && (!data.projects.length || !data.tags.length)) {
          try {
            await workspaceService.seedIfEmpty(userId, wsId);
            [normalized, data] = await loadSpace();
          } catch (seedError) {
            console.warn("seedIfEmpty:", seedError?.message || seedError);
          }
          if (isStale()) return;
        }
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
        applyData(data, { sameContext: isSameContext });
        setDataLoadedAt(Date.now());
      } catch (e) {
        if (isStale()) return;
        console.error("load error:", e);
        if (fromDevice && !navigator.onLine) return; // stav ukazuje offline lišta
        if (!fromDevice) setLoadError(e?.message || "Nepodařilo se načíst data");
        // Už zobrazená data zůstávají; uživatel musí vědět, že se neobnovila.
        if (loadedContextRef.current.workspaceId) reportError("Data se nepodařilo obnovit. Zobrazuji naposledy načtená.", e);
      } finally {
        if (!isStale()) setLoaded(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    userId,
    userEmail,
    userDisplayName,
    refreshCount,
    invalidateTaskMutationContext,
    reportError,
    loadedContextRef,
    applyData,
    retryDelay,
    setWorkspaces,
    setActiveWorkspaceIdRaw,
    setWorkspaceMembers,
  ]);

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
      await requireSession(supabase.auth, userId);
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

      applyData(data, { sameContext: false });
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
  }, [
    userId,
    invalidateTaskMutationContext,
    reportError,
    loadedContextRef,
    applyData,
    setActiveWorkspaceIdRaw,
    setWorkspaceMembers,
  ]);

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

  const logout = useCallback(async () => {
    try {
      await supabase.auth.signOut();
    } catch (e) {
      console.warn("signOut error", e);
    }
    loadedContextRef.current = { userId: null, workspaceId: null };
    invalidateTaskMutationContext();
    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith("sb-")) localStorage.removeItem(key);
    });
    await clearSnapshots(); // až po klíčích: bez nich se už nic neuloží (useSnapshotSaver)
    if (typeof window !== "undefined" && typeof window.location?.reload === "function") {
      window.location.reload();
    }
  }, [loadedContextRef, invalidateTaskMutationContext]);

  return {
    session,
    userId,
    userEmail,
    userDisplayName,
    isSystemAdmin,
    systemAdminKnown,
    loaded,
    setLoaded,
    loadError,
    setLoadError,
    dataLoadedAt,
    onboarding,
    notesLoadError,
    setNotesLoadError,
    refetchAll,
    refreshSilently,
    switchWorkspace,
    completeOnboarding,
    logout,
  };
}
