import { useCallback, useLayoutEffect, useRef } from "react";
import { uuid4 } from "../../utils.js";
import { runOptimisticMutation } from "../../utils/optimistic.js";
import { saveOrQueue } from "../../offline/outbox.js";
import * as quickTodoService from "../../services/quickTodoService.js";

// Mutace rychlých úkolů (Quick Todos), vyštěpené z AppContextu.
// Stav (quickTodos) i jeho setter zůstávají v AppContextu a předávají se sem
// parametrem — vlastnictví stavu se nemění, jen se sem přesouvá logika mutací.
//
// Každá mutace jede přes runOptimisticMutation: optimistický update → perzistence
// → rollback + jednotné hlášení chyby.
export function useQuickTodoMutations({
  quickTodos,
  setQuickTodos,
  userId,
  activeWorkspaceId,
  supabase,
  reportError,
  toast,
  guardContentEdit = () => true,
}) {
  const quickTodosRef = useRef(quickTodos);
  useLayoutEffect(() => {
    quickTodosRef.current = quickTodos;
  }, [quickTodos]);
  const scope = useRef({ userId, activeWorkspaceId });
  useLayoutEffect(() => { scope.current = { userId, activeWorkspaceId }; }, [userId, activeWorkspaceId]);
  const inScope = useCallback(() => (!userId || !!activeWorkspaceId) && scope.current.userId === userId && scope.current.activeWorkspaceId === activeWorkspaceId, [userId, activeWorkspaceId]);
  const save = useCallback((type, id, payload, view, run) =>
    saveOrQueue({ userId, workspaceId: activeWorkspaceId }, { table: "quick_todos", type, id, payload, view }, run), [userId, activeWorkspaceId]);
  const addQuickTodo = useCallback((text, extras = {}) => {
    if (!inScope() || !guardContentEdit()) return null;
    const requestScope = scope.current;
    const qt = {
      id: uuid4(),
      text: (text || "").trim(),
      done: false,
      createdAt: Date.now(),
      priority: extras.priority ?? null,
      dueDate: extras.dueDate ?? null,
      tags: extras.tags ?? null,
      description: extras.description ?? null,
    };
    if (!userId) {
      setQuickTodos((prev) => [qt, ...prev]);
      toast("Přidáno", "success");
      return { ...qt, committed: Promise.resolve({ ok: true }) };
    }
    const committed = runOptimisticMutation({
      apply: () => setQuickTodos((prev) => [qt, ...prev]),
      persist: () => save("insert", qt.id, qt, qt, () => quickTodoService.insertQuickTodo(qt, userId, activeWorkspaceId)),
      rollback: () => { if (scope.current === requestScope) setQuickTodos((prev) => prev.filter((q) => q.id !== qt.id)); },
      onError: (message, error) => { if (scope.current === requestScope) reportError(message, error); },
      errorMessage: "Položku se nepodařilo uložit",
    });
    committed.then(result => { if (result.ok && scope.current === requestScope) toast("Přidáno", "success"); });
    return { ...qt, committed };
  }, [userId, activeWorkspaceId, setQuickTodos, reportError, toast, guardContentEdit, inScope, save]);

  const archiveQuickTodo = useCallback((id, options = {}) => {
    if (!inScope() || !guardContentEdit()) return Promise.resolve({ ok: false, reason: "forbidden" });
    const requestScope = scope.current;
    const prevTodo = quickTodosRef.current.find(q => q.id === id);
    if (!prevTodo) return Promise.resolve({ ok: false, reason: "missing" });
    if (!userId) {
      setQuickTodos((prev) => prev.map((q) => (q.id === id ? { ...q, done: true } : q)));
      if (!options.silent) toast("Dokončeno", "success");
      return Promise.resolve({ ok: true });
    }
    return runOptimisticMutation({
      apply: () => setQuickTodos((prev) => prev.map((q) => q.id === id ? { ...q, done: true } : q)),
      persist: () => save("update", id, { done: true }, { done: true }, () => quickTodoService.updateQuickTodoDB(id, { done: true }, activeWorkspaceId)),
      rollback: () => { if (scope.current === requestScope) setQuickTodos(prev => prev.map(q => q.id === id && q.done ? {...q, done: prevTodo.done} : q)); },
      onError: (message, error) => { if (scope.current === requestScope) reportError(message, error); },
      errorMessage: "Položku se nepodařilo dokončit",
    }).then(result => {
      if (scope.current !== requestScope) return {...result, ok:false, reason:"context_changed"};
      if (result.ok && !options.silent) toast("Dokončeno", "success");
      return result;
    });
  }, [userId, activeWorkspaceId, setQuickTodos, reportError, toast, guardContentEdit, inScope, save]);

  const restoreQuickTodo = useCallback((id, { silent = false } = {}) => {
    if (!inScope() || !guardContentEdit()) return;
    const requestScope = scope.current;
    const prevTodo = quickTodosRef.current.find(q => q.id === id);
    if (!prevTodo) return;
    return runOptimisticMutation({
      apply: () => setQuickTodos((prev) => prev.map((q) => q.id === id ? { ...q, done: false } : q)),
      persist: () => userId ? save("update", id, { done: false }, { done: false }, () => quickTodoService.updateQuickTodoDB(id, { done: false }, activeWorkspaceId)) : Promise.resolve(),
      rollback: () => { if (scope.current === requestScope) setQuickTodos(prev => prev.map(q => q.id === id && !q.done ? {...q, done: prevTodo.done} : q)); },
      onError: (message, error) => { if (scope.current === requestScope) reportError(message, error); },
      errorMessage: "Položku se nepodařilo obnovit",
    }).then(result => { if (result.ok && !silent && scope.current === requestScope) toast("Obnoveno", "success"); return result; });
  }, [userId, activeWorkspaceId, setQuickTodos, reportError, toast, guardContentEdit, inScope, save]);

  const deleteQuickTodo = useCallback((id) => {
    if (!inScope() || !guardContentEdit()) return;
    const requestScope = scope.current;
    const prevTodo = quickTodosRef.current.find(q => q.id === id);
    if (!prevTodo) return;
    runOptimisticMutation({
      apply: () => setQuickTodos((prev) => prev.filter((q) => q.id !== id)),
      persist: () => userId ? save("delete", id, {}, {}, () => quickTodoService.deleteQuickTodoDB(id, activeWorkspaceId)) : Promise.resolve(),
      rollback: () => { if (scope.current === requestScope) setQuickTodos(prev => prev.some(q => q.id === id) ? prev : [...prev, prevTodo]); },
      onError: (message, error) => { if (scope.current === requestScope) reportError(message, error); },
      errorMessage: "Položku se nepodařilo smazat",
    }).then(result => { if (result.ok && scope.current === requestScope) toast("Smazáno", "success"); return result; });
  }, [userId, activeWorkspaceId, setQuickTodos, reportError, toast, guardContentEdit, inScope, save]);

  const updateQuickTodo = useCallback((id, payload) => {
    if (!inScope() || !guardContentEdit()) return;
    const requestScope = scope.current;
    const prevTodo = quickTodosRef.current.find(q => q.id === id);
    if (!prevTodo) return;
    const committed = runOptimisticMutation({
      apply: () => setQuickTodos((prev) => prev.map((q) => q.id === id ? { ...q, ...payload } : q)),
      persist: () => userId ? save("update", id, payload, payload, () => quickTodoService.updateQuickTodoDB(id, payload, activeWorkspaceId)) : Promise.resolve(),
      rollback: () => { if (scope.current === requestScope) setQuickTodos(prev => prev.map(q => q.id !== id ? q : {...q, ...Object.fromEntries(Object.keys(payload).filter(k => q[k] === payload[k]).map(k => [k, prevTodo[k]]))})); },
      onError: (message, error) => { if (scope.current === requestScope) reportError(message, error); },
      errorMessage: "Položku se nepodařilo upravit",
    });
    committed.then(result => { if (result.ok && scope.current === requestScope) toast("Uloženo", "success"); });
    return committed;
  }, [userId, activeWorkspaceId, setQuickTodos, reportError, toast, guardContentEdit, inScope, save]);

  const clearArchivedQuickTodos = useCallback(() => {
    if (!inScope() || !guardContentEdit()) return;
    const requestScope = scope.current;
    const ids = quickTodos.filter((q) => q.done).map((q) => q.id);
    if (!ids.length) return;
    const prevTodos = quickTodos;
    const removed = new Set();
    runOptimisticMutation({
      apply: () => setQuickTodos((prev) => prev.filter((q) => !q.done)),
      persist: async () => {
        if (!userId) return;
        const { data, error } = await supabase.from("quick_todos").delete().eq("workspace_id", activeWorkspaceId).in("id", ids).select("id");
        if (error) throw error;
        for (const row of data || []) removed.add(row.id);
        if (removed.size !== ids.length) throw new Error("Některé archivované položky se nepodařilo smazat.");
      },
      rollback: () => { if (scope.current === requestScope) setQuickTodos(prev => [...prev, ...prevTodos.filter(q => ids.includes(q.id) && !removed.has(q.id) && !prev.some(item => item.id === q.id))]); },
      onError: (message, error) => { if (scope.current === requestScope) reportError(message, error); },
      errorMessage: "Archiv se nepodařilo vyprázdnit",
    });
  }, [quickTodos, userId, activeWorkspaceId, setQuickTodos, supabase, reportError, guardContentEdit, inScope]);

  return {
    addQuickTodo,
    archiveQuickTodo,
    restoreQuickTodo,
    deleteQuickTodo,
    updateQuickTodo,
    clearArchivedQuickTodos,
  };
}
