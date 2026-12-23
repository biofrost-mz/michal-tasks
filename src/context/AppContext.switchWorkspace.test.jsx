// @vitest-environment jsdom
// Regresní testy přepínání pracovního prostoru (P0 izolace).
// Závada: při selhání načtení nového prostoru se změnil activeWorkspaceId,
// ale zůstala zobrazená data předchozího prostoru.
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { mockToast, rowsRef, failRef, gateRef, fetchMembersMock } = vi.hoisted(() => ({
  mockToast: vi.fn(),
  // rowsRef.current[table][workspaceId] = pole řádků
  rowsRef: { current: {} },
  // failRef.current = Set("table:wsId")
  failRef: { current: new Set() },
  // gateRef.current[wsId] = Promise, na kterou čekají všechny dotazy daného prostoru
  gateRef: { current: {} },
  fetchMembersMock: { current: null },
}));

vi.mock("../components/Toast.jsx", () => ({
  useToast: () => mockToast,
}));

vi.mock("../services/workspaceService.js", () => ({
  ensurePersonalWorkspace: vi.fn().mockResolvedValue("ws-1"),
  fetchWorkspaces: vi.fn().mockResolvedValue([
    { id: "ws-1", name: "Osobní", owner: "user-1" },
    { id: "ws-2", name: "Druhý", owner: "user-1" },
    { id: "ws-3", name: "Třetí", owner: "user-1" },
  ]),
  fetchMembers: vi.fn((wsId) => fetchMembersMock.current(wsId)),
  seedIfEmpty: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../supabase.js", () => {
  const query = (table) => {
    const filters = {};
    const run = async () => {
      const wsId = filters.workspace_id;
      if (wsId && gateRef.current[wsId]) await gateRef.current[wsId];
      if (wsId && failRef.current.has(`${table}:${wsId}`)) {
        return { data: null, error: { message: `simulated ${table} failure` } };
      }
      return { data: (rowsRef.current[table]?.[wsId] ?? []), error: null };
    };
    const chain = {
      select: () => chain,
      eq: (col, val) => { filters[col] = val; return chain; },
      order: () => chain,
      range: () => chain,
      in: () => { filters.workspace_id = undefined; return chain; },
      is: () => chain,
      maybeSingle: async () => ({ data: { id: "user-1", onboarded_at: "2026-01-01T00:00:00Z" }, error: null }),
      upsert: async () => ({ error: null }),
      update: () => chain,
      then: (resolve, reject) => run().then(resolve, reject),
    };
    return chain;
  };
  return {
    supabase: {
      auth: {
        getSession: vi.fn().mockResolvedValue({
          data: { session: { user: { id: "user-1", email: "michal@example.com", user_metadata: {} } } },
          error: null,
        }),
        onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
        signOut: vi.fn(),
      },
      rpc: vi.fn().mockResolvedValue({ data: false, error: null }),
      channel: vi.fn(() => {
        const ch = { on: vi.fn(() => ch), subscribe: vi.fn(() => ch) };
        return ch;
      }),
      removeChannel: vi.fn(),
      from: vi.fn((table) => query(table)),
    },
  };
});

import * as workspaceService from "../services/workspaceService.js";
import { AppProvider, useApp } from "./AppContext.jsx";

const WS = ["ws-1", "ws-2", "ws-3"];

function seedRows() {
  const per = (make) => Object.fromEntries(WS.map((ws) => [ws, [make(ws)]]));
  rowsRef.current = {
    tasks: per((ws) => ({ id: `task-${ws}`, owner: "user-1", title: `Úkol ${ws}`, status: "todo", workspace_id: ws, position: 0 })),
    projects: per((ws) => ({ id: `proj-${ws}`, owner: "user-1", name: `Projekt ${ws}`, status: "active", workspace_id: ws, position: 0 })),
    tags: per((ws) => ({ id: `tag-${ws}`, owner: "user-1", name: `Štítek ${ws}`, color: "#2563eb", workspace_id: ws })),
    notes: per((ws) => ({ id: `note-${ws}`, owner: "user-1", title: `Poznámka ${ws}`, content: "", status: "active", workspace_id: ws })),
    quick_todos: per((ws) => ({ id: `qt-${ws}`, text: `Rychlý ${ws}`, done: false, workspace_id: ws })),
    attachments: per((ws) => ({ id: `att-${ws}`, name: `soubor-${ws}.pdf`, storage_path: `${ws}/x`, workspace_id: ws })),
  };
}

function deferred() {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
}

async function flush() {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  }
}

function snapshot(ctx) {
  return {
    active: ctx.activeWorkspaceId,
    tasks: ctx.tasks.map((t) => t.id),
    projects: ctx.projects.map((p) => p.id),
    tags: ctx.tags.map((t) => t.id),
    notes: ctx.notes.map((n) => n.id),
    quickTodos: ctx.quickTodos.map((q) => q.id),
    attachments: ctx.attachments.map((a) => a.id),
    members: ctx.workspaceMembers.map((m) => m.userId),
  };
}

function expectWorkspace(ctx, ws) {
  expect(snapshot(ctx)).toEqual({
    active: ws,
    tasks: [`task-${ws}`],
    projects: [`proj-${ws}`],
    tags: [`tag-${ws}`],
    notes: [`note-${ws}`],
    quickTodos: [`qt-${ws}`],
    attachments: [`att-${ws}`],
    members: ["user-1", `member-${ws}`],
  });
}

