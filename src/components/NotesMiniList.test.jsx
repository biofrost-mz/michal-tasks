// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { mockAddNote, mockOpenNote, appState } = vi.hoisted(() => ({
  mockAddNote: vi.fn(),
  mockOpenNote: vi.fn(),
  appState: {
    notes: [],
    activeWorkspaceId: "ws-1",
  },
}));

vi.mock("../context/AppContext.jsx", () => ({
  useApp: () => ({
    ...appState,
    addNote: mockAddNote,
    openNote: mockOpenNote,
  }),
}));

import NotesMiniList from "./NotesMiniList.jsx";

describe("NotesMiniList integration (Sprint 02C / Z07)", () => {
  let container;
  let root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    mockAddNote.mockReset();
    mockOpenNote.mockReset();
    appState.activeWorkspaceId = "ws-1";
    appState.notes = [
      {
        id: "n-prim",
        title: "Primární poznámka",
        content: "<p>První věta</p>",
        primaryTaskId: "task-1",
        extraTaskIds: [],
        primaryProjectId: null,
        extraProjectIds: [],
        workspaceId: "ws-1",
        status: "draft",
        archived: false,
      },
      {
        id: "n-sec",
        title: "Sekundární poznámka",
        content: "<p>Sekundární obsah</p>",
        primaryTaskId: "task-other",
        extraTaskIds: ["task-1", "task-1"],
        primaryProjectId: "proj-other",
        extraProjectIds: ["proj-1"],
        workspaceId: "ws-1",
        status: "active",
        archived: false,
      },
      {
        id: "n-arch",
        title: "Archivovaná poznámka",
        content: "<p>Archiv</p>",
        primaryTaskId: "task-1",
        workspaceId: "ws-1",
        status: "draft",
        archived: true,
      },
      {
        id: "n-del",
        title: "Smazaná poznámka",
        content: "<p>Koš</p>",
        primaryTaskId: "task-1",
        workspaceId: "ws-1",
        status: "deleted",
        archived: false,
      },
      {
        id: "n-foreign",
        title: "Cizí workspace poznámka",
        content: "<p>Tajná</p>",
        extraTaskIds: ["task-1"],
        extraProjectIds: ["proj-1"],
        workspaceId: "ws-2",
        status: "draft",
        archived: false,
      },
    ];
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it("zobrazí primárně i sekundárně napojené aktivní poznámky bez duplicit, skryje archiv/koš/cizí workspace", async () => {
    await act(async () => {
      root.render(<NotesMiniList taskId="task-1" />);
    });

    expect(container.textContent).toContain("Primární poznámka");
    expect(container.textContent).toContain("Sekundární poznámka");
    expect(container.textContent).not.toContain("Archivovaná poznámka");
    expect(container.textContent).not.toContain("Smazaná poznámka");
    expect(container.textContent).not.toContain("Cizí workspace poznámka");

    // Kontrola bez duplicit u sekundární poznámky i v kontextu projektu
    await act(async () => {
      root.render(<NotesMiniList projectId="proj-1" />);
    });
    expect(container.textContent).toContain("Sekundární poznámka");
    expect(container.textContent).not.toContain("Primární poznámka");
    expect(container.textContent).not.toContain("Cizí workspace poznámka");
  });
});
