// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const {
  mockToast,
  mockConfirm,
  mockUpdateTask,
  appState,
  supabaseInvokeSpy,
  FakeFunctionsClient,
} = vi.hoisted(() => {
  const invokeSpy = vi.fn();

  class FunctionsClientWithThis {
    constructor(url, region) {
      this.url = url;
      this.region = region;
    }

    async invoke(functionName, options) {
      if (!this || !this.url || !this.region) {
        throw new TypeError("Cannot read properties of undefined (reading 'region')");
      }
      return invokeSpy(functionName, options, { url: this.url, region: this.region });
    }
  }

  return {
    mockToast: vi.fn(),
    mockConfirm: vi.fn(),
    mockUpdateTask: vi.fn(),
    supabaseInvokeSpy: invokeSpy,
    FakeFunctionsClient: FunctionsClientWithThis,
    appState: {
      tasks: [],
      projects: [],
      tags: [],
      notes: [],
      attachments: [],
      workspaceMembers: [],
      taskDetail: null,
      activeWorkspaceId: "ws-1",
      isMobile: false,
      canEditContent: true,
    },
  };
});

vi.mock("../supabase.js", () => ({
  supabase: {
    functions: new FakeFunctionsClient("https://example.supabase.co/functions/v1", "eu-central-1"),
  },
}));

vi.mock("../context/AppContext.jsx", () => ({
  useApp: () => ({
    ...appState,
    addTag: vi.fn(),
    updateTask: mockUpdateTask,
    deleteTask: vi.fn(),
    addTask: vi.fn(),
    addProject: vi.fn(),
    uploadAttachment: vi.fn(),
    deleteAttachment: vi.fn(),
    addNote: vi.fn(),
    openNote: vi.fn(),
    setTaskDetail: (nextId) => {
      appState.taskDetail = nextId;
    },
  }),
}));

vi.mock("./Toast.jsx", () => ({
  useToast: () => mockToast,
}));

vi.mock("./Confirm.jsx", () => ({
  useConfirm: () => mockConfirm,
}));

import TaskDrawer from "./TaskDrawer.jsx";

function createTask(id, overrides = {}) {
  return {
    id,
    title: `Úkol ${id}`,
    description: "",
    status: "waiting",
    priority: "medium",
    dueDate: "2026-12-20",
    projectId: null,
    tagIds: [],
    phases: [],
    subtasks: [],
    starred: false,
    recurrence: null,
    assigneeUserId: null,
    remindAt: null,
    waitingFor: "Malone",
    collaborators: ["Malone"],
    workspaceId: "ws-1",
    updatedAt: 1765600000000,
    ...overrides,
  };
}

async function openPeopleFold(container = document.body) {
  // Nový detail (etapa 9) skrývá Lidé a follow-up do sbalitelného řádku.
  const fold = [...container.querySelectorAll(".td-fold-people .td-fold-head")][0];
  if (fold && fold.getAttribute("aria-expanded") !== "true") await act(async () => { fold.click(); });
}

function findButtonByText(container, text) {
  return [...container.querySelectorAll("button")].find((btn) => btn.textContent?.includes(text));
}

describe("TaskDrawer follow-up (R01 & R04 session token)", () => {
  let container;
  let root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    mockToast.mockReset();
    mockConfirm.mockReset();
    mockUpdateTask.mockReset().mockResolvedValue({ ok: true });
    supabaseInvokeSpy.mockReset();

    appState.tasks = [createTask("task-a"), createTask("task-b", { waitingFor: "Petr" })];
    appState.taskDetail = "task-a";
    appState.canEditContent = true;

    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    });
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it("volá supabase.functions.invoke se zachovaným this kontextem a při generování ani kopírování nemutuje úkol (R01)", async () => {
    supabaseInvokeSpy.mockResolvedValueOnce({
      data: {
        result: JSON.stringify({
          subject: "Krátké připomenutí",
          body: "Ahoj Malone, jak to prosím vypadá?",
        }),
      },
      error: null,
    });

    await act(async () => {
      root.render(<TaskDrawer />);
    });
    await openPeopleFold(container);

    const generateBtn = findButtonByText(container, "Napsat follow-up");
    expect(generateBtn).toBeTruthy();

    await act(async () => {
      generateBtn.click();
    });

    expect(supabaseInvokeSpy).toHaveBeenCalledTimes(1);
    expect(supabaseInvokeSpy.mock.calls[0][0]).toBe("ai-task-assist");
    expect(supabaseInvokeSpy.mock.calls[0][1].body.action).toBe("followup_message");
    expect(supabaseInvokeSpy.mock.calls[0][2]).toEqual({
      url: "https://example.supabase.co/functions/v1",
      region: "eu-central-1",
    });

    expect(container.textContent).toContain("Předmět: Krátké připomenutí");
    expect(container.textContent).toContain("Ahoj Malone, jak to prosím vypadá?");
    expect(mockUpdateTask).not.toHaveBeenCalled();

    const copyBtn = findButtonByText(container, "Kopírovat zprávu");
    expect(copyBtn).toBeTruthy();

    await act(async () => {
      copyBtn.click();
    });

    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      "Předmět: Krátké připomenutí\n\nAhoj Malone, jak to prosím vypadá?",
    );
    expect(mockToast).toHaveBeenCalledWith("Zpráva zkopírována do schránky", "success");
    expect(mockUpdateTask).not.toHaveBeenCalled();
  });

  it("zneplatní rozběhnuté potvrzení follow-upu při přepnutí A → B → A díky session tokenu (R04)", async () => {
    let resolveStaleConfirm;
    mockConfirm.mockImplementationOnce(
      () => new Promise((resolve) => { resolveStaleConfirm = resolve; }),
    );

    await act(async () => {
      root.render(<TaskDrawer />);
    });
    await openPeopleFold(container);

    const recordBtnA = findButtonByText(container, "Zaznamenat odeslání");
    expect(recordBtnA).toBeTruthy();

    await act(async () => {
      recordBtnA.click();
    });
    expect(mockConfirm).toHaveBeenCalledTimes(1);

    // Přepnutí A -> B -> A během otevřeného potvrzovacího dialogu
    await act(async () => {
      appState.taskDetail = "task-b";
      root.render(<TaskDrawer />);
    });
    await act(async () => {
      appState.taskDetail = "task-a";
      root.render(<TaskDrawer />);
    });

    // Opožděné potvrzení ze staré relace úkolu A nesmí zapsat změnu do nově otevřeného detailu A
    await act(async () => {
      resolveStaleConfirm(true);
    });

    expect(mockUpdateTask).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();

    // Nová relace na úkolu A zůstává funkční pro nové potvrzení
    mockConfirm.mockResolvedValueOnce(true);
    await openPeopleFold(container);
    const freshRecordBtnA = findButtonByText(container, "Zaznamenat odeslání");
    expect(freshRecordBtnA.disabled).toBe(false);

    await act(async () => {
      freshRecordBtnA.click();
    });

    expect(mockConfirm).toHaveBeenCalledTimes(2);
    expect(mockUpdateTask).toHaveBeenCalledTimes(1);
    expect(mockUpdateTask.mock.calls[0][0]).toBe("task-a");
  });
});
