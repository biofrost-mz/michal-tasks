import { useCallback } from "react";
import { useApp } from "../context/AppContext.jsx";
import { clearReturn } from "../navigation/returnStore.js";

/**
 * Jediná cesta, jak obal mění stránku: sekce, detail projektu, poznámka, úkol.
 * Běžná navigace ruší nabízený návrat (ten patří jen ke skoku z hledání/upozornění).
 */
export function useShellNavigate() {
  const { setPage, openProject, openNote, setTaskDetail, setTasksPageFilter } = useApp();
  return useCallback((pageId, { id = null, filter = null, keepReturn = false } = {}) => {
    if (!keepReturn) clearReturn();
    if (pageId === "project-detail" && id) return openProject(id);
    if (pageId === "notes" && id) return openNote(id);
    if (pageId === "task" && id) return setTaskDetail(id);
    if (pageId === "tasks" && filter) setTasksPageFilter(filter);
    setPage(pageId);
    return undefined;
  }, [setPage, openProject, openNote, setTaskDetail, setTasksPageFilter]);
}
