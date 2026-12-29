import { useCallback, useEffect, useRef, useState } from "react";
import { uuid4 } from "../../utils.js";
import { runOptimisticMutation } from "../../utils/optimistic.js";
import {
  beginTaskMutation,
  commitTaskMutation,
  getTaskMutationBase,
  mergeIntoTaskMutationBase,
  rollbackTaskMutation,
  updatePendingTaskMutationPatch,
} from "../../utils/taskMutationTracker.js";
import * as taskService from "../../services/taskService.js";
import { localToday, nextOccurrence, shouldCreateRecurringTask } from "../../services/recurrenceService.js";
import { recordSync, transient } from "../../offline/syncLog.js";
import { STATUSES } from "../../constants.js";
import { formatDate } from "../../locale.js";
import { saveOrQueue } from "../../offline/outbox.js";
import { listUnsavedTasks, putUnsavedTask, removeUnsavedTask } from "../../utils/unsavedTasks.js";

function localDateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function buildTaskMutationData(rawPatch, baseTask) {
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

// Mutace úkolů, vyštěpené z AppContextu. Stav, refy (tasksRef, tracker, fronta)
// a settery zůstávají v AppContextu kvůli realtime a přepínání workspace.
export function useTaskMutations({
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
  guardContentEdit = () => true,
}) {
  // Neodeslané úkoly: záznam v zařízení vzniká před odesláním, takže přežije i zavření
  // aplikace. Uživateli se ukáže, až když odeslání selže nebo zůstane z minula.
  const [unsavedTasks, setUnsavedTasks] = useState([]);
  const sendingRef = useRef(new Map()); // id → rozběhnuté odesílání nového úkolu
  const unsavedScopeRef = useRef("");
  const retryingRef = useRef(null);
  unsavedScopeRef.current = `${userId}:${activeWorkspaceId}`;
  useEffect(() => {
    setUnsavedTasks(userId && activeWorkspaceId
      ? listUnsavedTasks(userId, activeWorkspaceId).filter((t) => !sendingRef.current.has(t.id))
      : []);
  }, [userId, activeWorkspaceId]);

  const persistNewTask = useCallback(async (task, recover) => {
    const scope = `${userId}:${activeWorkspaceId}`;
    let finish;
    if (recover) {
      sendingRef.current.set(task.id, new Promise((resolve) => { finish = resolve; }));
      putUnsavedTask(userId, activeWorkspaceId, task);
    }
    try {
      try {
        await taskService.insertTask(task, userId, activeWorkspaceId);
      } catch (error) {
        // Server úkol má a ztratila se jen odpověď na dřívější pokus.
        if (!recover || error?.code !== "23505") throw error;
      }
      let tagsPersisted = true;
      if (task.tagIds?.length) {
        try {
          tagsPersisted = (await taskService.insertTaskTags(task.id, task.tagIds, userId)) !== false;
        } catch (tagErr) {
          tagsPersisted = false;
          console.warn("insertTaskTags failed after task insert:", tagErr);
        }
      }
      if (recover) {
        removeUnsavedTask(userId, activeWorkspaceId, task.id);
        if (unsavedScopeRef.current === scope) setUnsavedTasks((p) => p.filter((t) => t.id !== task.id));
      }
      return { id: task.id, taskPersisted: true, tagsPersisted };
    } catch (error) {
      recordSync({ userId, workspaceId: activeWorkspaceId }, { type: "insert" }, error, recover && transient(error));
      if (recover && unsavedScopeRef.current === scope) {
        setUnsavedTasks((p) => [...p.filter((t) => t.id !== task.id), { ...task, retryBlocked: !transient(error) }]);
      }
      throw error;
    } finally {
      sendingRef.current.delete(task.id);
      finish?.();
    }
  }, [userId, activeWorkspaceId]);

  // Zápis změny úkolu. Úkol, který na serveru ještě není, se upraví rovnou v zařízení;
  // ostatní změny bez sítě počkají ve frontě (src/offline/outbox.js).
  const saveTaskChange = useCallback(async (type, id, payload, view, run, before) => {
    if (!userId || !activeWorkspaceId) return run();
    const creating = sendingRef.current.get(id);
    if (creating) await creating;
    const unsent = listUnsavedTasks(userId, activeWorkspaceId).find((t) => t.id === id);
    if (unsent) {
      const next = { ...unsent, ...view };
      putUnsavedTask(userId, activeWorkspaceId, next);
      setUnsavedTasks((p) => p.map((t) => (t.id === id ? next : t)));
      return { queued: true };
    }
    return saveOrQueue({ userId, workspaceId: activeWorkspaceId }, { table: "tasks", type, id, payload, view, before }, run);
  }, [userId, activeWorkspaceId]);

  // Bez sítě zůstane nový úkol v seznamu i v zařízení a odešle se později.
  const persistOrKeep = useCallback(async (task, recover) => {
    try {
      return await persistNewTask(task, recover);
    } catch (error) {
      if (recover && transient(error) && listUnsavedTasks(userId, activeWorkspaceId).some((t) => t.id === task.id)) {
        return { id: task.id, queued: true };
      }
      throw error;
    }
  }, [userId, activeWorkspaceId, persistNewTask]);

  const discardUnsavedTask = useCallback((id) => {
    removeUnsavedTask(userId, activeWorkspaceId, id);
    setUnsavedTasks((p) => p.filter((t) => t.id !== id));
    setTasks((p) => p.filter((t) => t.id !== id));
  }, [userId, activeWorkspaceId, setTasks]);

  const retryUnsavedTasks = useCallback(({ silent = false } = {}) => {
    if (retryingRef.current) return retryingRef.current;
    if (!userId || !activeWorkspaceId) return Promise.resolve({ ok: false });
    // Úložiště je zdroj pravdy (po startu ho stav ještě nemusí mít), stav doplní úkoly,
    // které se do plného úložiště nevešly.
    const stored = listUnsavedTasks(userId, activeWorkspaceId);
    const waiting = [...stored, ...unsavedTasks.filter((t) => !stored.some((s) => s.id === t.id))]
      .filter((t) => !sendingRef.current.has(t.id));
    if (!waiting.length || !guardContentEdit()) return Promise.resolve({ ok: false });
    const epoch = mutationContextEpochRef.current;
    const run = (async () => {
      let saved = 0;
      let failed = 0;
      for (const task of waiting) {
        if (silent && unsavedTasks.some(t => t.id === task.id && t.retryBlocked)) continue;
        const result = await runOptimisticMutation({
          persist: () => persistNewTask(task, true),
          onError: (msg, err) => { if (!silent && epoch === mutationContextEpochRef.current) reportError(msg, err); },
          errorMessage: "Úkol se nepodařilo odeslat",
        });
        if (epoch !== mutationContextEpochRef.current) return { ok: false };
        if (!result.ok) {
          failed += 1;
          if (transient(result.error)) break;
          continue;
        }
        saved += 1;
        setTasks((p) => (p.some((t) => t.id === task.id) ? p : [...p, task]));
      }
      if (saved) toast(saved === 1 ? "Neodeslaný úkol je uložený" : "Neodeslané úkoly jsou uložené", "success");
      return { ok: !failed, saved };
    })().finally(() => { retryingRef.current = null; });
    retryingRef.current = run;
    return run;
  }, [userId, activeWorkspaceId, unsavedTasks, guardContentEdit, mutationContextEpochRef, persistNewTask, reportError, setTasks, toast]);

  // Přeuspořádání úkolů — přijme nové pole úkolů v požadovaném pořadí
  const reorderTasks = useCallback(async (orderedTasks) => {
    if (!guardContentEdit() || (userId && (!activeWorkspaceId ||
        loadedContextRef.current.workspaceId !== activeWorkspaceId))) return { ok: false };
    const epoch = mutationContextEpochRef.current;
    const ids = new Set(tasksRef.current.map((t) => t.id));
    if (orderedTasks.some((t) => !ids.has(t.id))) return { ok: false };
    const updated = orderedTasks.map(({ id }, i) => ({ id, position: (i + 1) * 1000 }));
    const positions = new Map(updated.map((t) => [t.id, t.position]));
    try {
      if (userId) await taskService.updateTaskPositions(updated);
      if (epoch !== mutationContextEpochRef.current) return { ok: false };
      setTasks((prev) => prev.map((t) => (positions.has(t.id) ? { ...t, position: positions.get(t.id) } : t)));
      return { ok: true };
    } catch {
      // Rollback na původní pořadí + hlášení; jinak by se UI tiše rozešlo s DB.
      // Pořadí nyní zveřejníme až po potvrzení, takže souběžné editace zůstanou zachované.
      if (epoch === mutationContextEpochRef.current) reportError("Pořadí úkolů se nepodařilo uložit");
      return { ok: false };
    }
  }, [reportError, guardContentEdit, userId, activeWorkspaceId, loadedContextRef, mutationContextEpochRef, tasksRef, setTasks]);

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
      recurrenceDay: task?.recurrenceDay ?? null,
      remindAt: task?.remindAt ?? null,
      assigneeUserId: task?.assigneeUserId ?? null,
      waitingFor: task?.waitingFor ?? null,
      waitingContext: task?.waitingContext ?? null,
      estimateMinutes: task?.estimateMinutes ?? null,
      collaborators: Array.isArray(task?.collaborators) ? task.collaborators : [],
      createdBy: userId,
      workspaceId: activeWorkspaceId ?? null,
    };
    const announce = () => { if (tsk.title && !options.silent) toast("Úkol vytvořen", "success"); };
    if (!userId) {
      announce();
      setTasks((p) => [...p, tsk]);
      tsk.persistPromise = Promise.resolve({ ok: true, id: tsk.id });
      return tsk;
    }
    const persistPromise = runOptimisticMutation({
      apply: () => setTasks((p) => [...p, tsk]),
      persist: () => persistOrKeep(tsk, Boolean(options.recover && activeWorkspaceId)),
      rollback: () => setTasks((p) => p.filter((t) => t.id !== tsk.id)),
      onError: reportError,
      errorMessage: options.recover ? "Úkol se nepodařilo odeslat, zůstal v tomto zařízení" : "Úkol se nepodařilo uložit",
    });
    persistPromise.then((result) => { if (result.ok && !result.data?.queued) announce(); });
    tsk.persistPromise = persistPromise;
    if (tsk.title && !options.skipUndo) {
      pushUndo(`"${tsk.title.slice(0, 40)}"`, async () => {
        setTasks((p) => p.filter((t) => t.id !== tsk.id));
        await persistPromise;
        // Úkol na serveru ještě není: stačí ho přestat odesílat.
        if (options.recover && listUnsavedTasks(userId, activeWorkspaceId).some((t) => t.id === tsk.id)) {
          discardUnsavedTask(tsk.id);
          return { ok: true };
        }
        return runOptimisticMutation({
          apply: () => setTasks((p) => p.filter((t) => t.id !== tsk.id)),
          persist: () => taskService.updateTaskDB(tsk.id, { status: "deleted", updated_at: new Date().toISOString() }, null, activeWorkspaceId, { status: tsk.status }),
          rollback: () => setTasks((p) => [...p, tsk]),
          onError: reportError,
        });
      });
    }
    return tsk;
  }, [userId, activeWorkspaceId, setTasks, reportError, toast, pushUndo, guardContentEdit, persistOrKeep, discardUnsavedTask]);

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
      const announce = () => {
        if (!silent) {
          if (initialU.status !== undefined && prevTask.status !== initialU.status) {
            const label = STATUSES[initialU.status]?.label || initialU.status;
            toast(`Stav: ${label}`, "success");
          } else if (initialU.priority !== undefined && prevTask.priority !== initialU.priority) {
            const labels = { low: "Nízká", medium: "Střední", high: "Vysoká" };
            const label = labels[initialU.priority] || "Žádná";
            toast(`Priorita: ${label.toLowerCase()}`, "success");
          } else if (initialU.projectId !== undefined && prevTask.projectId !== initialU.projectId) {
            const proj = projects.find((p) => p.id === initialU.projectId);
            toast(proj ? `Přesunuto do projektu ${proj.name}` : "Úkol je bez projektu", "success");
          } else if (initialU.dueDate !== undefined && prevTask.dueDate !== initialU.dueDate) {
            if (initialU.dueDate) {
              toast(`Termín: ${formatDate(initialU.dueDate, { weekday: "short", day: "numeric", month: "numeric" })}`, "success");
            } else {
              toast("Termín odebrán", "success");
            }
          } else if (initialU.assigneeUserId !== undefined && prevTask.assigneeUserId !== initialU.assigneeUserId) {
            const member = workspaceMembers?.find((m) => m.userId === initialU.assigneeUserId);
            const label = member?.displayName || member?.email || "nepřiřazeno";
            toast(`Řešitel: ${label}`, "success");
          } else if (initialU.title !== undefined && prevTask.title !== initialU.title) {
            toast("Název uložen", "success");
          } else if (initialU.description !== undefined && prevTask.description !== initialU.description) {
            toast("Popis uložen", "success");
          } else if (initialU.remindAt !== undefined && prevTask.remindAt !== initialU.remindAt) {
            if (initialU.remindAt) {
              toast("Připomínka nastavena", "success");
            } else {
              toast("Připomínka zrušena", "success");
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
              setTimeout(() => toast("Dnes už 3 hotové, dobrá práce", "success"), 180);
            }
          } catch {
            if (doneToday === 3) setTimeout(() => toast("Dnes už 3 hotové, dobrá práce", "success"), 180);
          }
        }

      };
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
        let queued = false;
        let changed = true;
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
            let effectiveView = optimisticPatch;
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
              effectiveView = recomputed.optimisticPatch;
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
              const before = taskService.originalFields(isFunctionalUpdater ? confirmedBefore : prevTask, effectiveDbPayload);
              const res = await runOptimisticMutation({
                persist: () => (options.handoff
                  ? taskService.updateTaskDB(id, effectiveDbPayload, options.handoff, activeWorkspaceId)
                  : saveTaskChange("update", id, effectiveDbPayload, effectiveView, () => taskService.updateTaskDB(id, effectiveDbPayload, undefined, activeWorkspaceId, before), before)),
                rollback: () => {
                  if (mutationContextEpochRef.current !== contextEpoch) return;
                  const reconciled = rollbackTaskMutation(taskMutationTrackerRef.current, id, mutationSeq);
                  if (!reconciled) return;
                  tasksRef.current = tasksRef.current.map((x) => (x.id === id ? reconciled : x));
                  setTasks((p) => p.map((x) => (x.id === id ? reconciled : x)));
                },
                onError: (msg, err) => {
                  if (mutationContextEpochRef.current === contextEpoch) reportError(err?.code === "PT409" ? "Úkol se mezitím změnil jinde. Načítám aktuální verzi." : msg, err);
                },
                errorMessage: "Úkol se nepodařilo upravit",
              });
              if (mutationContextEpochRef.current !== contextEpoch) {
                return { ok: false, reason: "context_changed" };
              }
              if (!res.ok) {
                if (res.error?.code === "PT409") refreshSilently?.();
                return { ok: false, error: res.error };
              }
              queued = Boolean(res.data?.queued);
              changed = res.data?.changed !== false;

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

        if (changed && shouldCreateRecurringTask(baseForSideEffects, committedTaskForSideEffects, effectiveU)) {
          const next = nextOccurrence(committedTaskForSideEffects, localToday());
          if (next) {
            const newTask = {
              id: uuid4(),
              title: committedTaskForSideEffects.title,
              estimateMinutes: committedTaskForSideEffects.estimateMinutes ?? null,
              description: committedTaskForSideEffects.description,
              status: "todo",
              priority: committedTaskForSideEffects.priority,
              dueDate: next.dueDate,
              recurrenceDay: next.recurrenceDay,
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
              persist: () => persistOrKeep(newTask, Boolean(userId && activeWorkspaceId)),
              rollback: () => setTasks((p) => p.filter((t) => t.id !== newTask.id)),
              onError: (msg, err) => {
                if (mutationContextEpochRef.current === contextEpoch) reportError(msg, err);
              },
              errorMessage: "Další opakování úkolu se nepodařilo vytvořit, zůstalo v tomto zařízení",
            });
          }
        }

        if (effectiveU.tagIds !== undefined) {
          // Tag sync je nekritický — žádný rollback celého updatu, jen hlášení.
          const tags = await runOptimisticMutation({
            persist: () => saveTaskChange("tags", id, { prev: baseForSideEffects?.tagIds || [], next: effectiveU.tagIds || [] }, { tagIds: effectiveU.tagIds || [] },
              () => taskService.syncTaskTags(id, baseForSideEffects?.tagIds || [], effectiveU.tagIds || [], userId)),
            onError: (msg, err) => {
              if (mutationContextEpochRef.current === contextEpoch) reportError(msg, err);
            },
            errorMessage: "Štítky se nepodařilo uložit",
          });
          if (!tags.ok) {
            if (mutationContextEpochRef.current === contextEpoch) refreshSilently?.();
            return { ok: false, error: tags.error };
          }
          queued ||= Boolean(tags.data?.queued);
        }
        if (mutationContextEpochRef.current === contextEpoch) {
          if (!queued) announce();
          else if (!silent) toast("Změna čeká na odeslání", "info");
        }
        return queued ? { ok: true, queued: true } : { ok: true };
      })();
    },
    [
      userId,
      activeWorkspaceId,
      reportError,
      projects,
      workspaceMembers,
      toast,
      guardContentEdit,
      tasksRef,
      setTasks,
      taskMutationTrackerRef,
      taskWriteQueueRef,
      mutationContextEpochRef,
      persistOrKeep,
      saveTaskChange, refreshSilently,
    ],
  );

  const saveStatus = useCallback((id, status, previous) => {
    const before = { status: previous };
    const payload = { status, updated_at: new Date().toISOString() };
    return saveTaskChange("update", id, payload, { status, updatedAt: Date.now() }, () => taskService.updateTaskDB(id, payload, null, activeWorkspaceId, before), before);
  }, [saveTaskChange, activeWorkspaceId]);

  const deleteTask = useCallback(
    async (id, { fromReview = false, silent = false } = {}) => {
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
          userId ? saveStatus(id, "deleted", target.status) : Promise.resolve(),
        rollback: () => {
          if (!inScope()) return;
          setTasks((p) => [...p.filter((t) => t.id !== id), target]);
          setDeletedTasks((prev) => prev.filter((x) => x.id !== id));
        },
        onError: reportError,
        errorMessage: "Úkol se nepodařilo přesunout do koše",
      });

      if (!result.ok || !inScope() || fromReview) return result;
      const snapshot = { ...target };
      // Vrátit jde z hlášky i zkratkou, ale jen jednou: podruhé by byl úkol v seznamu dvakrát.
      let undone = false;
      const undo = async () => {
        if (undone) return { ok: true };
        if (!inScope() || !guardContentEdit()) return { ok: false };
        undone = true;
        const back = await restore();
        if (!back.ok) undone = false;
        return back;
      };
      const restore = () => runOptimisticMutation({
        apply: () => {
          setDeletedTasks((prev) => prev.filter((x) => x.id !== snapshot.id));
          setTasks((prev) => [...prev, { ...snapshot, updatedAt: Date.now() }]);
        },
        persist: () => userId ? saveStatus(snapshot.id, snapshot.status, "deleted") : Promise.resolve(),
        rollback: () => {
          if (!inScope()) return;
          setTasks((prev) => prev.filter((t) => t.id !== snapshot.id));
          setDeletedTasks((prev) => [...prev.filter((t) => t.id !== id), updated]);
        },
        onError: reportError,
        errorMessage: "Úkol se nepodařilo obnovit",
      });
      pushUndo(snapshot.title?.slice(0, 40) || "Bez názvu", undo);
      if (!silent && !result.data?.queued) toast({ title: "Úkol je v koši", action: { label: "Vrátit", run: undo } }, "success");
      return { ...result, undo };
    },
    [
      taskDetail,
      setTaskDetail,
      setTasks,
      setDeletedTasks,
      tasksRef,
      mutationContextEpochRef,
      loadedContextRef,
      reportError,
      toast,
      pushUndo,
      guardContentEdit,
      saveStatus,
      activeWorkspaceId,
      userId,
    ],
  );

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
        userId ? saveStatus(id, status, target.status) : Promise.resolve(),
      rollback: () => {
        if (epoch !== mutationContextEpochRef.current) return;
        setDeletedTasks((prev) => [...prev, target]);
        setTasks((prev) => prev.filter((x) => x.id !== id));
      },
      onError: reportError,
      errorMessage: "Úkol se nepodařilo obnovit",
    });
  }, [deletedTasks, setDeletedTasks, setTasks, mutationContextEpochRef, loadedContextRef, reportError, guardContentEdit, userId, activeWorkspaceId, saveStatus]);

  const hardDeleteTask = useCallback((id) => {
    if (!guardContentEdit()) return;
    const target = deletedTasks.find((x) => x.id === id);
    runOptimisticMutation({
      apply: () => setDeletedTasks((prev) => prev.filter((x) => x.id !== id)),
      persist: () => taskService.deleteTaskDB(id),
      rollback: () => { if (target) setDeletedTasks((prev) => [...prev, target]); },
      onError: reportError,
      errorMessage: "Úkol se nepodařilo trvale smazat",
    });
  }, [deletedTasks, setDeletedTasks, reportError, guardContentEdit]);

  return {
    reorderTasks,
    addTask,
    updateTask,
    deleteTask,
    restoreTask,
    hardDeleteTask,
    unsavedTasks,
    retryUnsavedTasks,
    discardUnsavedTask,
  };
}
