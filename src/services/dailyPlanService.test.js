import { describe, expect, it, vi } from "vitest";
import { applyDailyPlanTopTasks, resolveDailyPlanTasks } from "./dailyPlanService.js";

describe("dailyPlanService (Z02)", () => {
  it("označí pouze { starred: true } u úkolu bez termínu i s termínem a nikdy nenastavuje dueDate", async () => {
    const tasks = [
      {
        id: "t-no-due",
        title: "Připravit podklady",
        status: "todo",
        dueDate: null,
        remindAt: "2026-12-14T09:00:00Z",
        priority: "high",
        recurrence: "weekly",
        projectId: "p1",
        subtasks: [{ id: "s1", text: "Krok 1", done: false }],
        phases: [{ id: "ph1", date: 1000, text: "Poznámka" }],
        starred: false,
        workspaceId: "ws-1",
      },
      {
        id: "t-with-due",
        title: "Zavolat klientovi",
        status: "doing",
        dueDate: "2026-12-20",
        remindAt: null,
        priority: "medium",
        recurrence: null,
        projectId: "p2",
        subtasks: [],
        phases: [],
        starred: false,
        workspaceId: "ws-1",
      },
    ];

    const plan = "Dnes udělej **Připravit podklady** a odpoledne **Zavolat klientovi**.";
    const resolved = resolveDailyPlanTasks(plan, tasks, "ws-1");

    expect(resolved.targetsToStar.map((t) => t.id)).toEqual(["t-no-due", "t-with-due"]);

    const updateTask = vi.fn().mockResolvedValue({ ok: true });
    const toast = vi.fn();

    const res = await applyDailyPlanTopTasks({
      targetsToStar: resolved.targetsToStar,
      tasks,
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      updateTask,
      toast,
    });

    expect(res).toEqual({ ok: true, updatedIds: ["t-no-due", "t-with-due"], failedIds: [] });
    expect(updateTask).toHaveBeenCalledTimes(2);
    expect(updateTask).toHaveBeenNthCalledWith(1, "t-no-due", { starred: true }, { silent: true });
    expect(updateTask).toHaveBeenNthCalledWith(2, "t-with-due", { starred: true }, { silent: true });

    // U žádného volání nesmí být dueDate, remindAt, priority, status atd.
    for (const call of updateTask.mock.calls) {
      expect(Object.keys(call[1])).toEqual(["starred"]);
    }
    expect(toast).toHaveBeenCalledWith("Přidáno 2 mezi Top úkoly ⭐", "success");
  });

  it("přeskočí již označené Top úkoly a zbytečně je neaktualizuje", async () => {
    const tasks = [
      { id: "t-1", title: "První úkol", status: "todo", starred: true, workspaceId: "ws-1" },
      { id: "t-2", title: "Druhý úkol", status: "todo", starred: false, workspaceId: "ws-1" },
    ];
    const plan = "Priorita: První úkol a potom Druhý úkol.";
    const resolved = resolveDailyPlanTasks(plan, tasks, "ws-1");

    expect(resolved.topCandidates.map((t) => t.id)).toEqual(["t-1", "t-2"]);
    expect(resolved.targetsToStar.map((t) => t.id)).toEqual(["t-2"]);
    expect(resolved.alreadyStarredCount).toBe(1);

    const updateTask = vi.fn().mockResolvedValue({ ok: true });
    await applyDailyPlanTopTasks({
      targetsToStar: resolved.targetsToStar,
      tasks,
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      updateTask,
    });

    expect(updateTask).toHaveBeenCalledTimes(1);
    expect(updateTask).toHaveBeenCalledWith("t-2", { starred: true }, { silent: true });
  });

  it("filtruje neplatné cíle (done, deleted, jiný workspace) a vyřadí nejednoznačné duplicitní názvy", async () => {
    const tasks = [
      { id: "t-done", title: "Hotový úkol", status: "done", starred: false, workspaceId: "ws-1" },
      { id: "t-del", title: "Smazaný úkol", status: "deleted", starred: false, workspaceId: "ws-1" },
      { id: "t-other-ws", title: "Cizí workspace úkol", status: "todo", starred: false, workspaceId: "ws-2" },
      { id: "t-dup-1", title: "Zavolat Petrovi", status: "todo", starred: false, workspaceId: "ws-1" },
      { id: "t-dup-2", title: "Zavolat Petrovi", status: "doing", starred: false, workspaceId: "ws-1" },
      { id: "t-ok", title: "Jednoznačný úkol", status: "todo", starred: false, workspaceId: "ws-1" },
    ];

    const plan = "Udělej Hotový úkol, Smazaný úkol, Cizí workspace úkol, Zavolat Petrovi a Jednoznačný úkol.";
    const resolved = resolveDailyPlanTasks(plan, tasks, "ws-1");

    expect(resolved.mentionedTasks.map((t) => t.id)).toEqual(["t-ok"]);
    expect(resolved.targetsToStar.map((t) => t.id)).toEqual(["t-ok"]);
    expect(resolved.ambiguousTitles).toEqual(["Zavolat Petrovi"]);

    // Zamezení duplicitním mutacím při předání stejného ID vícekrát nebo neplatného cíle
    const updateTask = vi.fn().mockResolvedValue({ ok: true });
    await applyDailyPlanTopTasks({
      targetsToStar: [
        tasks[5],
        tasks[5],
        tasks[0],
        tasks[2],
        { id: "neexistujici", starred: false },
      ],
      tasks,
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      updateTask,
    });

    expect(updateTask).toHaveBeenCalledTimes(1);
    expect(updateTask).toHaveBeenCalledWith("t-ok", { starred: true }, { silent: true });
  });

  it("respektuje canEditContent = false", async () => {
    const tasks = [{ id: "t-1", title: "Úkol A", status: "todo", starred: false, workspaceId: "ws-1" }];
    const updateTask = vi.fn();
    const toast = vi.fn();

    const res = await applyDailyPlanTopTasks({
      targetsToStar: tasks,
      tasks,
      activeWorkspaceId: "ws-1",
      canEditContent: false,
      updateTask,
      toast,
    });

    expect(res).toEqual({ ok: false, reason: "forbidden", updatedIds: [], failedIds: [] });
    expect(updateTask).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it("při selhání persistence neoznamuje falešný úspěch", async () => {
    const tasks = [
      { id: "t-1", title: "Úkol 1", status: "todo", starred: false, workspaceId: "ws-1" },
      { id: "t-2", title: "Úkol 2", status: "todo", starred: false, workspaceId: "ws-1" },
    ];
    const toast = vi.fn();
    const updateTask = vi.fn()
      .mockResolvedValueOnce({ ok: false, error: new Error("Network error") })
      .mockResolvedValueOnce({ ok: true });

    const partial = await applyDailyPlanTopTasks({
      targetsToStar: tasks,
      tasks,
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      updateTask,
      toast,
    });

    expect(partial).toEqual({ ok: false, updatedIds: ["t-2"], failedIds: ["t-1"] });
    expect(toast).toHaveBeenCalledWith(
      "Přidáno 1 z 2 mezi Top úkoly (zbytek se nepodařilo uložit)",
      "warning",
    );

    const toastAllFail = vi.fn();
    const updateFail = vi.fn().mockResolvedValue({ ok: false, error: new Error("RLS") });
    const failed = await applyDailyPlanTopTasks({
      targetsToStar: [tasks[0]],
      tasks,
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      updateTask: updateFail,
      toast: toastAllFail,
    });

    expect(failed).toEqual({ ok: false, updatedIds: [], failedIds: ["t-1"] });
    expect(toastAllFail).not.toHaveBeenCalled();
  });

  it("vyřadí úkoly bez workspaceId (null/undefined), když je aktivní workspace (R04)", async () => {
    const tasks = [
      { id: "t-null-ws", title: "Úkol bez workspace", status: "todo", starred: false, workspaceId: null },
      { id: "t-undef-ws", title: "Úkol bez definovaného ws", status: "todo", starred: false },
      { id: "t-valid", title: "Úkol správného workspace", status: "todo", starred: false, workspaceId: "ws-1" },
    ];

    const plan = "Dnes udělej Úkol bez workspace, Úkol bez definovaného ws a Úkol správného workspace.";
    const resolved = resolveDailyPlanTasks(plan, tasks, "ws-1");
    expect(resolved.mentionedTasks.map((t) => t.id)).toEqual(["t-valid"]);
    expect(resolved.targetsToStar.map((t) => t.id)).toEqual(["t-valid"]);

    const updateTask = vi.fn().mockResolvedValue({ ok: true });
    const res = await applyDailyPlanTopTasks({
      targetsToStar: tasks,
      tasks,
      activeWorkspaceId: "ws-1",
      canEditContent: true,
      updateTask,
    });
    expect(updateTask).toHaveBeenCalledTimes(1);
    expect(updateTask).toHaveBeenCalledWith("t-valid", { starred: true }, { silent: true });
    expect(res).toEqual({ ok: true, updatedIds: ["t-valid"], failedIds: [] });
  });
});
