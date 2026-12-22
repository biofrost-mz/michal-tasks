import { useEffect } from "react";
import { supabase } from "../../supabase.js";
import * as taskService from "../../services/taskService.js";
import { markDataChange } from "../../utils/dataActivity.js";
import {
  applyRealtimeTaskUpdate,
  clearTaskMutation,
} from "../../utils/taskMutationTracker.js";

// Realtime synchronizace úkolů vyštěpená z AppContextu.
// Zachovává izolaci podle activeWorkspaceId, ochranu rozběhnutých mutací přes
// taskMutationTrackerRef a kontrolu epochy proti zastaralým eventům po přepnutí prostoru.
export function useRealtimeSync({
  activeWorkspaceId,
  loaded,
  tasksRef,
  setTasks,
  setDeletedTasks,
  taskMutationTrackerRef,
  mutationContextEpochRef,
}) {
  useEffect(() => {
    if (!activeWorkspaceId || !loaded) return;

    let cancelled = false;
    const startEpoch = mutationContextEpochRef?.current;
    const isStale = () =>
      cancelled || (mutationContextEpochRef && mutationContextEpochRef.current !== startEpoch);

    // Payload z tabulky `tasks` neobsahuje vazby z `task_tags`. U úkolů, které
    // vidíme poprvé (INSERT nebo UPDATE úkolu, co ještě nemáme lokálně), by tak
    // tagy zmizely. Dohydratujeme je best-effort samostatným dotazem.
    const hydrateTaskTags = async (taskId) => {
      try {
        const rows = await taskService.fetchTaskTags([taskId]);
        if (isStale()) return;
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
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "tasks",
          filter: `workspace_id=eq.${activeWorkspaceId}`,
        },
        (payload) => {
          if (isStale()) return;

          const rowWs = payload.new?.workspace_id ?? payload.old?.workspace_id;
          if (rowWs && rowWs !== activeWorkspaceId) return;
          markDataChange();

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
                  ? prev.map((t) => (t.id === payload.new.id ? updated : t))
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
              setDeletedTasks((prev) => (prev.some((t) => t.id === payload.new.id) ? prev : [...prev, normalized]));
            } else {
              tasksRef.current = tasksRef.current.some((t) => t.id === payload.new.id)
                ? tasksRef.current
                : [...tasksRef.current, normalized];
              setTasks((prev) => (prev.some((t) => t.id === payload.new.id) ? prev : [...prev, normalized]));
            }
            hydrateTaskTags(payload.new.id);
          } else if (payload.eventType === "DELETE") {
            clearTaskMutation(taskMutationTrackerRef.current, payload.old.id);
            tasksRef.current = tasksRef.current.filter((t) => t.id !== payload.old.id);
            setTasks((prev) => prev.filter((t) => t.id !== payload.old.id));
            setDeletedTasks((prev) => prev.filter((t) => t.id !== payload.old.id));
          }
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [activeWorkspaceId, loaded, tasksRef, setTasks, setDeletedTasks, taskMutationTrackerRef, mutationContextEpochRef]);
}
