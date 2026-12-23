import { useEffect, useRef } from "react";
import { readLocalProjectIcon, saveLocalProjectIcon } from "../pages/projects/ProjectArt.jsx";
import { updateProjectDB } from "../services/projectService.js";

/**
 * Do verze 3.1.0 se piktogram projektu ukládal jen v zařízení, kde se vybral.
 * Tady se jednou přenese do databáze, aby ho znaly i ostatní; pak se místní kopie smaže.
 * Piktogram z databáze má vždy přednost.
 */
export function useProjectIconUpload({ projects, setProjects, workspaceId, enabled }) {
  const tried = useRef(new Set());
  useEffect(() => {
    if (!enabled || !workspaceId) return;
    for (const { id, icon } of projects) {
      const local = readLocalProjectIcon(id);
      if (!local) continue;
      if (icon) { saveLocalProjectIcon(id, ""); continue; }
      if (tried.current.has(id)) continue;
      tried.current.add(id);
      updateProjectDB(id, { icon: local }, workspaceId).then(() => {
        setProjects((prev) => prev.map((p) => (p.id === id && !p.icon ? { ...p, icon: local } : p)));
        saveLocalProjectIcon(id, "");
      }).catch((error) => console.warn("piktogram projektu:", error?.message || error));
    }
  }, [projects, setProjects, workspaceId, enabled]);
}
