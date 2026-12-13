// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const {
  mockToast,
  taskUpdateHandlerRef,
  realtimeCallbackRef,
  initialTaskRowsRef,
} = vi.hoisted(() => ({
  mockToast: vi.fn(),
  taskUpdateHandlerRef: { current: null },
  realtimeCallbackRef: { current: null },
  initialTaskRowsRef: { current: [] },
}));

vi.mock("../components/Toast.jsx", () => ({
  useToast: () => mockToast,
}));

vi.mock("../services/workspaceService.js", () => ({
  ensurePersonalWorkspace: vi.fn().mockResolvedValue("ws-1"),
  fetchWorkspaces: vi.fn().mockResolvedValue([{ id: "ws-1", name: "Osobní", owner: "user-1" }]),
  fetchMembers: vi.fn().mockResolvedValue([
    { userId: "user-1", email: "michal@example.com", displayName: "Michal", role: "owner" },
  ]),
  seedIfEmpty: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../supabase.js", () => {
  const createSelectChain = (rowsProvider) => ({
    eq: () => ({
      order: async () => ({ data: rowsProvider(), error: null }),
      maybeSingle: async () => ({ data: { id: "user-1", onboarded_at: "2026-01-01T00:00:00Z" }, error: null }),
    }),
    in: async () => ({ data: [], error: null }),
  });

  return {
    supabase: {
      auth: {
        getSession: vi.fn().mockResolvedValue({
          data: {
            session: {
              user: { id: "user-1", email: "michal@example.com", user_metadata: { display_name: "Michal" } },
            },
          },
          error: null,
        }),
        onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
        signOut: vi.fn(),
      },
      rpc: vi.fn().mockResolvedValue({ data: false, error: null }),
      channel: vi.fn(() => {
        const ch = {
          on: vi.fn((_event, _filter, callback) => {
            realtimeCallbackRef.current = callback;
            return ch;
          }),
          subscribe: vi.fn(() => ch),
        };
        return ch;
      }),
      removeChannel: vi.fn(),
      from: vi.fn((table) => {
        if (table === "user_profiles") {
          return {
            upsert: vi.fn().mockResolvedValue({ error: null }),
            select: () => createSelectChain(() => []),
          };
        }
        if (table === "tasks") {
          return {
            select: () => createSelectChain(() => initialTaskRowsRef.current),
            update: (payload) => ({
              eq: (_col, id) => ({
                select: async () => taskUpdateHandlerRef.current(id, payload),
              }),
            }),
          };
        }
        return {
          select: () => createSelectChain(() => []),
        };
      }),
    },
  };
});

import { AppProvider, useApp } from "./AppContext.jsx";

function createRawTaskRow(overrides = {}) {
  return {
    id: "task-1",
    title: "Výchozí úkol",
    description: "Původní popis",
    status: "todo",
    priority: "low",
    due_date: "2026-12-20",
    project_id: "proj-1",
    position: 1000,
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-10T10:00:00.000Z",
    completed_at: null,
    phases: [],
    subtasks: [],
    starred: false,
    recurrence: null,
    assignee_user_id: null,
    remind_at: null,
    waiting_for: null,
    collaborators: [],
    workspace_id: "ws-1",
    ...overrides,
  };
}

function flushMicrotasks() {
  return act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe("AppContext.updateTask (Z19 & R03)", () => {
  let container;
  let root;
  let latestCtx;

  function Harness({ onContext }) {
    const ctx = useApp();
    React.useEffect(() => {
      onContext(ctx);
    });
    return null;
  }

  beforeEach(async () => {
    window.matchMedia = vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    localStorage.clear();

    mockToast.mockReset();
    realtimeCallbackRef.current = null;
    initialTaskRowsRef.current = [createRawTaskRow()];
    taskUpdateHandlerRef.current = vi.fn(async (id) => ({ data: [{ id }], error: null }));

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root.render(
        <AppProvider>
          <Harness onContext={(ctx) => { latestCtx = ctx; }} />
        </AppProvider>,
      );
    });
    await flushMicrotasks();
    await flushMicrotasks();
    expect(latestCtx.loaded).toBe(true);
    expect(latestCtx.tasks).toHaveLength(1);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it("Z19: persistuje waitingFor (nastavení, změna, vymazání přes null) i collaborators (přidání, odebrání, []) přes DB službu", async () => {
    const calls = [];
    taskUpdateHandlerRef.current = vi.fn(async (id, payload) => {
      calls.push({ id, payload });
      return { data: [{ id }], error: null };
    });

    await act(async () => {
      await latestCtx.updateTask("task-1", { waitingFor: "Malone" });
    });
    expect(calls.at(-1)).toEqual({ id: "task-1", payload: { waiting_for: "Malone" } });
    expect(latestCtx.tasks[0].waitingFor).toBe("Malone");

    await act(async () => {
      await latestCtx.updateTask("task-1", { waitingFor: "Bára" });
    });
    expect(calls.at(-1)).toEqual({ id: "task-1", payload: { waiting_for: "Bára" } });
    expect(latestCtx.tasks[0].waitingFor).toBe("Bára");

    await act(async () => {
      await latestCtx.updateTask("task-1", { waitingFor: null });
    });
    expect(calls.at(-1)).toEqual({ id: "task-1", payload: { waiting_for: null } });
    expect(latestCtx.tasks[0].waitingFor).toBeNull();

    await act(async () => {
      await latestCtx.updateTask("task-1", { collaborators: ["Petr", "Eva"] });
    });
    expect(calls.at(-1)).toEqual({ id: "task-1", payload: { collaborators: ["Petr", "Eva"] } });
    expect(latestCtx.tasks[0].collaborators).toEqual(["Petr", "Eva"]);

    await act(async () => {
      await latestCtx.updateTask("task-1", { collaborators: ["Petr"] });
    });
    expect(calls.at(-1)).toEqual({ id: "task-1", payload: { collaborators: ["Petr"] } });
    expect(latestCtx.tasks[0].collaborators).toEqual(["Petr"]);

    await act(async () => {
      await latestCtx.updateTask("task-1", { collaborators: [] });
    });
    expect(calls.at(-1)).toEqual({ id: "task-1", payload: { collaborators: [] } });
    expect(latestCtx.tasks[0].collaborators).toEqual([]);
  });

  it("Z19: kombinovaná aktualizace z AI e-mailu projde přes allowlist, ignoruje undefined/nepovolená pole a zachová ostatní vlastnosti", async () => {
    const calls = [];
    taskUpdateHandlerRef.current = vi.fn(async (id, payload) => {
      calls.push({ id, payload });
      return { data: [{ id }], error: null };
    });

    await act(async () => {
      await latestCtx.updateTask("task-1", {
        phases: [{ id: "ph-1", date: "2026-12-13T10:00:00.000Z", text: "📧 Shrnutí" }],
        subtasks: [{ id: "sub-1", text: "Ověřit fakturu", done: false }],
        status: "waiting",
        waitingFor: "Klient",
        collaborators: ["Jana"],
        dueDate: "2026-12-24",
        priority: undefined,
        workspaceId: "ws-hacker",
        owner: "other-user",
      });
    });

    expect(calls).toHaveLength(1);
    const { payload } = calls[0];
    expect(payload).toEqual({
      phases: [{ id: "ph-1", date: "2026-12-13T10:00:00.000Z", text: "📧 Shrnutí" }],
      subtasks: [{ id: "sub-1", text: "Ověřit fakturu", done: false }],
      status: "waiting",
      waiting_for: "Klient",
      collaborators: ["Jana"],
      due_date: "2026-12-24",
      completed_at: null,
    });
    expect(payload).not.toHaveProperty("priority");
    expect(payload).not.toHaveProperty("workspace_id");
    expect(payload).not.toHaveProperty("workspaceId");
    expect(payload).not.toHaveProperty("owner");

    expect(latestCtx.tasks[0].title).toBe("Výchozí úkol");
    expect(latestCtx.tasks[0].description).toBe("Původní popis");
    expect(latestCtx.tasks[0].priority).toBe("low");
    expect(latestCtx.tasks[0].projectId).toBe("proj-1");
  });

  it("Z19: při selhání persistence vrátí chybu, zapíše do errorQueue a provede rollback", async () => {
    taskUpdateHandlerRef.current = vi.fn(async () => ({
      data: [],
      error: null,
    }));

    let result;
    await act(async () => {
      result = await latestCtx.updateTask("task-1", {
        waitingFor: "Malone",
        collaborators: ["Petr"],
      });
    });

    expect(result.ok).toBe(false);
    expect(result.error?.code).toBe("TASK_NOT_UPDATED");
    expect(latestCtx.tasks[0].waitingFor).toBeNull();
    expect(latestCtx.tasks[0].collaborators).toEqual([]);
    expect(latestCtx.errorQueue.length).toBeGreaterThan(0);
  });

  it("R03: když souběžná mutace B (starred) uspěje dříve a mutace A (priority) následně selže, B zůstane zachovaná", async () => {
    const deferred = {};
    taskUpdateHandlerRef.current = vi.fn((id, payload) => {
      const key = "priority" in payload ? "A" : "B";
      return new Promise((resolve) => {
        deferred[key] = resolve;
      });
    });

    let pA;
    let pB;
    await act(async () => {
      pA = latestCtx.updateTask("task-1", { priority: "high" });
      pB = latestCtx.updateTask("task-1", { starred: true });
    });

    expect(latestCtx.tasks[0].priority).toBe("high");
    expect(latestCtx.tasks[0].starred).toBe(true);

    // B uspěje první
    await act(async () => {
      deferred.B({ data: [{ id: "task-1" }], error: null });
      await pB;
    });

    // A selže (např. DB chyba)
    let resA;
    await act(async () => {
      deferred.A({ data: null, error: { code: "500", message: "DB timeout" } });
      resA = await pA;
    });

    expect(resA.ok).toBe(false);
    expect(latestCtx.tasks[0].starred).toBe(true);
    expect(latestCtx.tasks[0].priority).toBe("low");
  });

  it("R03: souběžné mutace stejného pole zachovají vítěznou úspěšnou změnu a nepřepíšou ji starším selháním", async () => {
    const resolvers = [];
    taskUpdateHandlerRef.current = vi.fn(
      () => new Promise((resolve) => { resolvers.push(resolve); }),
    );

    // Scénář 1: A -> high, B -> medium; B uspěje, A selže => zůstane medium
    let pA;
    let pB;
    await act(async () => {
      pA = latestCtx.updateTask("task-1", { priority: "high" });
      pB = latestCtx.updateTask("task-1", { priority: "medium" });
    });

    await act(async () => {
      resolvers[1]({ data: [{ id: "task-1" }], error: null });
      await pB;
    });
    await act(async () => {
      resolvers[0]({ data: null, error: { message: "A failed" } });
      await pA;
    });
    expect(latestCtx.tasks[0].priority).toBe("medium");

    // Scénář 2: A2 -> high, B2 -> low; A2 uspěje, B2 selže => vrátí se k A2 (high)
    let pA2;
    let pB2;
    await act(async () => {
      pA2 = latestCtx.updateTask("task-1", { priority: "high" });
      pB2 = latestCtx.updateTask("task-1", { priority: "low" });
    });

    await act(async () => {
      resolvers[2]({ data: [{ id: "task-1" }], error: null });
      await pA2;
    });
    await act(async () => {
      resolvers[3]({ data: null, error: { message: "B2 failed" } });
      await pB2;
    });
    expect(latestCtx.tasks[0].priority).toBe("high");
  });

  it("R03: při příchodu Realtime aktualizace během neúspěšné mutace zůstane Realtime stav zachován", async () => {
    let resolveA;
    taskUpdateHandlerRef.current = vi.fn(
      () => new Promise((resolve) => { resolveA = resolve; }),
    );

    let pA;
    await act(async () => {
      pA = latestCtx.updateTask("task-1", { priority: "high" });
    });
    expect(latestCtx.tasks[0].priority).toBe("high");

    // Během letu mutace A dorazí Realtime UPDATE ze serveru se změnou title i priority
    expect(typeof realtimeCallbackRef.current).toBe("function");
    await act(async () => {
      realtimeCallbackRef.current({
        eventType: "UPDATE",
        new: createRawTaskRow({
          title: "Upraveno ze serveru",
          priority: "medium",
          starred: true,
        }),
      });
    });

    // Pak mutace A selže -> UI nesmí přepsat novější serverový stav starým prevTask snapshotem
    await act(async () => {
      resolveA({ data: null, error: { message: "Conflict / error" } });
      await pA;
    });

    expect(latestCtx.tasks[0].title).toBe("Upraveno ze serveru");
    expect(latestCtx.tasks[0].priority).toBe("medium");
    expect(latestCtx.tasks[0].starred).toBe(true);
  });
});
