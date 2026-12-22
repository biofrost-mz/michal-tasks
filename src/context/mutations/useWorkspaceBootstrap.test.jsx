// @vitest-environment jsdom
import React, { act, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => {
  const authCallbackRef = { current: null };
  const tableRows = {
    projects: {},
    tags: {},
    notes: {},
    attachments: {},
    quick_todos: {},
    tasks: {},
  };
  return {
    authCallbackRef,
    tableRows,
    getSession: vi.fn(),
    signOut: vi.fn(),
    rpc: vi.fn(),
    ensurePersonalWorkspace: vi.fn(),
    fetchWorkspaces: vi.fn(),
    fetchMembers: vi.fn(),
    seedIfEmpty: vi.fn(),
    fetchTasks: vi.fn(),
    fetchTaskTags: vi.fn(),
    markOnboardedDB: vi.fn(),
    selectTable: vi.fn(),
  };
});

vi.mock("../../supabase.js", () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
      signOut: mocks.signOut,
      onAuthStateChange: vi.fn((cb) => {
        mocks.authCallbackRef.current = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      }),
    },
    rpc: mocks.rpc,
    from: vi.fn((table) => {
      if (table === "user_profiles") {
        return {
          upsert: vi.fn().mockResolvedValue({ error: null }),
          update: () => ({ eq: () => ({ is: vi.fn().mockResolvedValue({ error: null }) }) }),
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { id: "u-1", display_name: "Michal", onboarded_at: "2026-01-01T00:00:00Z" },
                error: null,
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: (_col, wsId) => ({
            order: async () => mocks.selectTable(table, wsId),
          }),
        }),
      };
    }),
  },
}));

vi.mock("../../services/workspaceService.js", () => ({
  ensurePersonalWorkspace: mocks.ensurePersonalWorkspace,
  fetchWorkspaces: mocks.fetchWorkspaces,
  fetchMembers: mocks.fetchMembers,
  seedIfEmpty: mocks.seedIfEmpty,
}));

vi.mock("../../services/taskService.js", async () => {
  const actual = await vi.importActual("../../services/taskService.js");
  return {
    ...actual,
    fetchTasks: mocks.fetchTasks,
    fetchTaskTags: mocks.fetchTaskTags,
  };
});

vi.mock("../../services/onboardingService.js", () => ({
  markOnboardedDB: mocks.markOnboardedDB,
}));

import { useWorkspaceBootstrap } from "./useWorkspaceBootstrap.js";
import { markDataChange } from "../../utils/dataActivity.js";
import { createTaskMutationTracker } from "../../utils/taskMutationTracker.js";