describe("AppContext.switchWorkspace – izolace prostorů", () => {
  let container;
  let root;
  let ctx;

  function Harness() {
    const value = useApp();
    React.useEffect(() => { ctx = value; });
    return null;
  }

  async function mount() {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root.render(<AppProvider><Harness /></AppProvider>);
    });
    await flush();
  }

  async function unmount() {
    await act(async () => { root.unmount(); });
    container.remove();
  }

  beforeEach(async () => {
    window.matchMedia = vi.fn().mockImplementation((q) => ({
      matches: false, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    }));
    localStorage.clear();
    mockToast.mockReset();
    failRef.current = new Set();
    gateRef.current = {};
    seedRows();
    fetchMembersMock.current = async (wsId) => {
      if (gateRef.current[wsId]) await gateRef.current[wsId];
      if (failRef.current.has(`members:${wsId}`)) throw new Error("simulated members failure");
      return [
        { userId: "user-1", role: "owner", email: "michal@example.com", displayName: "Michal" },
        { userId: `member-${wsId}`, role: "member", email: null, displayName: null },
      ];
    };
    await mount();
    expect(ctx.loaded).toBe(true);
    expectWorkspace(ctx, "ws-1");
  });

  afterEach(async () => {
    await unmount();
  });

  it("úspěšné přepnutí zobrazí jen data nového prostoru a zapamatuje si ho", async () => {
    await act(async () => { await ctx.switchWorkspace("ws-2"); });
    await flush();
    expect(ctx.loaded).toBe(true);
    expectWorkspace(ctx, "ws-2");
    expect(localStorage.getItem("lastWorkspaceId")).toBe("ws-2");
  });

  it.each(["tags", "projects", "tasks"])(
    "selhání načtení (%s) nového prostoru ponechá aktivní původní prostor i jeho data",
    async (table) => {
      failRef.current.add(`${table}:ws-2`);
      await act(async () => { await ctx.switchWorkspace("ws-2"); });
      await flush();
      expect(ctx.loaded).toBe(true);
      expectWorkspace(ctx, "ws-1");
      expect(localStorage.getItem("lastWorkspaceId")).not.toBe("ws-2");
      expect(ctx.errorQueue.length).toBeGreaterThan(0);
    },
  );

  it("selhání načtení členů nového prostoru ponechá původní prostor", async () => {
    failRef.current.add("members:ws-2");
    await act(async () => { await ctx.switchWorkspace("ws-2"); });
    await flush();
    expectWorkspace(ctx, "ws-1");
    expect(ctx.errorQueue.length).toBeGreaterThan(0);
  });

  it("po selhání jde přepnout znovu a obnovení stránky vrátí původní prostor", async () => {
    failRef.current.add("tags:ws-2");
    await act(async () => { await ctx.switchWorkspace("ws-2"); });
    await flush();
    expectWorkspace(ctx, "ws-1");

    await unmount();
    await mount();
    expectWorkspace(ctx, "ws-1");

    failRef.current.clear();
    await act(async () => { await ctx.switchWorkspace("ws-2"); });
    await flush();
    expectWorkspace(ctx, "ws-2");
  });

  it("rychlé přepnutí 1→2→3: opožděná odpověď prostoru 2 nepřepíše prostor 3", async () => {
    const gate2 = deferred();
    gateRef.current["ws-2"] = gate2.promise;
    let p2;
    await act(async () => { p2 = ctx.switchWorkspace("ws-2"); });
    await act(async () => { await ctx.switchWorkspace("ws-3"); });
    await flush();
    expectWorkspace(ctx, "ws-3");

    await act(async () => { gate2.resolve(); await p2; });
    await flush();
    expect(ctx.loaded).toBe(true);
    expectWorkspace(ctx, "ws-3");
  });

  it("přepnutí 1→2→1 během čekání na prostor 2 zůstane v prostoru 1", async () => {
    const gate2 = deferred();
    gateRef.current["ws-2"] = gate2.promise;
    let p2;
    await act(async () => { p2 = ctx.switchWorkspace("ws-2"); });
    await act(async () => { await ctx.switchWorkspace("ws-1"); });
    await act(async () => { gate2.resolve(); await p2; });
    await flush();
    expect(ctx.loaded).toBe(true);
    expectWorkspace(ctx, "ws-1");
    expect(localStorage.getItem("lastWorkspaceId")).not.toBe("ws-2");
  });

  it("selhání ukázkových dat (seedIfEmpty) nezablokuje načtení prostoru", async () => {
    await unmount();
    workspaceService.seedIfEmpty.mockRejectedValueOnce({ code: "22P02", message: "invalid input syntax for type uuid" });
    await mount();
    expect(ctx.loaded).toBe(true);
    expect(ctx.loadError).toBeNull();
    expectWorkspace(ctx, "ws-1");
  });

  it("opožděné selhání staršího přepnutí neovlivní novější úspěšné přepnutí", async () => {
    const gate2 = deferred();
    gateRef.current["ws-2"] = gate2.promise;
    failRef.current.add("tags:ws-2");
    let p2;
    await act(async () => { p2 = ctx.switchWorkspace("ws-2"); });
    await act(async () => { await ctx.switchWorkspace("ws-3"); });
    const errorsBefore = ctx.errorQueue.length;
    await act(async () => { gate2.resolve(); await p2; });
    await flush();
    expectWorkspace(ctx, "ws-3");
    expect(ctx.errorQueue.length).toBe(errorsBefore);
  });

  it("během načítání nového prostoru zůstává aktivní původní prostor (zápisy míří do něj)", async () => {
    const gate2 = deferred();
    gateRef.current["ws-2"] = gate2.promise;
    let p2;
    await act(async () => { p2 = ctx.switchWorkspace("ws-2"); });
    expect(ctx.activeWorkspaceId).toBe("ws-1");
    expect(ctx.loaded).toBe(false);
    await act(async () => { gate2.resolve(); await p2; });
    await flush();
    expectWorkspace(ctx, "ws-2");
  });
});
