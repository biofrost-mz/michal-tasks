// @vitest-environment jsdom
import React, { act, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => {
  const channels = [];
  return {
    channels,
    channel: vi.fn((name) => {
      const ch = {
        name,
        filter: null,
        callback: null,
        subscribed: false,
        on: vi.fn((_type, opts, cb) => {
          ch.filter = opts?.filter ?? null;
          ch.callback = cb;
          return ch;
        }),
        subscribe: vi.fn(() => {
          ch.subscribed = true;
          return ch;
        }),
      };
      channels.push(ch);
      return ch;
    }),
    removeChannel: vi.fn(),
    fetchTaskTags: vi.fn(),
  };
});

vi.mock("../../supabase.js", () => ({
  supabase: {
    channel: mocks.channel,
    removeChannel: mocks.removeChannel,
  },
}));

vi.mock("../../services/taskService.js", async () => {
  const actual = await vi.importActual("../../services/taskService.js");
  return {
    ...actual,
    fetchTaskTags: mocks.fetchTaskTags,
  };
});

import { useRealtimeSync } from "./useRealtimeSync.js";
import { beginTaskMutation, createTaskMutationTracker } from "../../utils/taskMutationTracker.js";

function makeRawRow(overrides = {}) {
  return {
    id: "t-1",
    title: "Výchozí úkol",
    description: "",
    status: "todo",
    priority: "low",
    due_date: null,
    project_id: null,
    position: 1000,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-10T10:00:00.000Z",
    completed_at: null,
    phases: [],
    subtasks: [],
    starred: false,
    recurrence: null,
    assignee_user_id: null,
    created_by: "u-1",
    remind_at: null,
    waiting_for: null,
    waiting_context: null,
    estimate_minutes: null,
    collaborators: [],
    workspace_id: "ws-1",
    ...overrides,
  };
}

function makeTask(overrides = {}) {
  return {
    id: "t-1",
    title: "Výchozí úkol",
    description: "",
    status: "todo",
    priority: "low",
    dueDate: null,
    projectId: null,
    tagIds: [],
    phases: [],
    subtasks: [],
    position: 1000,
    createdAt: 1000,
    updatedAt: 1000,
    completedAt: null,
    starred: false,
    recurrence: null,
    assigneeUserId: null,
    createdBy: "u-1",
    remindAt: null,
    waitingFor: null,
    waitingContext: null,
    estimateMinutes: null,
    collaborators: [],
    workspaceId: "ws-1",
    ...overrides,
  };
}

