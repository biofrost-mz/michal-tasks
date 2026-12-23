// @vitest-environment jsdom
import React, { act, useLayoutEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useProjectMutations } from "./useProjectMutations.js";
import * as service from "../../services/projectService.js";

vi.mock("../../services/projectService.js", () => ({
  insertProject: vi.fn(), updateProjectDB: vi.fn(), deleteProjectDB: vi.fn(),
}));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, container, latest;
const reportError = vi.fn();
const setPage = vi.fn(), setSelProject = vi.fn();

function Harness({ role, workspace }) {
  const [projects, setProjects] = useState([{ id: "p1", name: "Projekt", status: "active" }]);
  const [deletedProjects, setDeletedProjects] = useState([{ id: "p2", status: "deleted" }]);
  const mutations = useProjectMutations({
    projects, setProjects, deletedProjects, setDeletedProjects,
    selProject: "p1", setPage, setSelProject, userId: "user", activeWorkspaceId: workspace,
    reportError, guardContentEdit: () => role !== "viewer",
    guardProjectDelete: () => ["owner", "admin"].includes(role),
  });
  useLayoutEffect(() => { latest = { ...mutations, projects, deletedProjects, setProjects, setDeletedProjects }; }, [mutations, projects, deletedProjects]);
  return null;
}

async function mount(role, workspace = "ws-a") {
  if (!root) {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  }
  await act(async () => root.render(<Harness role={role} workspace={workspace} />));
}

afterEach(async () => {
  if (root) { await act(async () => root.unmount()); container.remove(); root = null; }
  vi.clearAllMocks();
});

describe("project deletion roles", () => {
  it.each(["viewer", "member"])("blocks both deletion paths for %s", async role => {
    await mount(role);
    await act(async () => {
      await latest.deleteProject("p1");
      latest.updateProject("p1", { status: "deleted" });
      await latest.hardDeleteProject("p2");
    });
    expect(service.updateProjectDB).not.toHaveBeenCalled();
    expect(service.deleteProjectDB).not.toHaveBeenCalled();
    expect(latest.projects[0].status).toBe("active");
    expect(latest.deletedProjects).toHaveLength(1);
  });

  it.each(["owner", "admin"])("allows confirmed scoped deletion for %s", async role => {
    await mount(role);
    service.updateProjectDB.mockResolvedValueOnce(undefined);
    service.deleteProjectDB.mockResolvedValueOnce(undefined);
    await act(async () => { await latest.deleteProject("p1"); await latest.hardDeleteProject("p2"); });
    expect(service.updateProjectDB).toHaveBeenCalledWith("p1", expect.objectContaining({ status: "deleted" }), "ws-a");
    expect(service.deleteProjectDB).toHaveBeenCalledWith("p2", "ws-a");
    expect(setPage).toHaveBeenCalledWith("projects");
    expect(latest.deletedProjects.map(p => p.id)).toEqual(["p1"]);
  });

  it("preserves member editing and restoration", async () => {
    await mount("member");
    service.updateProjectDB.mockResolvedValue(undefined);
    await act(async () => { latest.updateProject("p1", { name: "Nový název" }); latest.restoreProject("p2"); });
    expect(service.updateProjectDB).toHaveBeenCalledWith("p1", { name: "Nový název" }, "ws-a");
    expect(service.updateProjectDB).toHaveBeenCalledWith("p2", expect.objectContaining({ status: "active" }), "ws-a");
  });

  it("does not restore a failed deletion to a different workspace", async () => {
    let reject;
    service.updateProjectDB.mockReturnValueOnce(new Promise((_, no) => { reject = no; }));
    await mount("owner");
    let result;
    await act(async () => { result = latest.deleteProject("p1"); });
    await mount("owner", "ws-b");
    await act(async () => {
      latest.setProjects([{ id: "other", status: "active" }]);
      latest.setDeletedProjects([]);
    });
    await act(async () => { reject(new Error("denied")); await result; });
    expect(latest.projects.map(p => p.id)).toEqual(["other"]);
    expect(latest.deletedProjects).toEqual([]);
    expect(setPage).not.toHaveBeenCalled();
  });
});

describe("piktogram projektu", () => {
  it("se při úpravě uloží do databáze", async () => {
    await mount("owner");
    service.updateProjectDB.mockResolvedValueOnce(undefined);
    await act(async () => { await latest.updateProject("p1", { icon: "rocket" }); });
    expect(service.updateProjectDB).toHaveBeenCalledWith("p1", { icon: "rocket" }, "ws-a");
    expect(latest.projects[0].icon).toBe("rocket");
  });

  it("jde při úpravě i odebrat", async () => {
    await mount("owner");
    service.updateProjectDB.mockResolvedValueOnce(undefined);
    await act(async () => { await latest.updateProject("p1", { icon: null }); });
    expect(service.updateProjectDB).toHaveBeenCalledWith("p1", { icon: null }, "ws-a");
  });

  it("se uloží i u nového projektu", async () => {
    await mount("owner");
    service.insertProject.mockResolvedValueOnce(undefined);
    await act(async () => { await latest.addProject({ name: "Nový", icon: "coffee" }).persistPromise; });
    expect(service.insertProject).toHaveBeenCalledWith(expect.objectContaining({ icon: "coffee" }), "user", "ws-a");
  });
});
