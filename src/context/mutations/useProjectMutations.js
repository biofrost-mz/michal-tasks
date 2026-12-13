import { useCallback } from "react";
import { uuid4 } from "../../utils.js";
import { runOptimisticMutation } from "../../utils/optimistic.js";
import * as projectService from "../../services/projectService.js";

// Mutace projektů, vyštěpené z AppContextu. Stav i settery zůstávají v AppContextu.
export function useProjectMutations({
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
  guardContentEdit = () => true,
}) {
  const addProject = useCallback((p) => {
    if (!guardContentEdit()) return null;
    const rawDesc = (p?.description || "").trim();
    const color = p?.color || null;
    const fullDesc = color ? `${rawDesc} [color:${color}]`.trim() : rawDesc;
    const proj = {
      id: uuid4(),
      name: (p?.name || "").trim() || "Nový projekt",
      description: rawDesc,
      status: p?.status || "active",
      tags: [],
      position: Date.now(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      color,
    };
    if (!userId) {
      setProjects((prev) => [...prev, proj]);
      return proj;
    }
    runOptimisticMutation({
      apply: () => setProjects((prev) => [...prev, proj]),
      persist: () => projectService.insertProject({ ...proj, description: fullDesc }, userId, activeWorkspaceId),
      rollback: () => setProjects((prev) => prev.filter((x) => x.id !== proj.id)),
      onError: reportError,
      errorMessage: "Projekt se nepodařilo uložit",
    });
    return proj;
  }, [userId, activeWorkspaceId, setProjects, reportError, guardContentEdit]);

  const updateProject = useCallback((id, u) => {
    if (!guardContentEdit()) return;
    const prevProject = projects.find((x) => x.id === id) ?? null;
    if (!prevProject) return;
    const nextColor = u.color !== undefined ? u.color : prevProject.color;
    const nextDesc = u.description !== undefined ? u.description : prevProject.description;
    const fullDesc = nextColor ? `${nextDesc} [color:${nextColor}]`.trim() : nextDesc;

    setProjects((p) => p.map((x) => (x.id === id ? { ...x, ...u, updatedAt: Date.now() } : x)));

    const payload = {};
    if (u.name !== undefined) payload.name = u.name;
    if (u.description !== undefined || u.color !== undefined) payload.description = fullDesc;
    if (u.status !== undefined) payload.status = u.status;
    if (!Object.keys(payload).length) return;

    runOptimisticMutation({
      persist: () => projectService.updateProjectDB(id, payload),
      rollback: () => { if (prevProject) setProjects((p) => p.map((x) => x.id === id ? prevProject : x)); },
      onError: reportError,
      errorMessage: "Projekt se nepodařilo aktualizovat",
    });
  }, [projects, setProjects, reportError, guardContentEdit]);

  const deleteProject = useCallback(
    (id) => {
      if (!guardContentEdit()) return;
      const target = projects.find((x) => x.id === id);
      if (!target) return;
      const updated = { ...target, status: "deleted", updatedAt: Date.now() };

      runOptimisticMutation({
        apply: () => {
          setProjects((p) => p.filter((x) => x.id !== id));
          setDeletedProjects((prev) => [...prev, updated]);
        },
        persist: () =>
          projectService.updateProjectDB(id, { status: "deleted", updated_at: new Date().toISOString() }),
        rollback: () => {
          setProjects((p) => [...p, target]);
          setDeletedProjects((prev) => prev.filter((x) => x.id !== id));
        },
        onError: reportError,
        errorMessage: "Projekt se nepodařilo přesunout do koše",
      });
      if (selProject === id) {
        setPage("projects");
        setSelProject(null);
      }
    },
    [selProject, projects, setProjects, setDeletedProjects, setSelProject, setPage, reportError, guardContentEdit]
  );

  const restoreProject = useCallback((id) => {
    if (!guardContentEdit()) return;
    const target = deletedProjects.find((x) => x.id === id);
    if (!target) return;
    const restored = { ...target, status: "active", updatedAt: Date.now() };

    runOptimisticMutation({
      apply: () => {
        setDeletedProjects((prev) => prev.filter((x) => x.id !== id));
        setProjects((prev) => [...prev, restored]);
      },
      persist: () =>
        projectService.updateProjectDB(id, { status: "active", updated_at: new Date().toISOString() }),
      rollback: () => {
        setDeletedProjects((prev) => [...prev, target]);
        setProjects((prev) => prev.filter((x) => x.id !== id));
      },
      onError: reportError,
      errorMessage: "Projekt se nepodařilo obnovit",
    });
  }, [deletedProjects, setDeletedProjects, setProjects, reportError, guardContentEdit]);

  const hardDeleteProject = useCallback((id) => {
    if (!guardContentEdit()) return;
    const target = deletedProjects.find((x) => x.id === id);
    runOptimisticMutation({
      apply: () => setDeletedProjects((prev) => prev.filter((x) => x.id !== id)),
      persist: () => projectService.deleteProjectDB(id),
      rollback: () => { if (target) setDeletedProjects((prev) => [...prev, target]); },
      onError: reportError,
      errorMessage: "Projekt se nepodařilo permanentně smazat",
    });
  }, [deletedProjects, setDeletedProjects, reportError, guardContentEdit]);

  return { addProject, updateProject, deleteProject, restoreProject, hardDeleteProject };
}
