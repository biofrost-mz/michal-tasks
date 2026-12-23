import { useCallback, useLayoutEffect, useRef } from "react";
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
  toast = () => {},
  guardContentEdit = () => true,
  guardProjectDelete = guardContentEdit,
}) {
  const scope = useRef({ userId, activeWorkspaceId });
  useLayoutEffect(() => { scope.current = { userId, activeWorkspaceId }; }, [userId, activeWorkspaceId]);
  const inScope = useCallback(() => (!userId || !!activeWorkspaceId) && scope.current.userId === userId && scope.current.activeWorkspaceId === activeWorkspaceId, [userId, activeWorkspaceId]);
  const addProject = useCallback((p) => {
    if (!inScope() || !guardContentEdit()) return null;
    const requestScope = scope.current;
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
      icon: p?.icon || null,
    };
    if (!userId) {
      setProjects((prev) => [...prev, proj]);
      return proj;
    }
    const persistPromise = runOptimisticMutation({
      apply: () => setProjects((prev) => [...prev, proj]),
      persist: () => projectService.insertProject({ ...proj, description: fullDesc }, userId, activeWorkspaceId),
      rollback: () => { if (scope.current === requestScope) setProjects((prev) => prev.filter((x) => x.id !== proj.id)); },
      onError: reportError,
      errorMessage: "Projekt se nepodařilo uložit",
    });
    return { ...proj, persistPromise };
  }, [userId, activeWorkspaceId, setProjects, reportError, guardContentEdit, inScope]);

  const updateProject = useCallback((id, u) => {
    if (!inScope() || !guardContentEdit()) return;
    if (u.status === "deleted" && !guardProjectDelete()) return;
    const requestScope = scope.current;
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
    if (u.icon !== undefined) payload.icon = u.icon || null;
    if (!userId || !Object.keys(payload).length) return;

    return runOptimisticMutation({
      persist: () => projectService.updateProjectDB(id, payload, activeWorkspaceId),
      rollback: () => { if (scope.current === requestScope && prevProject) setProjects((p) => p.map((x) => x.id === id ? prevProject : x)); },
      onError: reportError,
      errorMessage: "Projekt se nepodařilo upravit",
    });
  }, [projects, setProjects, reportError, guardContentEdit, guardProjectDelete, inScope, userId, activeWorkspaceId]);

  const deleteProject = useCallback(
    async (id) => {
      if (!inScope() || !guardProjectDelete()) return { ok: false };
      const requestScope = scope.current;
      const target = projects.find((x) => x.id === id);
      if (!target) return;
      const updated = { ...target, status: "deleted", updatedAt: Date.now() };

      const result = await runOptimisticMutation({
        apply: () => {
          setProjects((p) => p.filter((x) => x.id !== id));
          setDeletedProjects((prev) => [...prev, updated]);
        },
        persist: () =>
          userId ? projectService.updateProjectDB(id, { status: "deleted", updated_at: new Date().toISOString() }, activeWorkspaceId) : Promise.resolve(),
        rollback: () => {
          if (scope.current !== requestScope) return;
          setProjects((p) => [...p, target]);
          setDeletedProjects((prev) => prev.filter((x) => x.id !== id));
        },
        onError: reportError,
        errorMessage: "Projekt se nepodařilo přesunout do koše",
      });
      if (result.ok && scope.current === requestScope && selProject === id) {
        setPage("projects");
        setSelProject(null);
      }
      if (result.ok && scope.current === requestScope) toast({ title: "Projekt je v koši", action: { label: "Vrátit", run: () => {
        if (scope.current !== requestScope || !guardContentEdit()) return { ok: false };
        return runOptimisticMutation({
          apply: () => {
            setDeletedProjects((prev) => prev.filter((x) => x.id !== id));
            setProjects((p) => [...p.filter((x) => x.id !== id), target]);
          },
          persist: () => userId ? projectService.updateProjectDB(id, { status: target.status, updated_at: new Date().toISOString() }, activeWorkspaceId) : Promise.resolve(),
          rollback: () => {
            if (scope.current !== requestScope) return;
            setProjects((p) => p.filter((x) => x.id !== id));
            setDeletedProjects((prev) => [...prev, updated]);
          },
          onError: reportError,
          errorMessage: "Projekt se nepodařilo obnovit",
        });
      } } }, "success");
      return { ...result, contextChanged: scope.current !== requestScope };
    },
    [selProject, projects, setProjects, setDeletedProjects, setSelProject, setPage, reportError, toast, guardContentEdit, guardProjectDelete, inScope, userId, activeWorkspaceId]
  );

  const restoreProject = useCallback((id) => {
    if (!inScope() || !guardContentEdit()) return;
    const requestScope = scope.current;
    const target = deletedProjects.find((x) => x.id === id);
    if (!target) return;
    const restored = { ...target, status: "active", updatedAt: Date.now() };

    runOptimisticMutation({
      apply: () => {
        setDeletedProjects((prev) => prev.filter((x) => x.id !== id));
        setProjects((prev) => [...prev, restored]);
      },
      persist: () =>
        userId ? projectService.updateProjectDB(id, { status: "active", updated_at: new Date().toISOString() }, activeWorkspaceId) : Promise.resolve(),
      rollback: () => {
        if (scope.current !== requestScope) return;
        setDeletedProjects((prev) => [...prev, target]);
        setProjects((prev) => prev.filter((x) => x.id !== id));
      },
      onError: reportError,
      errorMessage: "Projekt se nepodařilo obnovit",
    });
  }, [deletedProjects, setDeletedProjects, setProjects, reportError, guardContentEdit, inScope, userId, activeWorkspaceId]);

  const hardDeleteProject = useCallback((id) => {
    if (!inScope() || !guardProjectDelete()) return;
    const requestScope = scope.current;
    const target = deletedProjects.find((x) => x.id === id);
    if (!target) return;
    return runOptimisticMutation({
      apply: () => setDeletedProjects((prev) => prev.filter((x) => x.id !== id)),
      persist: () => userId ? projectService.deleteProjectDB(id, activeWorkspaceId) : Promise.resolve(),
      rollback: () => { if (scope.current === requestScope && target) setDeletedProjects((prev) => [...prev, target]); },
      onError: reportError,
      errorMessage: "Projekt se nepodařilo trvale smazat",
    });
  }, [deletedProjects, setDeletedProjects, reportError, guardProjectDelete, inScope, userId, activeWorkspaceId]);

  return { addProject, updateProject, deleteProject, restoreProject, hardDeleteProject };
}
