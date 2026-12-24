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

// Lidé, komunikace, AI a organizace jsou od 3.5.0 v záložce Více.
async function openTab(name) {
  const input = [...document.querySelectorAll(".td-tabs label")].find((l) => l.textContent.startsWith(name))?.querySelector("input");
  await act(async () => { input.click(); });
}
async function openPeopleFold(container = document.body) {
  // Nový detail rozbalí Lidé inline a follow-up / čekání otevře v in-drawer DetailSheetu.
  const existingDialog = findSheet("Lidé");
  if (existingDialog) return;
  await openTab("Více");
  const row = container.querySelector(".td-row-people");
  if (row && row.getAttribute("aria-expanded") !== "true") {
    await act(async () => { row.click(); });
  }
  const openBtn = findButtonByText(document.body, "Čekání a follow-up");
  if (openBtn) await act(async () => { openBtn.click(); });
}

// Okna se vykreslují nad celou aplikací, tedy mimo kontejner detailu.
function findSheet(title) {
  return [...document.querySelectorAll(".td-sheet")].find((s) => document.getElementById(s.getAttribute("aria-labelledby"))?.textContent === title) || null;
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

    const generateBtn = findButtonByText(document.body, "Napsat follow-up");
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

    expect(document.body.textContent).toContain("Předmět: Krátké připomenutí");
    expect(document.body.textContent).toContain("Ahoj Malone, jak to prosím vypadá?");
    expect(mockUpdateTask).not.toHaveBeenCalled();

    const copyBtn = findButtonByText(document.body, "Kopírovat zprávu");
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

    const recordBtnA = findButtonByText(document.body, "Zaznamenat odeslání");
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
    const freshRecordBtnA = findButtonByText(document.body, "Zaznamenat odeslání");
    expect(freshRecordBtnA.disabled).toBe(false);

    await act(async () => {
      freshRecordBtnA.click();
    });

    expect(mockConfirm).toHaveBeenCalledTimes(2);
    expect(mockUpdateTask).toHaveBeenCalledTimes(1);
    expect(mockUpdateTask.mock.calls[0][0]).toBe("task-a");
  });

  it("zavře detail kliknutím na backdrop (.td-overlay), nikoliv klikem uvnitř (.td-detail)", async () => {
    await act(async () => {
      root.render(<TaskDrawer />);
    });

    const overlay = container.querySelector(".td-overlay");
    const detail = container.querySelector(".td-detail");
    expect(overlay).toBeTruthy();
    expect(detail).toBeTruthy();

    await act(async () => {
      detail.click();
    });
    expect(appState.taskDetail).toBe("task-a");

    await act(async () => {
      overlay.click();
    });
    expect(appState.taskDetail).toBeNull();
  });

  it("ukáže termín jen jednou, v dlaždicích", async () => {
    await act(async () => {
      root.render(<TaskDrawer />);
    });

    const deadlineButtons = [...container.querySelectorAll(".to-tiles button")].filter((b) => b.textContent.includes("Termín"));
    expect(deadlineButtons).toHaveLength(1);
    expect(deadlineButtons[0].textContent).toContain("20. 12.");
    expect(container.querySelectorAll(".td-quick-meta")).toHaveLength(0);
  });

  it("otevře Štítky v DetailSheet a Escape zavře jen sheet bez zavření celého draweru", async () => {
    appState.tags = [
      { id: "tag-1", name: "Web", color: "#3b82f6" },
      { id: "tag-2", name: "Design", color: "#a855f7" },
    ];
    await act(async () => {
      root.render(<TaskDrawer />);
    });

    await openTab("Více");
    const tagsRow = findButtonByText(document.body, "Štítky");
    expect(tagsRow).toBeTruthy();
    await act(async () => {
      tagsRow.click();
    });

    const tagsSheet = findSheet("Štítky");
    expect(tagsSheet).toBeTruthy();
    expect(tagsSheet.textContent).toContain("Web");
    expect(tagsSheet.textContent).toContain("Design");

    await act(async () => {
      document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    });

    expect(findSheet("Štítky")).toBeNull();
    expect(appState.taskDetail).toBe("task-a");
  });

  it("otevře AI asistent v DetailSheet", async () => {
    await act(async () => {
      root.render(<TaskDrawer />);
    });

    await openTab("Více");
    const aiRow = container.querySelector(".td-ai-row");
    expect(aiRow).toBeTruthy();
    await act(async () => {
      aiRow.click();
    });

    const aiSheet = findSheet("AI asistent");
    expect(aiSheet).toBeTruthy();
    expect(aiSheet.textContent).toContain("Analyzovat e-mail");
  });

  it("ukáže popis a klepnutím otevře Upravit popis v DetailSheet", async () => {
    await act(async () => {
      root.render(<TaskDrawer />);
    });

    const desc = container.querySelector(".td-desc");
    expect(desc.textContent).toBe(appState.tasks[0].description || "Přidat popis");
    await act(async () => {
      desc.click();
    });

    const descSheet = findSheet("Upravit popis");
    expect(descSheet).toBeTruthy();
    expect(descSheet.textContent).toContain("Popis · Markdown");
    expect(descSheet.textContent).toContain("Uložit");
  });

  it("rozbalí Komunikace inline a zobrazí akce čekání, follow-upu i analýzy e-mailu", async () => {
    await act(async () => {
      root.render(<TaskDrawer />);
    });

    await openTab("Více");
    const commRow = container.querySelector(".td-row-comm");
    expect(commRow).toBeTruthy();
    await act(async () => {
      commRow.click();
    });

    expect(container.textContent).toContain("Nastavit čekání");
    expect(container.textContent).toContain("Připravit follow-up");
    expect(container.textContent).toContain("Analyzovat e-mail");
  });

  it("otevře plné menu Možnosti se všemi akcemi úkolu", async () => {
    await act(async () => {
      root.render(<TaskDrawer />);
    });

    const optionsBtn = container.querySelector('button[aria-label="Možnosti"]');
    expect(optionsBtn).toBeTruthy();
    await act(async () => {
      optionsBtn.click();
    });

    const optionsSheet = findSheet("Možnosti");
    expect(optionsSheet).toBeTruthy();
    expect(optionsSheet.textContent).toContain("AI asistent");
    expect(optionsSheet.textContent).toContain("Název úkolu");
    expect(optionsSheet.textContent).toContain("Čekání");
    expect(optionsSheet.textContent).toContain("Analýza e-mailu");
    expect(optionsSheet.textContent).toContain("Opakování");
    expect(optionsSheet.textContent).toContain("Duplikovat");
    expect(optionsSheet.textContent).toContain("Smazat úkol");
  });

  it("otevře Čekání jako in-drawer DetailSheet s výběrem osob a důvodem", async () => {
    await act(async () => {
      root.render(<TaskDrawer />);
    });

    const editWaitBtn = findButtonByText(document.body, "Doplnit důvod čekání") || findButtonByText(document.body, "Upravit");
    expect(editWaitBtn).toBeTruthy();
    await act(async () => {
      editWaitBtn.click();
    });

    const waitSheet = findSheet("Čekání");
    expect(waitSheet).toBeTruthy();
    expect(waitSheet.textContent).toContain("Na koho čekám");
    expect(waitSheet.textContent).toContain("Na co čekám");
    expect(waitSheet.textContent).toContain("Ukončit čekání");
  });

  it("otevře Follow-up jako in-drawer DetailSheet s přepínačem Tykání/Vykání", async () => {
    await act(async () => {
      root.render(<TaskDrawer />);
    });

    await openTab("Více");
    const commRow = container.querySelector(".td-row-comm");
    await act(async () => {
      commRow.click();
    });
    const followupBtn = findButtonByText(document.body, "Připravit follow-up");
    expect(followupBtn).toBeTruthy();
    await act(async () => {
      followupBtn.click();
    });

    const followupSheet = findSheet("Follow-up");
    expect(followupSheet).toBeTruthy();
    expect(followupSheet.textContent).toContain("Tykání");
    expect(followupSheet.textContent).toContain("Vykání");
  });

  it("rozbalí Lidé inline a otevře Přidat osobu v DetailSheet", async () => {
    await act(async () => {
      root.render(<TaskDrawer />);
    });

    await openTab("Více");
    const peopleRow = container.querySelector(".td-row-people");
    await act(async () => {
      peopleRow.click();
    });
    expect(peopleRow.getAttribute("aria-expanded")).toBe("true");

    const addPersonBtn = findButtonByText(document.body, "Přidat spolupracovníka");
    expect(addPersonBtn).toBeTruthy();
    await act(async () => {
      addPersonBtn.click();
    });

    const addSheet = findSheet("Přidat osobu");
    expect(addSheet).toBeTruthy();
    expect(addSheet.querySelector('input[placeholder*="Vybrat nebo zadat jméno"]')).toBeTruthy();
  });
});