function flushMicrotasks() {
  return act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe("useWorkspaceBootstrap", () => {
  let container;
  let root;
  let latest;
  let loadedContextRef;
  let trackerRef;
  let invalidateSpy;
  let reportErrorSpy;
  let originalLocation;

  function Harness() {
    const [projects, setProjects] = useState([]);
    const [deletedProjects, setDeletedProjects] = useState([]);
    const [tasks, setTasks] = useState([]);
    const [deletedTasks, setDeletedTasks] = useState([]);
    const [tags, setTags] = useState([]);
    const [notes, setNotes] = useState([]);
    const [deletedNotes, setDeletedNotes] = useState([]);
    const [attachments, setAttachments] = useState([]);
    const [quickTodos, setQuickTodos] = useState([]);
    const [workspaces, setWorkspaces] = useState([]);
    const [activeWorkspaceId, setActiveWorkspaceIdRaw] = useState(null);
    const [workspaceMembers, setWorkspaceMembers] = useState([]);
    const tasksRef = useRef([]);

    const api = useWorkspaceBootstrap({
      tasksRef,
      taskMutationTrackerRef: trackerRef,
      loadedContextRef,
      invalidateTaskMutationContext: invalidateSpy,
      setProjects,
      setDeletedProjects,
      setTasks,
      setDeletedTasks,
      setTags,
      setNotes,
      setDeletedNotes,
      setAttachments,
      setQuickTodos,
      setWorkspaces,
      setActiveWorkspaceIdRaw,
      setWorkspaceMembers,
      reportError: reportErrorSpy,
    });

    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => {
      tasksRef.current = tasks;
      latest = {
        ...api,
        projects,
        deletedProjects,
        tasks,
        deletedTasks,
        tags,
        notes,
        setNotes,
        deletedNotes,
        attachments,
        quickTodos,
        workspaces,
        activeWorkspaceId,
        workspaceMembers,
      };
    });

    return null;
  }

  beforeEach(() => {
    localStorage.clear();
    loadedContextRef = { current: { userId: null, workspaceId: null } };
    trackerRef = { current: createTaskMutationTracker() };
    invalidateSpy = vi.fn();
    reportErrorSpy = vi.fn();
    mocks.authCallbackRef.current = null;
    originalLocation = window.location;

    mocks.getSession.mockReset().mockResolvedValue({
      data: { session: { user: { id: "u-1", email: "michal@example.com", user_metadata: { display_name: "Michal" } } } },
      error: null,
    });
    mocks.signOut.mockReset().mockResolvedValue({ error: null });
    mocks.rpc.mockReset().mockResolvedValue({ data: true, error: null });
    mocks.ensurePersonalWorkspace.mockReset().mockResolvedValue("ws-1");
    mocks.fetchWorkspaces.mockReset().mockResolvedValue([
      { id: "ws-1", name: "Osobní", role: "owner" },
      { id: "ws-2", name: "Tým", role: "viewer" },
    ]);
    mocks.fetchMembers.mockReset().mockImplementation(async (wsId) => (
      wsId === "ws-1"
        ? [{ userId: "u-1", role: "owner", displayName: "Michal" }]
        : [{ userId: "u-1", role: "viewer", displayName: "Michal" }]
    ));
    mocks.seedIfEmpty.mockReset().mockResolvedValue(undefined);
    mocks.fetchTasks.mockReset().mockImplementation(async (wsId) => (
      wsId === "ws-1"
        ? [
            { id: "t-1", title: "Aktivní WS1", status: "todo", workspace_id: "ws-1" },
            { id: "t-del", title: "Smazaný WS1", status: "deleted", workspace_id: "ws-1" },
          ]
        : [{ id: "t-2", title: "Úkol WS2", status: "todo", workspace_id: "ws-2" }]
    ));
    mocks.fetchTaskTags.mockReset().mockResolvedValue([{ task_id: "t-1", tag_id: "tag-1" }]);
    mocks.selectTable.mockReset().mockImplementation(async (table, wsId) => {
      if (table === "projects") {
        return { data: [{ id: `p-${wsId}`, name: `Proj ${wsId}`, status: "active" }], error: null };
      }
      if (table === "tags") {
        return { data: [{ id: "tag-1", name: "Práce", color: "#3b82f6" }], error: null };
      }
      if (table === "notes") {
        return { data: [{ id: `n-${wsId}`, title: `Poznámka ${wsId}`, status: "active" }], error: null };
      }
      return { data: [], error: null };
    });

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
    vi.restoreAllMocks();
  });

  it("úvodně načte session, workspace, členy, entity i stav system admin", async () => {
    await act(async () => {
      root.render(<Harness />);
    });
    await flushMicrotasks();
    await flushMicrotasks();

    expect(latest.loaded).toBe(true);
    expect(latest.loadError).toBeNull();
    expect(latest.userId).toBe("u-1");
    expect(latest.isSystemAdmin).toBe(true);
    expect(latest.systemAdminKnown).toBe(true);
    expect(latest.activeWorkspaceId).toBe("ws-1");
    expect(latest.workspaceMembers).toEqual([{ userId: "u-1", role: "owner", displayName: "Michal" }]);
    expect(latest.tasks).toHaveLength(1);
    expect(latest.tasks[0]).toMatchObject({ id: "t-1", title: "Aktivní WS1", tagIds: ["tag-1"] });
    expect(latest.deletedTasks).toHaveLength(1);
    expect(latest.projects[0].id).toBe("p-ws-1");
    expect(latest.notes[0].id).toBe("n-ws-1");
    expect(latest.onboarding.known).toBe(true);
    expect(loadedContextRef.current).toEqual({ userId: "u-1", workspaceId: "ws-1" });
  });

  describe("tichá obnova", () => {
    const load = async () => {
      await act(async () => { root.render(<Harness />); });
      await flushMicrotasks();
      await flushMicrotasks();
    };
    const serverNotes = (rows) => mocks.selectTable.mockImplementation(async (table) => ({ data: table === "notes" ? rows : [], error: null }));

    it("doplní změny z jiného zařízení bez načítací obrazovky", async () => {
      await load();
      serverNotes([{ id: "n-ws-1", title: "Z telefonu", status: "active" }]);
      const seen = [];
      await act(async () => { const p = latest.refreshSilently(); seen.push(latest.loaded); await p; });
      expect(seen).toEqual([true]);
      expect(latest.loaded).toBe(true);
      expect(latest.notes[0].title).toBe("Z telefonu");
    });

    it("při výpadku sítě nechá data i klid na obrazovce", async () => {
      await load();
      mocks.fetchTasks.mockRejectedValue(new Error("offline"));
      await act(async () => { expect(await latest.refreshSilently()).toBe(false); });
      expect(latest.tasks).toHaveLength(1);
      expect(latest.loadError).toBeNull();
      expect(reportErrorSpy).not.toHaveBeenCalled();
    });

    it("data stažená před souběžnou změnou zahodí a načte je znovu", async () => {
      await load();
      mocks.fetchTasks.mockImplementationOnce(async () => {
        markDataChange();
        return [{ id: "t-1", title: "Zastaralé", status: "todo", workspace_id: "ws-1" }];
      }).mockImplementationOnce(async () => [{ id: "t-1", title: "Čerstvé", status: "todo", workspace_id: "ws-1" }]);
      await act(async () => { await latest.refreshSilently({ retryDelay: 0 }); });
      expect(latest.tasks[0].title).toBe("Čerstvé");
    });

    it("nepřepíše poznámku, která má neuložený text nebo ještě není na serveru", async () => {
      await load();
      await act(async () => {
        latest.setNotes([
          { id: "n-ws-1", title: "Rozepsáno", hasUnsavedContent: true },
          { id: "nova", title: "Jen tady", persisted: false },
        ]);
      });
      serverNotes([{ id: "n-ws-1", title: "Server", status: "active" }]);
      await act(async () => { await latest.refreshSilently(); });
      expect(latest.notes.map((n) => n.title).sort()).toEqual(["Jen tady", "Rozepsáno"]);
    });
  });

  it("přepne workspace transakčně a zahodí pomalou odpověď ze zrušeného přepnutí", async () => {
    await act(async () => {
      root.render(<Harness />);
    });
    await flushMicrotasks();
    await flushMicrotasks();
    invalidateSpy.mockClear();

    await act(async () => {
      await latest.switchWorkspace("ws-2");
    });

    expect(latest.activeWorkspaceId).toBe("ws-2");
    expect(latest.workspaceMembers[0].role).toBe("viewer");
    expect(latest.tasks.map((t) => t.id)).toEqual(["t-2"]);
    expect(latest.projects[0].id).toBe("p-ws-2");
    expect(invalidateSpy).toHaveBeenCalledTimes(1);
    expect(loadedContextRef.current).toEqual({ userId: "u-1", workspaceId: "ws-2" });

    // Zrušení pomalého přepnutí ws-2 -> ws-1 okamžitým návratem na ws-2
    let resolveSlowMembers;
    mocks.fetchMembers.mockImplementationOnce(
      () => new Promise((resolve) => { resolveSlowMembers = resolve; }),
    );
    let slowSwitch;
    await act(async () => {
      slowSwitch = latest.switchWorkspace("ws-1");
      await latest.switchWorkspace("ws-2");
      resolveSlowMembers([{ userId: "u-1", role: "owner" }]);
      await slowSwitch;
    });

    expect(latest.activeWorkspaceId).toBe("ws-2");
    expect(latest.loaded).toBe(true);
  });

  it("při chybě úvodního načtení i přepnutí prostoru zůstává fail-closed a nepadá tiše", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.ensurePersonalWorkspace.mockRejectedValueOnce(new Error("Bootstrap down"));

    await act(async () => {
      root.render(<Harness />);
    });
    await flushMicrotasks();
    await flushMicrotasks();

    expect(latest.loaded).toBe(true);
    expect(latest.loadError).toBe("Bootstrap down");
    expect(latest.activeWorkspaceId).toBeNull();
    expect(latest.workspaceMembers).toEqual([]);

    // Nové přihlášení se zdaří a následné selhání switchWorkspace zachová ws-1
    await act(async () => {
      root.render(<Harness key="retry" />);
    });
    await flushMicrotasks();
    await flushMicrotasks();
    expect(latest.activeWorkspaceId).toBe("ws-1");

    mocks.fetchMembers.mockRejectedValueOnce(new Error("WS2 unreachable"));
    await act(async () => {
      await latest.switchWorkspace("ws-2");
    });

    expect(latest.activeWorkspaceId).toBe("ws-1");
    expect(latest.tasks[0].id).toBe("t-1");
    expect(reportErrorSpy).toHaveBeenCalledWith(
      "Prostor se nepodařilo otevřít. Zůstáváš v původním prostoru.",
      expect.any(Error),
    );
    errSpy.mockRestore();
  });

  it("SIGNED_OUT i logout vyčistí kontext, sb-* klíče v localStorage a zneplatní mutace", async () => {
    const reloadMock = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { reload: reloadMock, href: "https://tasks.example.test/" },
    });

    await act(async () => {
      root.render(<Harness />);
    });
    await flushMicrotasks();
    await flushMicrotasks();
    invalidateSpy.mockClear();

    localStorage.setItem("sb-test-token", "secret");
    localStorage.setItem("ui-theme", "dark");

    await act(async () => {
      await latest.logout();
    });
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
    expect(invalidateSpy).toHaveBeenCalledTimes(1);
    expect(loadedContextRef.current).toEqual({ userId: null, workspaceId: null });
    expect(localStorage.getItem("sb-test-token")).toBeNull();
    expect(localStorage.getItem("ui-theme")).toBe("dark");
    expect(reloadMock).toHaveBeenCalledTimes(1);

    // SIGNED_OUT event resetuje session, onboarding a loadedContextRef
    invalidateSpy.mockClear();
    await act(async () => {
      mocks.authCallbackRef.current("SIGNED_OUT", null);
    });
    await flushMicrotasks();

    expect(latest.userId).toBeNull();
    expect(latest.onboarding).toEqual({ known: false, at: null });
    expect(loadedContextRef.current).toEqual({ userId: null, workspaceId: null });
    expect(invalidateSpy).toHaveBeenCalled();
  });
});
