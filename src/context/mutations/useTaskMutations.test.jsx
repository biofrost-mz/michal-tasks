// @vitest-environment jsdom
import React, { act, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  insertTask: vi.fn(),
  insertTaskTags: vi.fn(),
  updateTaskDB: vi.fn(),
  updateTaskPositions: vi.fn(),
  deleteTaskDB: vi.fn(),
  syncTaskTags: vi.fn(),
}));

vi.mock("../../services/taskService.js", async () => {
  const actual = await vi.importActual("../../services/taskService.js");
  return {
    ...actual,
    insertTask: mocks.insertTask,
    insertTaskTags: mocks.insertTaskTags,
    updateTaskDB: mocks.updateTaskDB,
    updateTaskPositions: mocks.updateTaskPositions,
    deleteTaskDB: mocks.deleteTaskDB,
    syncTaskTags: mocks.syncTaskTags,
  };
});

import { useTaskMutations } from "./useTaskMutations.js";
import { createTaskMutationTracker } from "../../utils/taskMutationTracker.js";

function makeTask(overrides = {}) {
  return {
    id: "task-1",
    title: "Původní úkol",
    description: "Popis",
    status: "todo",
    priority: "low",
    dueDate: "2026-12-20",
    projectId: "proj-1",
    tagIds: [],
    phases: [],
    subtasks: [],
    position: 1000,
    createdAt: 1000,
    updatedAt: 1000,
    completedAt: null,
    starred: false,
    recurrence: null,
    remindAt: null,
    assigneeUserId: null,
    waitingFor: null,
    waitingContext: null,
    estimateMinutes: null,
    collaborators: [],
    workspaceId: "ws-1",
    ...overrides,
  };
}

