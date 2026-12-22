import { useCallback, useLayoutEffect, useRef } from "react";
import { mergeIntoTaskMutationBase } from "../../utils/taskMutationTracker.js";
import { uuid4 } from "../../utils.js";
import { runOptimisticMutation } from "../../utils/optimistic.js";
import * as tagService from "../../services/tagService.js";

// Mutace tagů, vyštěpené z AppContextu. Stav (tags, tasks) i settery zůstávají
// v AppContextu a předávají se parametrem.
export function useTagMutations({
  tasksRef, taskMutationTrackerRef, mutationContextEpochRef, setDeletedTasks,
  tags,
  tasks,
  setTags,
  setTasks,
  userId,
  activeWorkspaceId,
  reportError,
  guardContentEdit = () => true,
}) {
  const scopeRef = useRef({userId,activeWorkspaceId});
  useLayoutEffect(()=>{scopeRef.current={userId,activeWorkspaceId};},[userId,activeWorkspaceId]);
  const addTag = useCallback((tag) => {
    if (!guardContentEdit()) return null;
    const now = Date.now();
    const tg = { id: uuid4(), name: (tag?.name || "").trim() || "tag", color: tag?.color || "#6366f1", createdAt: now, updatedAt: now };
    if (!userId) {
      setTags((p) => [...p, tg]);
      return tg;
    }
    runOptimisticMutation({
      apply: () => setTags((p) => [...p, tg]),
      persist: () => tagService.insertTag(tg, userId, activeWorkspaceId),
      rollback: () => setTags((p) => p.filter((x) => x.id !== tg.id)),
      onError: reportError,
      errorMessage: "Štítek se nepodařilo uložit",
    });
    return tg;
  }, [userId, activeWorkspaceId, setTags, reportError, guardContentEdit]);

  const updateTag = useCallback((id, u) => {
    if (!guardContentEdit()) return;
    const prevTag = tags.find((x) => x.id === id) ?? null;
    setTags((p) => p.map((x) => (x.id === id ? { ...x, ...u, updatedAt: Date.now() } : x)));

    const payload = {};
    if (u.name !== undefined) payload.name = u.name;
    if (u.color !== undefined) payload.color = u.color;
    if (!Object.keys(payload).length) return;

    runOptimisticMutation({
      persist: () => tagService.updateTagDB(id, payload, activeWorkspaceId),
      rollback: () => { if (prevTag) setTags((p) => p.map((x) => x.id === id ? prevTag : x)); },
      onError: reportError,
      errorMessage: "Štítek se nepodařilo upravit",
    });
  }, [tags, activeWorkspaceId, setTags, reportError, guardContentEdit]);

  const deleteTag = useCallback((id) => {
    if (!guardContentEdit()) return;
    const prevTags = tags;
    const prevTasks = tasks;
    runOptimisticMutation({
      apply: () => {
        setTags((p) => p.filter((x) => x.id !== id));
        setTasks((p) => p.map((x) => ({ ...x, tagIds: (x.tagIds || []).filter((tid) => tid !== id) })));
      },
      persist: () => tagService.deleteTagDB(id, activeWorkspaceId),
      rollback: () => { setTags(prevTags); setTasks(prevTasks); },
      onError: reportError,
      errorMessage: "Štítek se nepodařilo smazat",
    });
  }, [tags, tasks, activeWorkspaceId, setTags, setTasks, reportError, guardContentEdit]);

  // The studio keeps its draft until the server confirms the write. The synchronous
  // addTag API above is still used by quick entry and the existing task drawer.
  const commitTags = useCallback(async ({ type, items, id, taskId, attach, targetId, snapshot }) => {
    if (!guardContentEdit() || !userId || !activeWorkspaceId || scopeRef.current.userId !== userId || scopeRef.current.activeWorkspaceId !== activeWorkspaceId) throw new Error("Bez oprávnění");
    const epoch = mutationContextEpochRef.current;
    const target = tags.find(t => t.id === id);
    if (!["create","recover"].includes(type) && !target) throw new Error("Štítek chybí");
    let transaction;
    if (["merge","deleteRecoverable","recover"].includes(type)) {
      transaction = await tagService.changeTagTransaction({workspaceId:activeWorkspaceId,action:type==="deleteRecoverable"?"delete":type==="recover"?"restore":"merge",id,targetId,snapshot});
    } else if (type === "create") {
      await tagService.insertTags(items, userId, activeWorkspaceId);
    } else if (type === "edit") {
      await tagService.updateTagDB(id, items[0], activeWorkspaceId);
    } else if (type === "delete") {
      await tagService.deleteTagDB(id, activeWorkspaceId);
    } else if (type === "link") {
      const current = tasksRef.current.find(t => t.id === taskId && t.workspaceId === activeWorkspaceId);
      if (!current || current.tagIds.includes(id) === attach) throw new Error("Neaktuální úkol");
      await tagService.setTaskTag(taskId, id, userId, attach);
    } else throw new Error("Neplatná operace");
    if (epoch !== mutationContextEpochRef.current) return {contextChanged:true};
    if (["link","delete","merge","deleteRecoverable","recover"].includes(type)) {
      const patch = task => {
        if (type === "link" && task.id !== taskId) return task;
        if (transaction) {
          const included = transaction.taskIds.includes(task.id);
          let tagIds = task.tagIds.filter(t => t !== id);
          if (included && type === "merge") tagIds = [...new Set([...tagIds,targetId])];
          if (included && type === "recover") tagIds = [...new Set([...tagIds,id])];
          return { ...task, tagIds };
        }
        const add = type === "link" && attach;
        if (task.tagIds.includes(id) === add) return task;
        return { ...task, tagIds: add ? [...task.tagIds,id] : task.tagIds.filter(t => t !== id) };
      };
      tasksRef.current = tasksRef.current.map(t => {
        const updated = patch(t);
        if (updated !== t) mergeIntoTaskMutationBase(taskMutationTrackerRef.current,t.id,{tagIds:updated.tagIds});
        return updated;
      });
      setTasks(list => list.map(patch));
      setDeletedTasks(list => list.map(patch));
    }
    if (["delete","merge","deleteRecoverable"].includes(type)) setTags(old => old.filter(t => t.id !== id));
    if (type === "recover") setTags(old => [...old.filter(t=>t.id!==id),{id,name:transaction.name,color:transaction.color}]);
    if (type === "edit") setTags(old => old.map(t => t.id === id ? {...t,...items[0]} : t));
    if (type === "create") setTags(old => [...old,...items]);
    return transaction || {ok:true};
  }, [guardContentEdit, userId, activeWorkspaceId, tags, mutationContextEpochRef, tasksRef, taskMutationTrackerRef, setTasks, setDeletedTasks, setTags]);

  return { addTag, updateTag, deleteTag, commitTags };
}
