// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const {
  mockToast,
  taskUpdateHandlerRef,
  taskInsertSpy,
  taskTagsSyncSpy,
  realtimeCallbackRef,
  authCallbackRef,
  initialTaskRowsRef,
  wsRowsByWorkspaceRef,
} = vi.hoisted(() => ({
  mockToast: vi.fn(),
  taskUpdateHandlerRef: { current: null },
  taskInsertSpy: vi.fn(),
  taskTagsSyncSpy: vi.fn(),
  realtimeCallbackRef: { current: null },
  authCallbackRef: { current: null },
  initialTaskRowsRef: { current: [] },
  wsRowsByWorkspaceRef: { current: {} },
}));

vi.mock("../components/Toast.jsx", () => ({
  useToast: () => mockToast,
}));

vi.mock("../services/workspaceService.js", () => ({
  ensurePersonalWorkspace: vi.fn().mockResolvedValue("ws-1"),
  fetchWorkspaces: vi.fn().mockResolvedValue([
    { id: "ws-1", name: "Osobní", owner: "user-1" },
    { id: "ws-2", name: "Druhý prostor", owner: "user-1" },
  ]),
  fetchMembers: vi.fn().mockResolvedValue([
    { userId: "user-1", email: "michal@example.com", displayName: "Michal", role: "owner" },
  ]),
  seedIfEmpty: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../supabase.js", () => {
  const createSelectChain = (rowsProvider) => ({
    eq: (_col, val) => ({
      order() { return this; },
      range: async (from, to) => ({ data: rowsProvider(val).slice(from, to + 1), error: null }),
      maybeSingle: async () => ({ data: { id: "user-1", onboarded_at: "2026-01-01T00:00:00Z" }, error: null }),
    }),
    in: () => ({ order() { return this; }, range: async () => ({ data: [], error: null }) }),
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
        onAuthStateChange: vi.fn((cb) => {
          authCallbackRef.current = cb;
          return { data: { subscription: { unsubscribe: vi.fn() } } };
        }),
        signOut: vi.fn(),
      },
      rpc: vi.fn(async function (name, args) {
        if (name !== "patch_task_checked") return { data: false, error: null };
        const { data, error } = await this.from("tasks").update(args.p_patch)
          .eq("id", args.p_task).eq("workspace_id", args.p_space).select("id");
        return { data: !!data?.length, error: error || (!data?.length ? { code: "P0002" } : null) };
      }),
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
            select: () => createSelectChain((wsId) => (
              wsRowsByWorkspaceRef.current[wsId] ?? initialTaskRowsRef.current
            )),
            insert: vi.fn(async (payload) => {
              taskInsertSpy(payload);
              return { data: [payload], error: null };
            }),
            update: (payload) => ({
              eq: (_col, id) => {
                const filters={};
                const chain={
                  eq: (column,value)=>{filters[column]=value;return chain;},
                  neq: ()=>chain,
                  select: async ()=>{
                    if (filters.workspace_id) {
                      const rows=[...Object.values(wsRowsByWorkspaceRef.current).flat(),...initialTaskRowsRef.current];
                      const known=rows.filter(row=>row.id===id);
                      if(known.length&&!known.some(row=>row.workspace_id===filters.workspace_id))return {data:[],error:null};
                    }
                    return taskUpdateHandlerRef.current(id,payload);
                  },
                };
                return chain;
              },
            }),
          };
        }
        if (table === "task_tags") {
          return {
            select: () => createSelectChain(() => []),
            insert: vi.fn(async (rows) => {
              taskTagsSyncSpy("insert", rows);
              return { error: null };
            }),
            delete: () => ({
              eq: (_col, taskId) => ({
                in: async (_c2, tagIds) => {
                  taskTagsSyncSpy("delete", { taskId, tagIds });
                  return { error: null };
                },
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
    owner: "user-1",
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

describe("AppContext.updateTask (Z19, R03 & Sprint 02A.2 hardening)", () => {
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
    taskInsertSpy.mockReset();
    taskTagsSyncSpy.mockReset();
    realtimeCallbackRef.current = null;
    authCallbackRef.current = null;
    wsRowsByWorkspaceRef.current = {};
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
    vi.useRealTimers();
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

  it("Z19 & allowlist: kombinovaná AI aktualizace projde allowlistem lokálně i v DB, zachová původní identitu/workspaceId a podporuje tagIds", async () => {
    const calls = [];
    taskUpdateHandlerRef.current = vi.fn(async (id, payload) => {
      calls.push({ id, payload });
      return { data: [{ id }], error: null };
    });

    const originalCreatedAt = latestCtx.tasks[0].createdAt;

    await act(async () => {
      await latestCtx.updateTask("task-1", {
        phases: [{ id: "ph-1", date: "2026-12-13T10:00:00.000Z", text: "📧 Shrnutí" }],
        subtasks: [{ id: "sub-1", text: "Ověřit fakturu", done: false }],
        status: "waiting",
        waitingFor: "Klient",
        collaborators: ["Jana"],
        dueDate: "2026-12-24",
        tagIds: ["tag-ai"],
        priority: undefined,
        id: "evil-id",
        workspaceId: "ws-hacker",
        owner: "other-user",
        createdAt: 1,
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
    expect(payload).not.toHaveProperty("id");
    expect(payload).not.toHaveProperty("workspace_id");
    expect(payload).not.toHaveProperty("workspaceId");
    expect(payload).not.toHaveProperty("owner");
    expect(payload).not.toHaveProperty("created_at");
    expect(payload).not.toHaveProperty("createdAt");

    // Lokální React stav zachoval původní identitu a workspaceId i legitimní frontend tagIds
    expect(latestCtx.tasks[0].id).toBe("task-1");
    expect(latestCtx.tasks[0].workspaceId).toBe("ws-1");
    expect(latestCtx.tasks[0].createdAt).toBe(originalCreatedAt);
    expect(latestCtx.tasks[0]).not.toHaveProperty("owner");
    expect(latestCtx.tasks[0].tagIds).toEqual(["tag-ai"]);
    expect(latestCtx.tasks[0].title).toBe("Výchozí úkol");
    expect(latestCtx.tasks[0].description).toBe("Původní popis");
    expect(latestCtx.tasks[0].priority).toBe("low");
    expect(latestCtx.tasks[0].projectId).toBe("proj-1");
    expect(taskTagsSyncSpy).toHaveBeenCalledWith("insert", [{ owner: "user-1", task_id: "task-1", tag_id: "tag-ai" }]);

    // Patch pouze s nepovolenými poli nesmí změnit stav ani volat DB
    let noopRes;
    await act(async () => {
      noopRes = await latestCtx.updateTask("task-1", { id: "evil", workspaceId: "ws-hacker", owner: "x" });
    });
    expect(noopRes).toEqual({ ok: false, reason: "noop" });
    expect(calls).toHaveLength(1);
    expect(latestCtx.tasks[0].id).toBe("task-1");
    expect(latestCtx.tasks[0].workspaceId).toBe("ws-1");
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

  it("R03 / Úkol 1: serializace udrží pořadí DB zápisů A (high) → B (medium) i při pomalejším síťovém doručení A", async () => {
    const dbRows = {
      "task-1": { priority: "low", starred: false },
    };
    const dbOrder = [];

    taskUpdateHandlerRef.current = vi.fn(async (id, payload) => {
      const delayMs = payload.priority === "high" ? 35 : 5;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      dbRows[id] = { ...dbRows[id], ...payload };
      if (payload.priority !== undefined) dbOrder.push(payload.priority);
      return { data: [{ id }], error: null };
    });

    let pA;
    let pB;
    await act(async () => {
      pA = latestCtx.updateTask("task-1", { priority: "high" });
      pB = latestCtx.updateTask("task-1", { priority: "medium" });
    });

    // UI je okamžitě optimistické na poslední uživatelově volbě
    expect(latestCtx.tasks[0].priority).toBe("medium");

    let resA;
    let resB;
    await act(async () => {
      [resA, resB] = await Promise.all([pA, pB]);
    });

    expect(resA.ok).toBe(true);
    expect(resB.ok).toBe(true);
    expect(dbOrder).toEqual(["high", "medium"]);
    expect(dbRows["task-1"].priority).toBe("medium");
    expect(latestCtx.tasks[0].priority).toBe("medium");
  });

  it("R03 / Úkol 3: selhání mutace A (priority) nezablokuje navazující mutaci B (starred) a obě konvergují s DB", async () => {
    const dbRows = {
      "task-1": { priority: "low", starred: false },
    };

    taskUpdateHandlerRef.current = vi.fn(async (id, payload) => {
      if (payload.priority === "high") {
        return { data: null, error: { code: "500", message: "DB error on A" } };
      }
      dbRows[id] = { ...dbRows[id], ...payload };
      return { data: [{ id }], error: null };
    });

    let resA;
    let resB;
    await act(async () => {
      const pA = latestCtx.updateTask("task-1", { priority: "high" });
      const pB = latestCtx.updateTask("task-1", { starred: true });
      [resA, resB] = await Promise.all([pA, pB]);
    });

    expect(resA.ok).toBe(false);
    expect(resB.ok).toBe(true);
    expect(dbRows["task-1"]).toEqual({ priority: "low", starred: true });
    expect(latestCtx.tasks[0].priority).toBe("low");
    expect(latestCtx.tasks[0].starred).toBe(true);
  });

  it("R03 / Úkol 3: funkční updater bezpečně sériově přidá více phases a při chybě jedné nepropíše selhaný záznam do dalších", async () => {
    const dbRows = {
      "task-1": { phases: [] },
    };

    taskUpdateHandlerRef.current = vi.fn(async (id, payload) => {
      if (Array.isArray(payload.phases) && payload.phases.some((p) => p.id === "p-fail")) {
        return { data: null, error: { message: "Write failed" } };
      }
      dbRows[id] = { ...dbRows[id], ...payload };
      return { data: [{ id }], error: null };
    });

    // Scénář 1: 3 úspěšné po sobě jdoucí přidání do phases
    await act(async () => {
      await Promise.all([
        latestCtx.updateTask("task-1", (t) => ({ phases: [...t.phases, { id: "p1", text: "První", date: 1 }] })),
        latestCtx.updateTask("task-1", (t) => ({ phases: [...t.phases, { id: "p2", text: "Druhá", date: 2 }] })),
        latestCtx.updateTask("task-1", (t) => ({ phases: [...t.phases, { id: "p3", text: "Třetí", date: 3 }] })),
      ]);
    });

    expect(dbRows["task-1"].phases.map((p) => p.id)).toEqual(["p1", "p2", "p3"]);
    expect(latestCtx.tasks[0].phases.map((p) => p.id)).toEqual(["p1", "p2", "p3"]);

    // Scénář 2: p-fail selže a p4 musí vyjít jen z potvrzeného stavu [p1, p2, p3] bez p-fail
    await act(async () => {
      await Promise.all([
        latestCtx.updateTask("task-1", (t) => ({ phases: [...t.phases, { id: "p-fail", text: "Selže", date: 4 }] })),
        latestCtx.updateTask("task-1", (t) => ({ phases: [...t.phases, { id: "p4", text: "Čtvrtá", date: 5 }] })),
      ]);
    });

    expect(dbRows["task-1"].phases.map((p) => p.id)).toEqual(["p1", "p2", "p3", "p4"]);
    expect(latestCtx.tasks[0].phases.map((p) => p.id)).toEqual(["p1", "p2", "p3", "p4"]);
  });

  it("R03 / Úkol 3: různé úkoly se ukládají paralelně bez vzájemného blokování", async () => {
    await act(async () => {
      realtimeCallbackRef.current({
        eventType: "INSERT",
        new: createRawTaskRow({ id: "task-2", title: "Druhý úkol" }),
      });
    });
    expect(latestCtx.tasks).toHaveLength(2);

    let resolveTask1;
    const finishedOrder = [];
    taskUpdateHandlerRef.current = vi.fn((id) => {
      if (id === "task-1") {
        return new Promise((resolve) => {
          resolveTask1 = () => {
            finishedOrder.push("task-1");
            resolve({ data: [{ id: "task-1" }], error: null });
          };
        });
      }
      finishedOrder.push("task-2");
      return Promise.resolve({ data: [{ id: "task-2" }], error: null });
    });

    let p1;
    let p2;
    await act(async () => {
      p1 = latestCtx.updateTask("task-1", { priority: "high" });
      p2 = latestCtx.updateTask("task-2", { starred: true });
      await p2;
    });

    expect(finishedOrder).toEqual(["task-2"]);
    expect(latestCtx.tasks.find((t) => t.id === "task-2")?.starred).toBe(true);

    await act(async () => {
      resolveTask1();
      await p1;
    });
    expect(finishedOrder).toEqual(["task-2", "task-1"]);
  });

  it("R03 / Úkol 3: Realtime UPDATE během čekající/neúspěšné mutace zůstane zachován i po dokončení fronty", async () => {
    const dbRows = {
      "task-1": { title: "Výchozí úkol", priority: "low", starred: false },
    };
    let resolveA;
    taskUpdateHandlerRef.current = vi.fn((id, payload) => {
      if (payload.priority === "high") {
        return new Promise((resolve) => {
          resolveA = () => resolve({ data: null, error: { message: "Conflict on A" } });
        });
      }
      dbRows[id] = { ...dbRows[id], ...payload };
      return Promise.resolve({ data: [{ id }], error: null });
    });

    let pA;
    let pB;
    await act(async () => {
      pA = latestCtx.updateTask("task-1", { priority: "high" });
      pB = latestCtx.updateTask("task-1", { starred: true });
    });

    await act(async () => {
      const serverRow = { title: "Upraveno ze serveru", priority: "medium", starred: false };
      dbRows["task-1"] = { ...dbRows["task-1"], ...serverRow };
      realtimeCallbackRef.current({
        eventType: "UPDATE",
        new: createRawTaskRow(serverRow),
      });
    });

    await act(async () => {
      resolveA();
      await Promise.all([pA, pB]);
    });

    expect(dbRows["task-1"]).toEqual({
      title: "Upraveno ze serveru",
      priority: "medium",
      starred: true,
    });
    expect(latestCtx.tasks[0].title).toBe("Upraveno ze serveru");
    expect(latestCtx.tasks[0].priority).toBe("medium");
    expect(latestCtx.tasks[0].starred).toBe(true);
  });

  it("R03 / Úkol 1: přepnutí workspace zruší čekající neodeslané mutace z původního kontextu", async () => {
    wsRowsByWorkspaceRef.current = {
      "ws-1": [createRawTaskRow({ id: "task-1", workspace_id: "ws-1" })],
      "ws-2": [createRawTaskRow({ id: "task-ws2", title: "Úkol ve WS2", workspace_id: "ws-2" })],
    };

    const dbCalls = [];
    let resolveA;
    taskUpdateHandlerRef.current = vi.fn((id, payload) => {
      dbCalls.push({ id, payload });
      return new Promise((resolve) => {
        resolveA = () => resolve({ data: [{ id }], error: null });
      });
    });

    let pA;
    let pB;
    await act(async () => {
      pA = latestCtx.updateTask("task-1", { priority: "high" });
      pB = latestCtx.updateTask("task-1", { starred: true });
    });
    expect(dbCalls).toHaveLength(1);

    await act(async () => {
      await latestCtx.switchWorkspace("ws-2");
    });

    let resA;
    let resB;
    await act(async () => {
      resolveA();
      [resA, resB] = await Promise.all([pA, pB]);
    });

    // Mutace B čekající ve frontě už nesměla po přepnutí workspace zavolat DB
    expect(dbCalls).toHaveLength(1);
    expect(resA).toEqual({ ok: false, reason: "context_changed" });
    expect(resB).toEqual({ ok: false, reason: "context_changed" });
    expect(latestCtx.activeWorkspaceId).toBe("ws-2");
    expect(latestCtx.tasks.map((t) => t.id)).toEqual(["task-ws2"]);
  });

  it("R03 / Úkol 1: odhlášení uživatele (SIGNED_OUT) zruší čekající neodeslané mutace", async () => {
    const dbCalls = [];
    let resolveA;
    taskUpdateHandlerRef.current = vi.fn((id, payload) => {
      dbCalls.push({ id, payload });
      return new Promise((resolve) => {
        resolveA = () => resolve({ data: [{ id }], error: null });
      });
    });

    let pA;
    let pB;
    await act(async () => {
      pA = latestCtx.updateTask("task-1", { priority: "high" });
      pB = latestCtx.updateTask("task-1", { starred: true });
    });
    expect(dbCalls).toHaveLength(1);

    await act(async () => {
      authCallbackRef.current("SIGNED_OUT", null);
    });
    await flushMicrotasks();

    let resA;
    let resB;
    await act(async () => {
      resolveA();
      [resA, resB] = await Promise.all([pA, pB]);
    });

    expect(dbCalls).toHaveLength(1);
    expect(resA).toEqual({ ok: false, reason: "context_changed" });
    expect(resB).toEqual({ ok: false, reason: "context_changed" });
  });

  it("R03a: běžný refetchAll ve stejném workspace nezruší probíhající ani čekající mutace", async () => {
    const dbRows = {
      "task-1": createRawTaskRow({ title: "Výchozí úkol", priority: "low", starred: false }),
    };

    let resolveA;
    taskUpdateHandlerRef.current = vi.fn((id, payload) => {
      if (payload.priority === "high") {
        return new Promise((resolve) => {
          resolveA = () => {
            dbRows[id] = { ...dbRows[id], ...payload };
            resolve({ data: [{ id }], error: null });
          };
        });
      }
      dbRows[id] = { ...dbRows[id], ...payload };
      return Promise.resolve({ data: [{ id }], error: null });
    });

    let pA;
    let pB;
    await act(async () => {
      pA = latestCtx.updateTask("task-1", { priority: "high" });
      pB = latestCtx.updateTask("task-1", { starred: true });
    });

    // Server má mezitím jinou vzdálenou změnu (title) a spustí se refetchAll stejného workspace
    dbRows["task-1"] = { ...dbRows["task-1"], title: "Refetched title" };
    initialTaskRowsRef.current = [{ ...dbRows["task-1"] }];

    await act(async () => {
      latestCtx.refetchAll();
    });
    await flushMicrotasks();
    await flushMicrotasks();

    let resA;
    let resB;
    await act(async () => {
      resolveA();
      [resA, resB] = await Promise.all([pA, pB]);
    });

    expect(resA).toEqual({ ok: true });
    expect(resB).toEqual({ ok: true });
    expect(dbRows["task-1"].title).toBe("Refetched title");
    expect(dbRows["task-1"].priority).toBe("high");
    expect(dbRows["task-1"].starred).toBe(true);
    expect(latestCtx.tasks[0].title).toBe("Refetched title");
    expect(latestCtx.tasks[0].priority).toBe("high");
    expect(latestCtx.tasks[0].starred).toBe(true);
  });

  it("R03b: vedlejší operace (rekurence a syncTaskTags) po úspěšné mutaci A nepoužijí nepotvrzená pole selhané mutace B", async () => {
    vi.setSystemTime(new Date(2026, 11, 20, 12));
    // Připravíme úkol s týdenním opakováním, termínem a původním tagem
    await act(async () => {
      realtimeCallbackRef.current({
        eventType: "UPDATE",
        new: createRawTaskRow({
          title: "Původní název",
          priority: "low",
          recurrence: "weekly",
          due_date: "2026-12-20",
        }),
      });
    });

    let resolveA;
    taskUpdateHandlerRef.current = vi.fn((id, payload) => {
      if (payload.status === "done") {
        return new Promise((resolve) => {
          resolveA = () => resolve({ data: [{ id }], error: null });
        });
      }
      // Mutace B (změna title/priority/recurrence) selže
      return Promise.resolve({ data: null, error: { message: "DB error on B" } });
    });

    let pA;
    let pB;
    await act(async () => {
      pA = latestCtx.updateTask("task-1", { status: "done", tagIds: ["tag-a"] });
      pB = latestCtx.updateTask("task-1", {
        title: "Špatný název z B",
        priority: "high",
        recurrence: "daily",
        tagIds: ["tag-b"],
      });
    });

    let resA;
    let resB;
    await act(async () => {
      resolveA();
      [resA, resB] = await Promise.all([pA, pB]);
    });

    expect(resA.ok).toBe(true);
    expect(resB.ok).toBe(false);

    // Rekurentní úkol založený mutací A musí použít pouze potvrzené hodnoty A, ne nepotvrzenou mutaci B
    expect(taskInsertSpy).toHaveBeenCalledTimes(1);
    const recurringPayload = taskInsertSpy.mock.calls[0][0];
    expect(recurringPayload.title).toBe("Původní název");
    expect(recurringPayload.priority).toBe("low");
    expect(recurringPayload.recurrence).toBe("weekly");
    expect(recurringPayload.due_date).toBe("2026-12-27");

    // syncTaskTags (task-1) i insertTaskTags (rekurentní kopie) nesmí použít tag-b z nepotvrzené mutace B
    const insertedTagRows = taskTagsSyncSpy.mock.calls
      .filter(([op]) => op === "insert")
      .flatMap(([, rows]) => rows);
    expect(insertedTagRows.filter((r) => r.task_id === "task-1").map((r) => r.tag_id)).toEqual(["tag-a"]);
    expect(insertedTagRows.filter((r) => r.task_id === recurringPayload.id).map((r) => r.tag_id)).toEqual(["tag-a"]);
    expect(insertedTagRows.map((r) => r.tag_id)).not.toContain("tag-b");

    // Výsledný UI stav po rollbacku B odpovídá potvrzenému stavu A
    expect(latestCtx.tasks[0].status).toBe("done");
    expect(latestCtx.tasks[0].title).toBe("Původní název");
    expect(latestCtx.tasks[0].priority).toBe("low");
    expect(latestCtx.tasks[0].recurrence).toBe("weekly");
  });
});
