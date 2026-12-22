// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listUnsavedTasks, putUnsavedTask, removeUnsavedTask } from "./unsavedTasks.js";

const task = (id) => ({ id, title: `Úkol ${id}` });

describe("neodeslané úkoly v zařízení", () => {
  beforeEach(() => localStorage.clear());

  it("uchová úkol i po znovunačtení a po uložení ho odebere", () => {
    putUnsavedTask("u", "ws", task("a"));
    putUnsavedTask("u", "ws", task("b"));
    expect(listUnsavedTasks("u", "ws").map((t) => t.id)).toEqual(["a", "b"]);
    removeUnsavedTask("u", "ws", "a");
    expect(listUnsavedTasks("u", "ws").map((t) => t.id)).toEqual(["b"]);
  });

  it("neukáže úkoly jiného uživatele ani prostoru", () => {
    putUnsavedTask("u", "ws", task("a"));
    expect(listUnsavedTasks("u", "jiny")).toEqual([]);
    expect(listUnsavedTasks("jiny", "ws")).toEqual([]);
  });

  it("stejný úkol nezdvojí", () => {
    putUnsavedTask("u", "ws", task("a"));
    putUnsavedTask("u", "ws", { ...task("a"), title: "Nový" });
    expect(listUnsavedTasks("u", "ws")).toEqual([{ id: "a", title: "Nový" }]);
  });

  it("poškozený záznam ani plné úložiště nespadnou", () => {
    localStorage.setItem("zentero:unsaved-tasks:u:ws", "{");
    expect(listUnsavedTasks("u", "ws")).toEqual([]);
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
    expect(putUnsavedTask("u", "ws", task("a"))).toBe(false);
    spy.mockRestore();
  });
});