describe("useTaskMutations", () => {
  let container;
  let root;
  let latest;
  let reportErrorSpy;
  let toastSpy;
  let pushUndoSpy;
  let guardSpy;
  let epochRef;
  let loadedContextRef;
  let trackerRef;
  let writeQueueRef;

  function Harness({
    initialTasks = [],
    initialDeleted = [],
    initialDetail = null,
    userId = "user-1",
    workspaceId = "ws-1",
    projects = [{ id: "proj-1", name: "Web" }],
    workspaceMembers = [{ userId: "user-2", displayName: "Eva", email: "eva@example.com" }],
  }) {
    const [tasks, setTasks] = useState(initialTasks);
    const [deletedTasks, setDeletedTasks] = useState(initialDeleted);
    const [taskDetail, setTaskDetail] = useState(initialDetail);
    const tasksRef = useRef(tasks);

    const api = useTaskMutations({
      tasksRef,
      deletedTasks,
      setTasks,
      setDeletedTasks,
      taskDetail,
      setTaskDetail,
      projects,
      workspaceMembers,
      userId,
      activeWorkspaceId: workspaceId,
      taskMutationTrackerRef: trackerRef,
      taskWriteQueueRef: writeQueueRef,
      mutationContextEpochRef: epochRef,
      loadedContextRef,
      reportError: reportErrorSpy,
      toast: toastSpy,
      pushUndo: pushUndoSpy,
      guardContentEdit: guardSpy,
    });

    useEffect(() => {
      tasksRef.current = tasks;
      latest = {
        tasks,
        deletedTasks,
        taskDetail,
        tasksRef,
        ...api,
      };
    });

    return null;
  }

  beforeEach(() => {
    vi.setSystemTime(new Date(2026, 11, 20, 12));
    localStorage.clear();
    Object.values(mocks).forEach((fn) => fn.mockReset());
    mocks.insertTask.mockResolvedValue({ ok: true, projectLinked: true });
    mocks.insertTaskTags.mockResolvedValue(true);
    mocks.updateTaskDB.mockResolvedValue({ id: "task-1" });
    mocks.updateTaskPositions.mockResolvedValue(undefined);
    mocks.deleteTaskDB.mockResolvedValue(undefined);
    mocks.syncTaskTags.mockResolvedValue(undefined);

    reportErrorSpy = vi.fn();
    toastSpy = vi.fn();
    pushUndoSpy = vi.fn();
    guardSpy = vi.fn(() => true);
    epochRef = { current: 1 };
    loadedContextRef = { current: { userId: "user-1", workspaceId: "ws-1" } };
    trackerRef = { current: createTaskMutationTracker() };
    writeQueueRef = { current: new Map() };

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    vi.useRealTimers();
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  describe("addTask", () => {
    const offline = { message: "TypeError: Failed to fetch" };
    const render = () => act(async () => { root.render(<Harness />); });

    it("úspěch ohlásí až po uložení, při chybě vůbec", async () => {
      mocks.insertTask.mockRejectedValue(offline);
      await render();
      await act(async () => { await latest.addTask({ id: "x", title: "Nápad" }).persistPromise; });
      expect(toastSpy).not.toHaveBeenCalled();
    });

    it("úkol zapsaný bez signálu zůstane v zařízení i po znovunačtení", async () => {
      mocks.insertTask.mockRejectedValue(offline);
      await render();
      await act(async () => { await latest.addTask({ id: "x", title: "Nápad", tagIds: ["g"] }, { recover: true }).persistPromise; });
      expect(latest.unsavedTasks).toMatchObject([{ id: "x", title: "Nápad", tagIds: ["g"] }]);
      expect(reportErrorSpy).not.toHaveBeenCalled(); // totéž říká lišta neodeslaných úkolů
      await act(async () => { root.unmount(); });
      root = createRoot(container);
      await render();
      expect(latest.unsavedTasks).toMatchObject([{ id: "x", title: "Nápad" }]);
    });

    it("uložený úkol v zařízení nezůstane a během odesílání se nehlásí jako neodeslaný", async () => {
      let release;
      mocks.insertTask.mockImplementation(() => new Promise((r) => { release = r; }));
      await render();
      let created;
      await act(async () => { created = latest.addTask({ id: "x", title: "Nápad" }, { recover: true }); });
      expect(latest.unsavedTasks).toEqual([]);
      await act(async () => { release({ ok: true }); await created.persistPromise; });
      expect(latest.unsavedTasks).toEqual([]);
      expect(localStorage.getItem("zentero:unsaved-tasks:user-1:ws-1")).toBeNull();
    });

    it("opakované odeslání úkol uloží se stejným ID a vrátí do seznamu", async () => {
      mocks.insertTask.mockRejectedValueOnce(offline);
      await render();
      await act(async () => { await latest.addTask({ id: "x", title: "Nápad", tagIds: ["g"] }, { recover: true }).persistPromise; });
      await act(async () => { await latest.retryUnsavedTasks(); });
      expect(mocks.insertTask).toHaveBeenLastCalledWith(expect.objectContaining({ id: "x" }), "user-1", "ws-1");
      expect(mocks.insertTaskTags).toHaveBeenCalledWith("x", ["g"], "user-1");
      expect(latest.tasks.map((t) => t.id)).toEqual(["x"]);
      expect(latest.unsavedTasks).toEqual([]);
    });

    it("když se první zápis povedl a ztratila se jen odpověď, opakování úkol nezdvojí", async () => {
      mocks.insertTask.mockRejectedValueOnce(offline).mockRejectedValueOnce({ code: "23505", message: "duplicate key" });
      await render();
      await act(async () => { await latest.addTask({ id: "x", title: "Nápad" }, { recover: true }).persistPromise; });
      await act(async () => { await latest.retryUnsavedTasks(); });
      expect(latest.unsavedTasks).toEqual([]);
      expect(latest.tasks.filter((t) => t.id === "x")).toHaveLength(1);
    });

    it("odeslání hned po startu najde úkol v zařízení, i když ho obrazovka ještě neukazuje", async () => {
      await render();
      localStorage.setItem("zentero:unsaved-tasks:user-1:ws-1", JSON.stringify([{ id: "x", title: "Nápad" }]));
      await act(async () => { await latest.retryUnsavedTasks({ silent: true }); });
      expect(mocks.insertTask).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem("zentero:unsaved-tasks:user-1:ws-1")).toBeNull();
    });

    it("jinou chybu než výpadek sítě ohlásí hned", async () => {
      mocks.insertTask.mockRejectedValue({ code: "42501", message: "denied" });
      await render();
      await act(async () => { await latest.addTask({ id: "x", title: "Nápad" }, { recover: true }).persistPromise; });
      expect(reportErrorSpy).toHaveBeenCalledTimes(1);
      expect(latest.unsavedTasks).toHaveLength(1);
    });

    it("krok zpět zruší i úkol, který ještě čeká na odeslání", async () => {
      mocks.insertTask.mockRejectedValue(offline);
      await render();
      await act(async () => { await latest.addTask({ id: "x", title: "Nápad" }, { recover: true }).persistPromise; });
      await act(async () => { await pushUndoSpy.mock.calls[0][1](); });
      expect(latest.unsavedTasks).toEqual([]);
      expect(latest.tasks).toEqual([]);
      expect(mocks.updateTaskDB).not.toHaveBeenCalled();
    });

    it("úkol, který server odmítá, nezablokuje odeslání ostatních", async () => {
      mocks.insertTask.mockImplementation(async (task) => {
        if (task.id === "a") throw { code: "42501", message: "denied" };
        return { ok: true };
      });
      localStorage.setItem("zentero:unsaved-tasks:user-1:ws-1", JSON.stringify([{ id: "a", title: "A" }, { id: "b", title: "B" }]));
      await render();
      await act(async () => { await latest.retryUnsavedTasks({ silent: true }); });
      expect(latest.unsavedTasks.map((t) => t.id)).toEqual(["a"]);
      expect(latest.tasks.map((t) => t.id)).toEqual(["b"]);
    });

    it("neodeslaný úkol jde zahodit", async () => {
      mocks.insertTask.mockRejectedValue(offline);
      await render();
      await act(async () => { await latest.addTask({ id: "x", title: "Nápad" }, { recover: true }).persistPromise; });
      await act(async () => { latest.discardUnsavedTask("x"); });
      expect(latest.unsavedTasks).toEqual([]);
    });

    it("bez signálu zůstane nový úkol v seznamu, jde upravit a odešle se v nové podobě", async () => {
      mocks.insertTask.mockRejectedValueOnce(offline);
      await render();
      let result;
      await act(async () => { result = await latest.addTask({ id: "x", title: "Nápad" }, { recover: true }).persistPromise; });
      expect(result).toMatchObject({ ok: true, data: { queued: true } });
      expect(toastSpy).not.toHaveBeenCalled();
      await act(async () => { await latest.updateTask("x", { title: "Lepší nápad", tagIds: ["g"] }); });
      expect(mocks.updateTaskDB).not.toHaveBeenCalled();
      expect(latest.tasks).toMatchObject([{ id: "x", title: "Lepší nápad", tagIds: ["g"] }]);
      await act(async () => { await latest.retryUnsavedTasks(); });
      expect(mocks.insertTask).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Lepší nápad" }), "user-1", "ws-1");
      expect(mocks.insertTaskTags).toHaveBeenCalledWith("x", ["g"], "user-1");
    });

    it("úprava, dokončení i smazání bez signálu se nevrátí zpět a počkají ve frontě", async () => {
      mocks.updateTaskDB.mockRejectedValue(new TypeError("Load failed"));
      mocks.syncTaskTags.mockRejectedValue(new TypeError("Load failed"));
      await act(async () => { root.render(<Harness initialTasks={[makeTask({ id: "a" }), makeTask({ id: "b" })]} />); });
      await act(async () => { await latest.updateTask("a", { title: "Nový", status: "done", tagIds: ["g"] }); });
      let removed;
      await act(async () => { removed = await latest.deleteTask("b"); });
      expect(removed.ok).toBe(true);
      expect(latest.tasks).toMatchObject([{ id: "a", title: "Nový", status: "done" }]);
      expect(reportErrorSpy).not.toHaveBeenCalled();
      const ops = JSON.parse(localStorage.getItem("zentero:outbox:user-1:ws-1"));
      expect(ops.map((o) => [o.id, o.type])).toEqual([["a", "update"], ["a", "tags"], ["b", "update"]]);
      expect(ops[0].before).toMatchObject({ title: "Původní úkol", status: "todo" });
      expect(toastSpy).not.toHaveBeenCalledWith(expect.anything(), "success");
      expect(ops[0].payload).toMatchObject({ title: "Nový", status: "done" });
    });

    it("další opakování bez signálu zůstane v seznamu i k odeslání", async () => {
      mocks.insertTask.mockRejectedValue(offline);
      await act(async () => { root.render(<Harness initialTasks={[makeTask({ recurrence: "weekly" })]} />); });
      await act(async () => { await latest.updateTask("task-1", { status: "done" }); await Promise.resolve(); });
      expect(reportErrorSpy).not.toHaveBeenCalled();
      expect(latest.tasks).toHaveLength(2);
      expect(latest.unsavedTasks).toMatchObject([{ title: "Původní úkol", dueDate: "2026-12-27", status: "todo" }]);
    });

    it("optimisticky přidá úkol, uloží do DB vč. tagů, zobrazí toast a zaregistruje undo", async () => {
      await act(async () => {
        root.render(<Harness />);
      });

      let created;
      let persistRes;
      await act(async () => {
        created = latest.addTask({
          id: "t-new",
          title: "  Nový úkol  ",
          tagIds: ["tag-a"],
        });
        persistRes = await created.persistPromise;
      });

      expect(persistRes).toEqual({ ok: true, data: { id: "t-new", taskPersisted: true, tagsPersisted: true } });
      expect(latest.tasks).toHaveLength(1);
      expect(latest.tasks[0].title).toBe("Nový úkol");
      expect(mocks.insertTask).toHaveBeenCalledWith(expect.objectContaining({ id: "t-new", title: "Nový úkol" }), "user-1", "ws-1");
      expect(mocks.insertTaskTags).toHaveBeenCalledWith("t-new", ["tag-a"], "user-1");
      expect(toastSpy).toHaveBeenCalledWith("Úkol vytvořen", "success");
      expect(pushUndoSpy).toHaveBeenCalledTimes(1);

      // Undo callback označí úkol jako deleted
      const undoFn = pushUndoSpy.mock.calls[0][1];
      await act(async () => {
        await undoFn();
      });
      expect(latest.tasks).toHaveLength(0);
      expect(mocks.updateTaskDB).toHaveBeenCalledWith(
        "t-new",
        expect.objectContaining({ status: "deleted" }), null, "ws-1", { status: "todo" },
      );
    });

    it("provede rollback a zavolá reportError při selhání insertTask", async () => {
      mocks.insertTask.mockRejectedValueOnce(new Error("DB insert error"));
      await act(async () => {
        root.render(<Harness />);
      });

      let res;
      await act(async () => {
        const created = latest.addTask({ id: "t-fail", title: "Selže" });
        res = await created.persistPromise;
      });

      expect(res.ok).toBe(false);
      expect(latest.tasks).toHaveLength(0);
      expect(reportErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining("Úkol se nepodařilo uložit"),
        expect.any(Error),
      );
    });

    it("fail-closed při zamítnutí guardContentEdit a offline režim bez DB volání", async () => {
      guardSpy.mockReturnValueOnce(false);
      await act(async () => {
        root.render(<Harness />);
      });
      expect(latest.addTask({ title: "Blokováno" })).toBeNull();
      expect(mocks.insertTask).not.toHaveBeenCalled();

      await act(async () => {
        root.render(<Harness userId={null} workspaceId={null} />);
      });
      let offline;
      await act(async () => {
        offline = latest.addTask({ id: "t-off", title: "Offline úkol" });
        await offline.persistPromise;
      });
      expect(latest.tasks).toHaveLength(1);
      expect(mocks.insertTask).not.toHaveBeenCalled();
    });
  });

  describe("updateTask", () => {
    it("optimisticky aktualizuje úkol a při chybě DB provede rollback i reportError", async () => {
      mocks.updateTaskDB.mockRejectedValueOnce(new Error("RLS denied"));
      await act(async () => {
        root.render(<Harness initialTasks={[makeTask({ priority: "low" })]} />);
      });

      let res;
      await act(async () => {
        res = await latest.updateTask("task-1", { priority: "high" });
      });

      expect(res.ok).toBe(false);
      expect(latest.tasks[0].priority).toBe("low");
      expect(reportErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining("Úkol se nepodařilo upravit"),
        expect.any(Error),
      );
    });

    it("oznamuje uložení až po potvrzení a střet vrátí na původní hodnotu", async () => {
      let finish;
      mocks.updateTaskDB.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
      await act(async () => { root.render(<Harness initialTasks={[makeTask()]} />); });
      let save;
      await act(async () => { save = latest.updateTask("task-1", { title: "Nový" }); });
      expect(toastSpy).not.toHaveBeenCalled();
      await act(async () => { finish({ id: "task-1" }); await save; });
      expect(toastSpy).toHaveBeenCalledWith("Název uložen", "success");
      mocks.updateTaskDB.mockRejectedValueOnce({ code: "PT409" });
      await act(async () => { await latest.updateTask("task-1", { title: "Střet" }); });
      expect(latest.tasks[0].title).toBe("Nový");
      expect(toastSpy).toHaveBeenCalledTimes(1);
    });

    it("serializuje souběžné mutace a při selhání první vrátí pouze neúspěšné pole", async () => {
      let rejectFirst;
      mocks.updateTaskDB
        .mockImplementationOnce(() => new Promise((_res, rej) => { rejectFirst = rej; }))
        .mockResolvedValueOnce({ id: "task-1" });

      await act(async () => {
        root.render(<Harness initialTasks={[makeTask({ priority: "low", starred: false })]} />);
      });

      let p1;
      let p2;
      await act(async () => {
        p1 = latest.updateTask("task-1", { priority: "high" }, { silent: true });
        p2 = latest.updateTask("task-1", { starred: true }, { silent: true });
      });

      expect(latest.tasks[0].priority).toBe("high");
      expect(latest.tasks[0].starred).toBe(true);
      expect(mocks.updateTaskDB).toHaveBeenCalledTimes(1);

      let r1;
      let r2;
      await act(async () => {
        rejectFirst(new Error("first failed"));
        [r1, r2] = await Promise.all([p1, p2]);
      });

      expect(r1.ok).toBe(false);
      expect(r2.ok).toBe(true);
      expect(latest.tasks[0].priority).toBe("low");
      expect(latest.tasks[0].starred).toBe(true);
      expect(mocks.updateTaskDB).toHaveBeenCalledTimes(2);
    });

    it("funkční updater přepočítá změnu nad potvrzenou bází a změna epochy zruší čekající zápis", async () => {
      let resolveFirst;
      mocks.updateTaskDB
        .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
        .mockResolvedValueOnce({ id: "task-1" });

      await act(async () => {
        root.render(<Harness initialTasks={[makeTask({ title: "A", priority: "low" })]} />);
      });

      let p1;
      let p2;
      await act(async () => {
        p1 = latest.updateTask("task-1", { priority: "medium" }, { silent: true });
        p2 = latest.updateTask("task-1", (base) => ({ title: `${base.title}-${base.priority}` }), { silent: true });
      });

      await act(async () => {
        resolveFirst({ id: "task-1" });
        await Promise.all([p1, p2]);
      });

      expect(mocks.updateTaskDB).toHaveBeenNthCalledWith(2, "task-1", { title: "A-medium" }, undefined, "ws-1", { title: "A" });
      expect(latest.tasks[0].title).toBe("A-medium");

      // Změna epochy během čekání ve frontě zruší zápis s context_changed
      let resolveBlock;
      mocks.updateTaskDB.mockImplementationOnce(() => new Promise((resolve) => { resolveBlock = resolve; }));
      let stale1;
      let stale2;
      await act(async () => {
        stale1 = latest.updateTask("task-1", { starred: true }, { silent: true });
        stale2 = latest.updateTask("task-1", { starred: false }, { silent: true });
        await Promise.resolve();
        epochRef.current += 1;
        resolveBlock({ id: "task-1" });
      });
      const [sr1, sr2] = await Promise.all([stale1, stale2]);
      expect(sr1).toEqual({ ok: false, reason: "context_changed" });
      expect(sr2).toEqual({ ok: false, reason: "context_changed" });
    });

    it("vrací forbidden, not_found, noop a synchronizuje tagIds bez rollbacku při chybě tagů", async () => {
      await act(async () => {
        root.render(<Harness initialTasks={[makeTask({ tagIds: ["old"] })]} />);
      });

      guardSpy.mockReturnValueOnce(false);
      await expect(latest.updateTask("task-1", { title: "X" })).resolves.toEqual({ ok: false, reason: "forbidden" });
      await expect(latest.updateTask("missing", { title: "X" })).resolves.toEqual({ ok: false, reason: "not_found" });
      await expect(latest.updateTask("task-1", { id: "evil", workspaceId: "ws-2" })).resolves.toEqual({ ok: false, reason: "noop" });

      mocks.syncTaskTags.mockRejectedValueOnce(new Error("tag sync fail"));
      let tagRes;
      await act(async () => {
        tagRes = await latest.updateTask("task-1", { tagIds: ["new"] }, { silent: true });
      });

      expect(tagRes).toMatchObject({ ok: false, error: expect.any(Error) });
      expect(mocks.syncTaskTags).toHaveBeenCalledWith("task-1", ["old"], ["new"], "user-1");
      expect(latest.tasks[0].tagIds).toEqual(["new"]);
      expect(reportErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining("Štítky se nepodařilo uložit"),
        expect.any(Error),
      );
    });
  });

  describe("recurrence", () => {
    it("po dokončení opakujícího se úkolu založí další výskyt s resetovanými podúkoly a chybu ohlásí", async () => {
      await act(async () => {
        root.render(
          <Harness
            initialTasks={[
              makeTask({
                id: "rec-1",
                title: "Denní standup",
                status: "todo",
                dueDate: "2026-12-20",
                recurrence: "daily",
                tagIds: ["tag-r"],
                subtasks: [{ id: "s1", text: "Zkontrolovat poznámky", done: true }],
              }),
            ]}
          />,
        );
      });

      await act(async () => {
        await latest.updateTask("rec-1", { status: "done" }, { silent: true });
      });

      expect(latest.tasks).toHaveLength(2);
      const next = latest.tasks.find((t) => t.id !== "rec-1");
      expect(next).toMatchObject({
        title: "Denní standup",
        status: "todo",
        dueDate: "2026-12-21",
        recurrence: "daily",
        tagIds: ["tag-r"],
        subtasks: [{ id: "s1", text: "Zkontrolovat poznámky", done: false }],
      });
      expect(mocks.insertTask).toHaveBeenCalledTimes(1);
      expect(mocks.insertTaskTags).toHaveBeenCalledWith(next.id, ["tag-r"], "user-1");

      // Selhání insertTask pro druhou opakující se kopii se ohlásí a úkol zůstane v zařízení
      mocks.insertTask.mockRejectedValueOnce(new Error("recurring insert failed"));
      await act(async () => {
        await latest.updateTask(next.id, { status: "done" }, { silent: true });
      });

      expect(latest.tasks).toHaveLength(2);
      expect(reportErrorSpy).toHaveBeenCalledTimes(1);
      expect(latest.unsavedTasks).toHaveLength(1);
    });
  });

  describe("deleteTask, restoreTask, hardDeleteTask", () => {
    it("deleteTask přesune úkol do koše, zavře detail, nabídne undo a při chybě vrátí zpět", async () => {
      await act(async () => {
        root.render(<Harness initialTasks={[makeTask()]} initialDetail="task-1" />);
      });

      let delRes;
      await act(async () => {
        delRes = await latest.deleteTask("task-1");
      });

      expect(delRes.ok).toBe(true);
      expect(latest.tasks).toHaveLength(0);
      expect(latest.deletedTasks).toHaveLength(1);
      expect(latest.taskDetail).toBeNull();
      expect(pushUndoSpy).toHaveBeenCalledTimes(1);

      // Undo obnoví úkol zpět z koše
      const undoRestore = pushUndoSpy.mock.calls[0][1];
      await act(async () => {
        await undoRestore();
      });
      expect(latest.tasks).toHaveLength(1);
      expect(latest.deletedTasks).toHaveLength(0);

      // Stejná akce je v hlášce; podruhé už nic neudělá (jinak by byl úkol v seznamu dvakrát)
      const shown = toastSpy.mock.calls.find(([m]) => m?.title === "Úkol je v koši")[0];
      expect(shown.action.label).toBe("Vrátit");
      await act(async () => { await shown.action.run(); });
      expect(latest.tasks).toHaveLength(1);

      // Hromadné mazání hlášky nezahltí, ale vrátit jde taky
      toastSpy.mockClear();
      let silent;
      await act(async () => { silent = await latest.deleteTask("task-1", { silent: true }); });
      expect(toastSpy).not.toHaveBeenCalled();
      await act(async () => { await silent.undo(); });
      expect(latest.tasks).toHaveLength(1);

      // Rollback při chybě DB
      mocks.updateTaskDB.mockRejectedValueOnce(new Error("delete denied"));
      let failRes;
      await act(async () => {
        failRes = await latest.deleteTask("task-1");
      });
      expect(failRes.ok).toBe(false);
      expect(latest.tasks).toHaveLength(1);
      expect(latest.deletedTasks).toHaveLength(0);
      expect(reportErrorSpy).toHaveBeenCalled();

      // Fail-closed při zamítnutí oprávnění nebo jiném workspace
      guardSpy.mockReturnValueOnce(false);
      await expect(latest.deleteTask("task-1")).resolves.toEqual({ ok: false });
      loadedContextRef.current = { userId: "user-1", workspaceId: "ws-other" };
      await expect(latest.deleteTask("task-1")).resolves.toEqual({ ok: false });
    });

    it("restoreTask obnoví úkol s povoleným stavem (fallback todo) a vrátí zpět při chybě", async () => {
      const deleted = makeTask({ id: "t-del", status: "deleted" });
      await act(async () => {
        root.render(<Harness initialDeleted={[deleted]} />);
      });

      await act(async () => {
        await latest.restoreTask("t-del", { status: "waiting" });
      });
      expect(latest.tasks[0].status).toBe("waiting");
      expect(latest.deletedTasks).toHaveLength(0);

      // Fallback na todo při neplatném statusu + rollback při chybě
      mocks.updateTaskDB.mockRejectedValueOnce(new Error("restore fail"));
      await act(async () => {
        root.render(<Harness key="restore-fail" initialDeleted={[makeTask({ id: "t-del-2", status: "deleted" })]} />);
      });
      let res;
      await act(async () => {
        res = await latest.restoreTask("t-del-2", { status: "invalid" });
      });
      expect(res.ok).toBe(false);
      expect(latest.deletedTasks.some((x) => x.id === "t-del-2")).toBe(true);
      expect(mocks.updateTaskDB).toHaveBeenLastCalledWith(
        "t-del-2",
        expect.objectContaining({ status: "todo" }),
        null,
        "ws-1", { status: "deleted" },
      );
    });

    it("hardDeleteTask smaže úkol přes deleteTaskDB a při chybě provede rollback", async () => {
      const deleted = makeTask({ id: "t-hard", status: "deleted" });
      await act(async () => {
        root.render(<Harness initialDeleted={[deleted]} />);
      });

      await act(async () => {
        latest.hardDeleteTask("t-hard");
        await Promise.resolve();
      });
      expect(mocks.deleteTaskDB).toHaveBeenCalledWith("t-hard");
      expect(latest.deletedTasks).toHaveLength(0);

      mocks.deleteTaskDB.mockRejectedValueOnce(new Error("hard delete failed"));
      await act(async () => {
        root.render(<Harness key="hard-fail" initialDeleted={[makeTask({ id: "t-hard-2", status: "deleted" })]} />);
      });
      await act(async () => {
        latest.hardDeleteTask("t-hard-2");
        await new Promise((r) => setTimeout(r, 0));
      });
      expect(latest.deletedTasks.some((x) => x.id === "t-hard-2")).toBe(true);
      expect(reportErrorSpy).toHaveBeenCalledWith(
        expect.stringContaining("Úkol se nepodařilo trvale smazat"),
        expect.any(Error),
      );
    });
  });

  describe("reorderTasks", () => {
    it("uloží pozice přes updateTaskPositions, odmítne neplatné vstupy a nahlásí chybu při selhání", async () => {
      const t1 = makeTask({ id: "t1", position: 100 });
      const t2 = makeTask({ id: "t2", position: 200 });
      await act(async () => {
        root.render(<Harness initialTasks={[t1, t2]} />);
      });

      // Neznámé ID
      await expect(latest.reorderTasks([{ id: "unknown" }])).resolves.toEqual({ ok: false });
      expect(mocks.updateTaskPositions).not.toHaveBeenCalled();

      // Zamítnuté oprávnění
      guardSpy.mockReturnValueOnce(false);
      await expect(latest.reorderTasks([t2, t1])).resolves.toEqual({ ok: false });

      // Workspace mismatch
      loadedContextRef.current = { userId: "user-1", workspaceId: "ws-other" };
      await expect(latest.reorderTasks([t2, t1])).resolves.toEqual({ ok: false });
      loadedContextRef.current = { userId: "user-1", workspaceId: "ws-1" };

      // Úspěšné přeuspořádání
      let okRes;
      await act(async () => {
        okRes = await latest.reorderTasks([t2, t1]);
      });
      expect(okRes).toEqual({ ok: true });
      expect(mocks.updateTaskPositions).toHaveBeenCalledWith([
        { id: "t2", position: 1000 },
        { id: "t1", position: 2000 },
      ]);
      expect(latest.tasks.find((t) => t.id === "t2").position).toBe(1000);
      expect(latest.tasks.find((t) => t.id === "t1").position).toBe(2000);

      // Selhání DB nahlásí chybu a nezmění pozice
      mocks.updateTaskPositions.mockRejectedValueOnce(new Error("reorder failed"));
      let failRes;
      await act(async () => {
        failRes = await latest.reorderTasks([t1, t2]);
      });
      expect(failRes).toEqual({ ok: false });
      expect(latest.tasks.find((t) => t.id === "t2").position).toBe(1000);
      expect(reportErrorSpy).toHaveBeenCalledWith("Pořadí úkolů se nepodařilo uložit");
    });
  });
});