describe("useRealtimeSync", () => {
  let container;
  let root;
  let latest;
  let trackerRef;
  let epochRef;

  function Harness({
    activeWorkspaceId = "ws-1",
    loaded = true,
    initialTasks = [],
    initialDeleted = [],
  }) {
    const [tasks, setTasks] = useState(initialTasks);
    const [deletedTasks, setDeletedTasks] = useState(initialDeleted);
    const tasksRef = useRef(initialTasks);

    useRealtimeSync({
      activeWorkspaceId,
      loaded,
      tasksRef,
      setTasks,
      setDeletedTasks,
      taskMutationTrackerRef: trackerRef,
      mutationContextEpochRef: epochRef,
    });

    useEffect(() => {
      tasksRef.current = tasks;
      latest = { tasks, deletedTasks, tasksRef };
    });

    return null;
  }

  beforeEach(() => {
    mocks.channels.length = 0;
    mocks.channel.mockClear();
    mocks.removeChannel.mockClear();
    mocks.fetchTaskTags.mockReset().mockResolvedValue([]);
    trackerRef = { current: createTaskMutationTracker() };
    epochRef = { current: 1 };

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it("přihlásí se k Realtime kanálu jen po načtení workspace a čistě ho odhlásí při změně i unmountu", async () => {
    await act(async () => {
      root.render(<Harness activeWorkspaceId={null} loaded={true} />);
    });
    expect(mocks.channel).not.toHaveBeenCalled();

    await act(async () => {
      root.render(<Harness activeWorkspaceId="ws-1" loaded={false} />);
    });
    expect(mocks.channel).not.toHaveBeenCalled();

    await act(async () => {
      root.render(<Harness activeWorkspaceId="ws-1" loaded={true} />);
    });
    expect(mocks.channel).toHaveBeenCalledWith("tasks-rt-ws-1");
    expect(mocks.channels[0].filter).toBe("workspace_id=eq.ws-1");
    expect(mocks.channels[0].subscribed).toBe(true);

    // Přepnutí workspace odhlásí starý kanál a přihlásí nový
    await act(async () => {
      root.render(<Harness activeWorkspaceId="ws-2" loaded={true} />);
    });
    expect(mocks.removeChannel).toHaveBeenCalledWith(mocks.channels[0]);
    expect(mocks.channel).toHaveBeenCalledWith("tasks-rt-ws-2");
    expect(mocks.channels[1].filter).toBe("workspace_id=eq.ws-2");

    // Unmount odhlásí aktivní kanál
    await act(async () => {
      root.unmount();
    });
    expect(mocks.removeChannel).toHaveBeenCalledWith(mocks.channels[1]);
    root = createRoot(container);
  });

  it("zpracuje INSERT, UPDATE (vč. přesunu do koše i obnovy) a DELETE eventy včetně hydratace tagů", async () => {
    mocks.fetchTaskTags.mockResolvedValueOnce([{ tag_id: "tag-rt" }]);
    await act(async () => {
      root.render(<Harness />);
    });
    const emit = mocks.channels[0].callback;

    // INSERT aktivního úkolu + hydratace tagů
    await act(async () => {
      emit({ eventType: "INSERT", new: makeRawRow({ id: "t-ins", title: "Nový z RT" }) });
      await Promise.resolve();
    });
    expect(latest.tasks).toHaveLength(1);
    expect(latest.tasks[0]).toMatchObject({ id: "t-ins", title: "Nový z RT", tagIds: ["tag-rt"] });

    // Duplicitní INSERT nic nezdvojí
    await act(async () => {
      emit({ eventType: "INSERT", new: makeRawRow({ id: "t-ins", title: "Duplikát" }) });
    });
    expect(latest.tasks).toHaveLength(1);

    // INSERT již smazaného úkolu jde do deletedTasks
    mocks.fetchTaskTags.mockResolvedValueOnce([]);
    await act(async () => {
      emit({ eventType: "INSERT", new: makeRawRow({ id: "t-del-ins", status: "deleted" }) });
      await Promise.resolve();
    });
    expect(latest.deletedTasks.some((t) => t.id === "t-del-ins")).toBe(true);

    // UPDATE na status="deleted" přesune z tasks do deletedTasks
    await act(async () => {
      emit({ eventType: "UPDATE", new: makeRawRow({ id: "t-ins", status: "deleted", title: "Smazán" }) });
    });
    expect(latest.tasks).toHaveLength(0);
    expect(latest.deletedTasks.find((t) => t.id === "t-ins")?.status).toBe("deleted");

    // UPDATE zpět na todo obnoví úkol do tasks
    await act(async () => {
      emit({ eventType: "UPDATE", new: makeRawRow({ id: "t-ins", status: "todo", title: "Obnoven" }) });
    });
    expect(latest.tasks.find((t) => t.id === "t-ins")?.title).toBe("Obnoven");
    expect(latest.deletedTasks.some((t) => t.id === "t-ins")).toBe(false);

    // DELETE odstraní úkol z tasks i deletedTasks
    await act(async () => {
      emit({ eventType: "DELETE", old: { id: "t-ins", workspace_id: "ws-1" } });
      emit({ eventType: "DELETE", old: { id: "t-del-ins", workspace_id: "ws-1" } });
    });
    expect(latest.tasks).toHaveLength(0);
    expect(latest.deletedTasks).toHaveLength(0);
  });

  it("ignoruje eventy z jiného workspace, po změně epochy a pozdní hydrataci tagů po odhlášení", async () => {
    let resolveTags;
    mocks.fetchTaskTags.mockImplementationOnce(
      () => new Promise((resolve) => { resolveTags = resolve; }),
    );

    await act(async () => {
      root.render(<Harness activeWorkspaceId="ws-1" initialTasks={[makeTask({ id: "t-keep" })]} />);
    });
    const emit = mocks.channels[0].callback;

    // Cross-workspace leak ochrana
    await act(async () => {
      emit({ eventType: "INSERT", new: makeRawRow({ id: "t-evil", workspace_id: "ws-other" }) });
      emit({ eventType: "UPDATE", new: makeRawRow({ id: "t-keep", title: "Hack", workspace_id: "ws-other" }) });
      emit({ eventType: "DELETE", old: { id: "t-keep", workspace_id: "ws-other" } });
    });
    expect(latest.tasks).toHaveLength(1);
    expect(latest.tasks[0].id).toBe("t-keep");
    expect(latest.tasks[0].title).toBe("Výchozí úkol");

    // Spustíme pomalou hydrataci tagů, pak změníme epochu
    await act(async () => {
      emit({ eventType: "INSERT", new: makeRawRow({ id: "t-slow", title: "Pomalý", workspace_id: "ws-1" }) });
    });
    expect(latest.tasks.some((t) => t.id === "t-slow")).toBe(true);

    epochRef.current += 1;
    await act(async () => {
      resolveTags([{ tag_id: "stale-tag" }]);
      await Promise.resolve();
    });
    expect(latest.tasks.find((t) => t.id === "t-slow")?.tagIds).toEqual([]);

    // Eventy po změně epochy jsou ignorovány
    await act(async () => {
      emit({ eventType: "INSERT", new: makeRawRow({ id: "t-stale-evt", workspace_id: "ws-1" }) });
    });
    expect(latest.tasks.some((t) => t.id === "t-stale-evt")).toBe(false);
  });

  it("chrání probíhající lokální optimistickou mutaci přes taskMutationTrackerRef", async () => {
    const baseTask = makeTask({ id: "t-opt", title: "Původní", priority: "low" });
    const started = beginTaskMutation(trackerRef.current, "t-opt", baseTask, { priority: "high" });

    await act(async () => {
      root.render(<Harness initialTasks={[started.task]} />);
    });
    const emit = mocks.channels[0].callback;

    await act(async () => {
      emit({
        eventType: "UPDATE",
        new: makeRawRow({ id: "t-opt", title: "Od kolegy", priority: "low" }),
      });
    });

    expect(latest.tasks[0].title).toBe("Od kolegy");
    expect(latest.tasks[0].priority).toBe("high");
  });
});
