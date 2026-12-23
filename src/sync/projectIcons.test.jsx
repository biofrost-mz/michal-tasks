// @vitest-environment jsdom
import React, { act, useLayoutEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useProjectIconUpload } from "./projectIcons.js";
import { updateProjectDB } from "../services/projectService.js";

vi.mock("../services/projectService.js", () => ({ updateProjectDB: vi.fn() }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const KEY = "zentero.project-icon:";
let root, shown;

function Harness({ start, enabled }) {
  const [projects, setProjects] = useState(start);
  useLayoutEffect(() => { shown = projects; }, [projects]);
  useProjectIconUpload({ projects, setProjects, workspaceId: "ws-a", enabled });
  return null;
}
const mount = async (start, enabled = true) => {
  root = createRoot(document.createElement("div"));
  await act(async () => root.render(<Harness start={start} enabled={enabled} />));
};

beforeEach(() => { localStorage.clear(); updateProjectDB.mockReset().mockResolvedValue(undefined); });
afterEach(async () => { await act(async () => root.unmount()); });

describe("přenos piktogramů uložených jen v zařízení", () => {
  it("pošle místní piktogram do databáze a místní kopii smaže", async () => {
    localStorage.setItem(KEY + "p1", "rocket");
    await mount([{ id: "p1", icon: null }, { id: "p2", icon: null }]);
    expect(updateProjectDB.mock.calls).toEqual([["p1", { icon: "rocket" }, "ws-a"]]);
    expect(shown[0].icon).toBe("rocket");
    expect(localStorage.getItem(KEY + "p1")).toBeNull();
  });

  it("piktogram z databáze má přednost před starou místní kopií", async () => {
    localStorage.setItem(KEY + "p1", "rocket");
    await mount([{ id: "p1", icon: "coffee" }]);
    expect(updateProjectDB).not.toHaveBeenCalled();
    expect(shown[0].icon).toBe("coffee");
    expect(localStorage.getItem(KEY + "p1")).toBeNull();
  });

  it("při chybě místní kopii nechá a hned znovu nezkouší", async () => {
    updateProjectDB.mockRejectedValue(new Error("offline"));
    localStorage.setItem(KEY + "p1", "rocket");
    await mount([{ id: "p1", icon: null }]);
    expect(updateProjectDB).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(KEY + "p1")).toBe("rocket");
  });

  it("pozorovatel nic neposílá", async () => {
    localStorage.setItem(KEY + "p1", "rocket");
    await mount([{ id: "p1", icon: null }], false);
    expect(updateProjectDB).not.toHaveBeenCalled();
    expect(localStorage.getItem(KEY + "p1")).toBe("rocket");
  });
});
