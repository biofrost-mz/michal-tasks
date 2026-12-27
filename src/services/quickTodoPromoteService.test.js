// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearPromotedQuickTodoRecord,
  derivePromotedTaskId,
  loadPromotedQuickTodoRecord,
  promoteQuickTodoToTask,
  savePromotedQuickTodoRecord,
} from "./quickTodoPromoteService.js";

describe("quickTodoPromoteService (Sprint 02B.2 / Z05)", () => {
  const sampleTodo = {
    id: "qt-1",
    text: "Koupit router a nastavit VPN",
    description: "Podrobnosti z QuickTodo",
    priority: "high",
    dueDate: "2026-12-22",
    tags: ["IT", "Nakup"],
  };
  const tags = [
    { id: "tag-it", name: "it" },
    { id: "tag-nakup", name: "Nákup" },
    { id: "tag-other", name: "Osobní" },
  ];

  beforeEach(() => {
    localStorage.clear();
  });

  it("úspěšný dvoufázový převod vytvoří 1 úkol se všemi daty a archivuje až po potvrzení insertu", async () => {
    const order = [];
    let resolveCreate;
    const addTask = vi.fn(() => {
      order.push("addTask_called");
      return {
        id: "task-created-1",
        persistPromise: new Promise((resolve) => {
          resolveCreate = () => {
            order.push("task_persisted");
            resolve({ ok: true });
          };
        }),
      };
    });
    const archiveQuickTodo = vi.fn(async () => {
      order.push("archiveQuickTodo_called");
      return { ok: true };
    });

    const p = promoteQuickTodoToTask({
      todo: sampleTodo,
      tags,
      userId: "user-1",
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      addTask,
      archiveQuickTodo,
    });

    // Během probíhajícího insertu úkolu ještě nesmí proběhnout archivace
    await Promise.resolve();
    expect(archiveQuickTodo).not.toHaveBeenCalled();

    resolveCreate();
    const res = await p;

    expect(res).toEqual({ ok: true, taskId: "task-created-1", resumedFromPartial: false });
    expect(order).toEqual(["addTask_called", "task_persisted", "archiveQuickTodo_called"]);
    expect(addTask).toHaveBeenCalledWith(
      {
        id: derivePromotedTaskId("qt-1", "ws-1"),
        title: "Koupit router a nastavit VPN",
        description: "Podrobnosti z QuickTodo",
        priority: "high",
        dueDate: "2026-12-22",
        tagIds: ["tag-it", "tag-nakup"],
        status: "todo",
      },
      { silent: true, skipUndo: true },
    );
    expect(loadPromotedQuickTodoRecord("user-1", "ws-1", "qt-1")).toBeNull();
  });

  it("při převodu zachová vybraný projekt, řešitele, odhad a stav", async () => {
    const addTask = vi.fn(() => ({ id: "task-created", persistPromise: Promise.resolve({ ok: true }) }));
    const archiveQuickTodo = vi.fn(async () => ({ ok: true }));
    const result = await promoteQuickTodoToTask({
      todo: sampleTodo,
      taskOptions: { projectId: "project-1", assigneeUserId: "member-1", estimateMinutes: 45, status: "doing" },
      tags,
      userId: "user-1",
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      addTask,
      archiveQuickTodo,
    });
    expect(result.ok).toBe(true);
    expect(addTask).toHaveBeenCalledWith(expect.objectContaining({ projectId: "project-1", assigneeUserId: "member-1", estimateMinutes: 45, status: "doing", tagIds: ["tag-it", "tag-nakup"] }), { silent: true, skipUndo: true });
    expect(archiveQuickTodo).toHaveBeenCalledTimes(1);
  });

  it("při převodu předá i připomínku, opakování, čekání a změněné štítky", async () => {
    const addTask = vi.fn(() => ({ id: "task-created", persistPromise: Promise.resolve({ ok: true }) }));
    await promoteQuickTodoToTask({
      todo: sampleTodo,
      taskOptions: { status: "waiting", waitingFor: "Eva", remindAt: "2027-01-05T08:00:00.000Z", recurrence: "weekly", tagIds: ["tag-it"] },
      tags, userId: "user-1", activeWorkspaceId: "ws-1", canEditContent: true, addTask, archiveQuickTodo: vi.fn(async () => ({ ok: true })),
    });
    expect(addTask.mock.calls[0][0]).toMatchObject({ status: "waiting", waitingFor: "Eva", remindAt: "2027-01-05T08:00:00.000Z", recurrence: "weekly", tagIds: ["tag-it"] });
  });

  it("selhání vytvoření úkolu nearchivuje původní QuickTodo a zachová ho", async () => {
    const addTask = vi.fn(() => ({
      id: "task-failed",
      persistPromise: Promise.resolve({ ok: false, error: new Error("RLS insert denied") }),
    }));
    const archiveQuickTodo = vi.fn();

    const res = await promoteQuickTodoToTask({
      todo: sampleTodo,
      tags,
      userId: "user-1",
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      addTask,
      archiveQuickTodo,
    });

    expect(res.ok).toBe(false);
    expect(res.stage).toBe("create_task");
    expect(archiveQuickTodo).not.toHaveBeenCalled();
    expect(loadPromotedQuickTodoRecord("user-1", "ws-1", "qt-1")).toBeNull();
  });

  it("částečné selhání (úkol vytvořen, archivace selže) dovolí bezpečně dokončit bez duplicitního úkolu i po reloadu", async () => {
    const addTask = vi.fn(() => ({
      id: "task-created-once",
      persistPromise: Promise.resolve({ ok: true }),
    }));
    const archiveFail = vi.fn().mockResolvedValueOnce({ ok: false, error: new Error("Network lost") });

    const first = await promoteQuickTodoToTask({
      todo: sampleTodo,
      tags,
      userId: "user-1",
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      addTask,
      archiveQuickTodo: archiveFail,
    });

    expect(first).toMatchObject({
      ok: false,
      partial: true,
      stage: "archive_quick_todo",
      taskId: "task-created-once",
    });
    expect(addTask).toHaveBeenCalledTimes(1);
    expect(loadPromotedQuickTodoRecord("user-1", "ws-1", "qt-1")).toMatchObject({
      taskId: "task-created-once",
    });

    // Po reloadu nebo při opakovaném kliku už nesmí znovu volat addTask — jen dokončí archivaci
    const archiveRetryOk = vi.fn().mockResolvedValueOnce({ ok: true });
    const retry = await promoteQuickTodoToTask({
      todo: sampleTodo,
      tags,
      userId: "user-1",
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      addTask,
      archiveQuickTodo: archiveRetryOk,
    });

    expect(retry).toEqual({ ok: true, taskId: "task-created-once", resumedFromPartial: true });
    expect(addTask).toHaveBeenCalledTimes(1);
    expect(archiveRetryOk).toHaveBeenCalledTimes(1);
    expect(loadPromotedQuickTodoRecord("user-1", "ws-1", "qt-1")).toBeNull();
  });

  it("dokončí plánování po výpadku před archivací a nevytvoří druhý úkol", async () => {
    const planDate = "2026-12-29";
    const addTask = vi.fn(() => ({ id: "task-planned", persistPromise: Promise.resolve({ ok: true }) }));
    const scheduleTask = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const archiveQuickTodo = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true });
    const input = {
      todo: sampleTodo, userId: "user-1", activeWorkspaceId: "ws-1",
      canEditContent: true, addTask, scheduleTask, archiveQuickTodo,
    };
    expect(await promoteQuickTodoToTask({ ...input, taskOptions: { planDate } })).toMatchObject({
      partial: true, stage: "schedule_task",
    });
    expect(archiveQuickTodo).not.toHaveBeenCalled();
    expect(loadPromotedQuickTodoRecord("user-1", "ws-1", sampleTodo.id)).toMatchObject({ planDate, planSaved: false });

    expect(await promoteQuickTodoToTask(input)).toMatchObject({ partial: true, stage: "archive_quick_todo" });
    expect(scheduleTask).toHaveBeenLastCalledWith("task-planned", planDate);
    expect(await promoteQuickTodoToTask(input)).toMatchObject({ ok: true, planDate });
    expect(scheduleTask).toHaveBeenCalledTimes(2);
    expect(addTask).toHaveBeenCalledTimes(1);
    expect(addTask.mock.calls[0][0].dueDate).toBe(sampleTodo.dueDate);
  });

  it("dvojklik nespustí dvě paralelní konverze a respektuje práva viewer i změnu workspace", async () => {
    const inFlightSet = new Set();
    let resolveCreate;
    const addTask = vi.fn(() => ({
      id: "t-double",
      persistPromise: new Promise((r) => { resolveCreate = () => r({ ok: true }); }),
    }));
    const archiveQuickTodo = vi.fn().mockResolvedValue({ ok: true });

    const p1 = promoteQuickTodoToTask({
      todo: sampleTodo,
      userId: "user-1",
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      addTask,
      archiveQuickTodo,
      inFlightSet,
    });
    const p2 = promoteQuickTodoToTask({
      todo: sampleTodo,
      userId: "user-1",
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      addTask,
      archiveQuickTodo,
      inFlightSet,
    });

    resolveCreate();
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.ok).toBe(true);
    expect(r2).toEqual({ ok: false, reason: "in_flight" });
    expect(addTask).toHaveBeenCalledTimes(1);

    // Viewer nemůže převádět
    const viewerRes = await promoteQuickTodoToTask({
      todo: sampleTodo,
      canEditContent: false,
      addTask,
      archiveQuickTodo,
    });
    expect(viewerRes).toEqual({ ok: false, reason: "forbidden" });

    // Změna workspace izoluje recovery stopu a přeruší archivaci v cizím kontextu
    savePromotedQuickTodoRecord("user-1", "ws-a", "qt-ws", "t-ws-a");
    expect(loadPromotedQuickTodoRecord("user-1", "ws-b", "qt-ws")).toBeNull();
    clearPromotedQuickTodoRecord("user-1", "ws-a", "qt-ws");
  });

  it("Q01: úspěšný insert hlavního řádku úkolu se selháním tagů dokončí archivaci bez duplicity a oznámí tagsSynced: false", async () => {
    const dbTasks = new Map();
    const expectedTaskId = derivePromotedTaskId("qt-1", "ws-1");
    const addTask = vi.fn((taskPayload) => {
      dbTasks.set(taskPayload.id, taskPayload);
      return {
        id: taskPayload.id,
        persistPromise: Promise.resolve({
          ok: true,
          data: { id: taskPayload.id, taskPersisted: true, tagsPersisted: false },
        }),
      };
    });
    const archiveQuickTodo = vi.fn().mockResolvedValue({ ok: true });

    const res = await promoteQuickTodoToTask({
      todo: sampleTodo,
      tags,
      userId: "user-1",
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      addTask,
      archiveQuickTodo,
      findTaskById: async (id) => (dbTasks.has(id) ? { id } : null),
    });

    expect(res).toEqual({
      ok: true,
      taskId: expectedTaskId,
      resumedFromPartial: false,
      tagsSynced: false,
    });
    expect(archiveQuickTodo).toHaveBeenCalledTimes(1);
    expect(dbTasks.size).toBe(1);
  });

  it("Q01: ztráta odpovědi po úspěšném DB insertu a bez localStorage nevytvoří při opakování duplicitní úkol", async () => {
    const dbTasks = new Map();
    const expectedTaskId = derivePromotedTaskId("qt-1", "ws-1");

    const addTaskLostResponse = vi.fn((taskPayload) => {
      // Řádek v DB skutečně vznikl, ale klient dostal síťovou chybu / ztracenou odpověď
      dbTasks.set(taskPayload.id, { ...taskPayload });
      return {
        id: taskPayload.id,
        persistPromise: Promise.resolve({ ok: false, error: new Error("Failed to fetch") }),
      };
    });
    const archiveQuickTodo = vi.fn().mockResolvedValue({ ok: true });

    const first = await promoteQuickTodoToTask({
      todo: sampleTodo,
      tags,
      userId: "user-1",
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      addTask: addTaskLostResponse,
      archiveQuickTodo,
      findTaskById: async () => null,
    });
    expect(first.ok).toBe(false);
    expect(archiveQuickTodo).not.toHaveBeenCalled();

    // Vyprázdníme nebo zablokujeme localStorage -> opakovaný pokus po reloadu musí poznat existující úkol v DB
    localStorage.clear();
    const addTaskRetry = vi.fn();
    const second = await promoteQuickTodoToTask({
      todo: sampleTodo,
      tags,
      userId: "user-1",
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      addTask: addTaskRetry,
      archiveQuickTodo,
      findTaskById: async (id) => (dbTasks.has(id) ? { id } : null),
    });

    expect(second).toMatchObject({
      ok: true,
      taskId: expectedTaskId,
      resumedFromPartial: true,
    });
    expect(addTaskRetry).not.toHaveBeenCalled();
    expect(archiveQuickTodo).toHaveBeenCalledTimes(1);
    expect(dbTasks.size).toBe(1);
  });

  it("Q01: zablokovaný localStorage při selhání archivace nebrání bezpečnému dokončení bez duplicity při opakování", async () => {
    const dbTasks = new Map();
    const expectedTaskId = derivePromotedTaskId("qt-1", "ws-1");
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });

    const addTask = vi.fn((taskPayload) => {
      dbTasks.set(taskPayload.id, taskPayload);
      return { id: taskPayload.id, persistPromise: Promise.resolve({ ok: true }) };
    });
    const archiveFail = vi.fn().mockResolvedValueOnce({ ok: false, error: new Error("Archive fail") });

    const first = await promoteQuickTodoToTask({
      todo: sampleTodo,
      tags,
      userId: "user-1",
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      addTask,
      archiveQuickTodo: archiveFail,
      findTaskById: async (id) => (dbTasks.has(id) ? { id } : null),
    });

    expect(first.ok).toBe(false);
    expect(first.partial).toBe(true);
    expect(first.taskId).toBe(expectedTaskId);
    expect(loadPromotedQuickTodoRecord("user-1", "ws-1", "qt-1")).toBeNull();

    const archiveOk = vi.fn().mockResolvedValueOnce({ ok: true });
    const retry = await promoteQuickTodoToTask({
      todo: sampleTodo,
      tags,
      userId: "user-1",
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      addTask,
      archiveQuickTodo: archiveOk,
      findTaskById: async (id) => (dbTasks.has(id) ? { id } : null),
    });
    setItemSpy.mockRestore();

    expect(retry).toEqual({
      ok: true,
      taskId: expectedTaskId,
      resumedFromPartial: true,
    });
    expect(addTask).toHaveBeenCalledTimes(1);
    expect(archiveOk).toHaveBeenCalledTimes(1);
    expect(dbTasks.size).toBe(1);
  });

  it("A1: stale recovery záznam na smazaný/chybějící úkol nearchivuje QuickTodo slepě a chyba ověření DB archivaci zastaví", async () => {
    savePromotedQuickTodoRecord("user-1", "ws-1", "qt-1", "deleted-task-1");

    const archiveQuickTodo = vi.fn().mockResolvedValue({ ok: true });
    const addTask = vi.fn((payload) => ({
      id: payload.id,
      persistPromise: Promise.resolve({ ok: true }),
    }));

    // Nejasný výsledek DB ověření -> nearchivovat a nevytvářet duplicitu
    const verifyErrRes = await promoteQuickTodoToTask({
      todo: sampleTodo,
      tags,
      userId: "user-1",
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      addTask,
      archiveQuickTodo,
      findTaskById: vi.fn().mockRejectedValueOnce(new Error("DB unreachable")),
    });
    expect(verifyErrRes.ok).toBe(false);
    expect(verifyErrRes.stage).toBe("verify_task");
    expect(archiveQuickTodo).not.toHaveBeenCalled();
    expect(addTask).not.toHaveBeenCalled();

    // Recovery záznam ukazuje na smazaný úkol -> vyčistí se a založí platný úkol
    const deletedTargetRes = await promoteQuickTodoToTask({
      todo: sampleTodo,
      tags,
      userId: "user-1",
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      addTask,
      archiveQuickTodo,
      findTaskById: vi.fn().mockResolvedValueOnce({ id: "deleted-task-1", workspace_id: "ws-1", status: "deleted" }),
    });
    expect(deletedTargetRes).toMatchObject({
      ok: true,
      taskId: derivePromotedTaskId("qt-1", "ws-1"),
      resumedFromPartial: false,
    });
    expect(addTask).toHaveBeenCalledTimes(1);
    expect(archiveQuickTodo).toHaveBeenCalledTimes(1);
  });

  it("A1: změna kontextu během asynchronního DB ověření nespustí insert ani archivaci", async () => {
    let active = true;
    const addTask = vi.fn();
    const archiveQuickTodo = vi.fn();

    const res = await promoteQuickTodoToTask({
      todo: sampleTodo,
      tags,
      userId: "user-1",
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      addTask,
      archiveQuickTodo,
      isStillActive: () => active,
      findTaskById: async () => {
        active = false;
        return null;
      },
    });

    expect(res).toEqual({ ok: false, reason: "stale" });
    expect(addTask).not.toHaveBeenCalled();
    expect(archiveQuickTodo).not.toHaveBeenCalled();
  });
});
