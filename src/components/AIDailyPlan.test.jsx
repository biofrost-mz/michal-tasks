// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { mockInvoke, mockUpdateTask, mockToast, appState } = vi.hoisted(() => ({
  mockInvoke: vi.fn(),
  mockUpdateTask: vi.fn(),
  mockToast: vi.fn(),
  appState: {
    userId: "user-1",
    activeWorkspaceId: "ws-a",
    tasks: [],
    canEditContent: true,
  },
}));

vi.mock("../supabase.js", () => ({
  supabase: {
    functions: {
      invoke: (...args) => mockInvoke(...args),
    },
  },
}));

vi.mock("../context/AppContext.jsx", () => ({
  useApp: () => ({
    ...appState,
    setTaskDetail: vi.fn(),
    updateTask: mockUpdateTask,
  }),
}));

vi.mock("./Toast.jsx", () => ({
  useToast: () => mockToast,
}));

import AIDailyPlan from "./AIDailyPlan.jsx";
import { formatDateKey } from "../locale.js";
import { startOfToday } from "../utils.js";

function getCacheKey(userId, wsId) {
  return `ai-plan:${userId}:${wsId}:${formatDateKey(startOfToday())}`;
}

function findButtonByText(container, text) {
  return [...container.querySelectorAll("button")].find((btn) => btn.textContent?.includes(text));
}

describe("AIDailyPlan workspace izolace (R04)", () => {
  let container;
  let root;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    mockInvoke.mockReset();
    mockToast.mockReset();
    mockUpdateTask.mockReset().mockResolvedValue({ ok: true });

    appState.userId = "user-1";
    appState.activeWorkspaceId = "ws-a";
    appState.canEditContent = true;
    appState.tasks = [
      { id: "task-a1", title: "Úkol Alpha", status: "todo", starred: false, workspaceId: "ws-a" },
      { id: "task-b1", title: "Úkol Beta", status: "todo", starred: false, workspaceId: "ws-b" },
    ];
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it("při přepnutí A → B bez cache vyčistí starý plán, izoluje cache a nepřenese hromadnou akci do B", async () => {
    mockInvoke.mockResolvedValueOnce({
      data: {
        plan: "Dnes udělej **Úkol Alpha**.",
        generatedAt: "2026-12-13T09:00:00.000Z",
        meta: { model: "Gemini 2.5 Pro" },
      },
      error: null,
    });

    await act(async () => {
      root.render(<AIDailyPlan />);
    });

    const genBtn = findButtonByText(container, "Vygenerovat denní plán");
    await act(async () => {
      genBtn.click();
    });

    expect(container.textContent).toContain("Úkol Alpha");
    expect(findButtonByText(container, "Přidat 1 mezi Top úkoly")).toBeTruthy();
    expect(localStorage.getItem(getCacheKey("user-1", "ws-a"))).toContain("Úkol Alpha");
    expect(localStorage.getItem(getCacheKey("user-1", "ws-b"))).toBeNull();

    // Přepnutí do workspace B bez cache -> starý plán z A nesmí zůstat ani v UI, ani pro hromadnou akci
    await act(async () => {
      appState.activeWorkspaceId = "ws-b";
      root.render(<AIDailyPlan />);
    });

    expect(container.textContent).not.toContain("Úkol Alpha");
    expect(findButtonByText(container, "Přidat 1 mezi Top úkoly")).toBeUndefined();
    expect(findButtonByText(container, "Vygenerovat denní plán")).toBeTruthy();
    expect(mockUpdateTask).not.toHaveBeenCalled();

    // Přepnutí zpět do A -> načte se oddělená cache pro A
    await act(async () => {
      appState.activeWorkspaceId = "ws-a";
      root.render(<AIDailyPlan />);
    });
    expect(container.textContent).toContain("Úkol Alpha");
  });

  it("opožděná AI odpověď z workspace A se po přepnutí do B zahodí a neaktualizuje stav ani cache", async () => {
    let resolveDelayedA;
    mockInvoke.mockImplementationOnce(
      () => new Promise((resolve) => { resolveDelayedA = resolve; }),
    );

    await act(async () => {
      root.render(<AIDailyPlan />);
    });

    await act(async () => {
      findButtonByText(container, "Vygenerovat denní plán").click();
    });

    // Přepneme na workspace B ještě před návratem odpovědi pro A
    await act(async () => {
      appState.activeWorkspaceId = "ws-b";
      root.render(<AIDailyPlan />);
    });

    await act(async () => {
      resolveDelayedA({
        data: {
          plan: "Pozdní plán pro **Úkol Alpha**.",
          generatedAt: "2026-12-13T09:05:00.000Z",
          meta: { model: "Gemini 2.5 Pro" },
        },
        error: null,
      });
    });

    expect(container.textContent).not.toContain("Úkol Alpha");
    expect(container.textContent).not.toContain("Pozdní plán");
    expect(findButtonByText(container, "Vygenerovat denní plán")).toBeTruthy();
    expect(localStorage.getItem(getCacheKey("user-1", "ws-a"))).toBeNull();
    expect(localStorage.getItem(getCacheKey("user-1", "ws-b"))).toBeNull();
  });

  it("při rychlém přepnutí A → B → A zahodí starší neukončený požadavek z A", async () => {
    let resolveStaleA;
    mockInvoke.mockImplementationOnce(
      () => new Promise((resolve) => { resolveStaleA = resolve; }),
    );

    await act(async () => {
      root.render(<AIDailyPlan />);
    });

    await act(async () => {
      findButtonByText(container, "Vygenerovat denní plán").click();
    });

    // Rychlé přepnutí A -> B -> A před dokončením prvního požadavku
    await act(async () => {
      appState.activeWorkspaceId = "ws-b";
      root.render(<AIDailyPlan />);
    });
    await act(async () => {
      appState.activeWorkspaceId = "ws-a";
      root.render(<AIDailyPlan />);
    });

    // Starý požadavek ze včerejší relace A nesmí přepsat novou relaci A ani cache
    await act(async () => {
      resolveStaleA({
        data: {
          plan: "Zastaralý plán A1 pro **Úkol Alpha**.",
          generatedAt: "2026-12-13T08:00:00.000Z",
          meta: { model: "Gemini 2.5 Pro" },
        },
        error: null,
      });
    });

    expect(container.textContent).not.toContain("Zastaralý plán A1");
    expect(findButtonByText(container, "Vygenerovat denní plán")).toBeTruthy();
    expect(localStorage.getItem(getCacheKey("user-1", "ws-a"))).toBeNull();
  });
});
