// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { mockToast, mockConfirm, mockUpdateNote, mockAddNote, mockRestoreOrphanNoteDraft, mockRefetchAll, appState } = vi.hoisted(() => ({
  mockToast: vi.fn(),
  mockConfirm: vi.fn().mockResolvedValue(true),
  mockUpdateNote: vi.fn(),
  mockAddNote: vi.fn(),
  mockRestoreOrphanNoteDraft: vi.fn(),
  mockRefetchAll: vi.fn().mockResolvedValue(undefined),
  appState: {
    dk: true,
    notes: [],
    deletedNotes: [],
    notesLoadError: null,
    projects: [],
    tasks: [],
    tags: [],
    openNoteId: null,
    isMobile: false,
    loaded: true,
    userId: "user-1",
    activeWorkspaceId: "ws-1",
    canEditContent: true,
    uiSettings: { density: "comfortable" },
  },
}));

vi.mock("../context/AppContext.jsx", () => ({
  useApp: () => ({
    ...appState,
    addNote: mockAddNote,
    updateNote: mockUpdateNote,
    restoreOrphanNoteDraft: mockRestoreOrphanNoteDraft,
    refetchAll: mockRefetchAll,
    deleteNote: vi.fn(),
    addTask: vi.fn(),
    addTag: vi.fn(),
    setOpenNoteId: (id) => { appState.openNoteId = id; },
  }),
}));

vi.mock("../components/Toast.jsx", () => ({
  useToast: () => mockToast,
}));

vi.mock("../components/Confirm.jsx", () => ({
  useConfirm: () => mockConfirm,
}));

import NotesPage from "./NotesPage.jsx";
import { saveNoteDraft } from "../utils/noteDraftStorage.js";

function findButton(container, text) {
  return [...container.querySelectorAll("button")].find((btn) => btn.textContent?.includes(text));
}

function openNoteFromLibrary(container, title) {
  const row = [...container.querySelectorAll('[role="button"]')].find((el) => el.textContent?.includes(title));
  if (!row) throw new Error(`Note row "${title}" not found`);
  row.click();
}

describe("NotesPage UI reliability (Sprint 02B.1)", () => {
  let container;
  let root;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    mockToast.mockReset();
    mockUpdateNote.mockReset();
    mockAddNote.mockReset();
    mockRestoreOrphanNoteDraft.mockReset();
    mockRefetchAll.mockReset().mockResolvedValue(undefined);

    appState.userId = "user-1";
    appState.activeWorkspaceId = "ws-1";
    appState.canEditContent = true;
    appState.notesLoadError = null;
    appState.deletedNotes = [];
    appState.openNoteId = null;
    appState.notes = [
      {
        id: "note-a",
        title: "Poznámka A",
        content: "<p>Obsah A</p>",
        status: "draft",
        pinned: false,
        archived: false,
        tags: [],
        extraProjectIds: [],
        extraTaskIds: [],
        persisted: true,
        updatedAt: 1000,
      },
      {
        id: "note-b",
        title: "Poznámka B",
        content: "<p>Obsah B</p>",
        status: "draft",
        pinned: false,
        archived: false,
        tags: [],
        extraProjectIds: [],
        extraTaskIds: [],
        persisted: true,
        updatedAt: 900,
      },
    ];
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.useRealTimers();
  });

  it("zobrazí Uloženo až po skutečném potvrzení DB a při chybě umožní bezpečné opakování", async () => {
    let resolveSave;
    mockUpdateNote.mockImplementationOnce(
      () => new Promise((resolve) => { resolveSave = resolve; }),
    );

    await act(async () => {
      root.render(<NotesPage />);
    });
    await act(async () => {
      openNoteFromLibrary(container, "Poznámka A");
    });

    const titleInput = container.querySelector('input[placeholder="Nová poznámka"]');
    expect(titleInput).toBeTruthy();

    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(titleInput, "Poznámka A upravená");
      titleInput.dispatchEvent(new Event("input", { bubbles: true }));
    });

    expect(container.textContent).toContain("Neuložené změny");
    expect(mockUpdateNote).not.toHaveBeenCalled();

    // Po 700ms debounce se spustí zápis -> UI je ve stavu Ukládám…, NIKOLI Uloženo
    await act(async () => {
      vi.advanceTimersByTime(700);
    });
    expect(mockUpdateNote).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain("Ukládám…");
    expect(container.textContent).not.toContain("Uložení se nezdařilo");

    // Pokud DB selže -> stav chyby + tlačítko Zkusit znovu
    await act(async () => {
      resolveSave({ ok: false, message: "Síťová chyba" });
    });
    expect(container.textContent).toContain("Uložení se nezdařilo");
    const retryBtn = findButton(container, "Zkusit znovu");
    expect(retryBtn).toBeTruthy();
    expect(titleInput.value).toBe("Poznámka A upravená");

    // Opakovaný pokus uspěje -> teprve teď Uloženo
    mockUpdateNote.mockResolvedValueOnce({ ok: true, savedAt: 2000 });
    await act(async () => {
      retryBtn.click();
    });
    expect(mockUpdateNote).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain("Uloženo");
    expect(container.textContent).not.toContain("Uložení se nezdařilo");
  });

  it("rychlé přepnutí z poznámky A na B uloží změny A a opožděná chyba A nepřepíše indikátor v B", async () => {
    let rejectOrFailA;
    mockUpdateNote.mockImplementationOnce(
      () => new Promise((resolve) => { rejectOrFailA = resolve; }),
    );

    await act(async () => {
      root.render(<NotesPage />);
    });
    await act(async () => {
      openNoteFromLibrary(container, "Poznámka A");
    });

    const titleInput = container.querySelector('input[placeholder="Nová poznámka"]');
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
      setter.call(titleInput, "Rozdělaná A");
      titleInput.dispatchEvent(new Event("input", { bubbles: true }));
    });

    // Okamžité přepnutí na B před uplynutím 700ms -> A se musí ihned flushnout
    // (přímo z poznámky do poznámky se přechází z vyhledávání)
    appState.openNoteId = "note-b";
    await act(async () => {
      root.render(<NotesPage />);
    });

    expect(mockUpdateNote).toHaveBeenCalledWith("note-a", expect.objectContaining({
      title: "Rozdělaná A",
    }), expect.objectContaining({ base: null }));

    // Opožděné selhání zápisu A nesmí rozbít stav uloženosti aktuálně otevřené poznámky B
    await act(async () => {
      rejectOrFailA({ ok: false, message: "Delayed fail A" });
    });
    expect(container.textContent).not.toContain("Uložení se nezdařilo");
    expect(container.querySelector('input[placeholder="Nová poznámka"]').value).toBe("Poznámka B");
  });

  it("obnoví neuložený lokální koncept při otevření poznámky po selhání nebo reloadu", async () => {
    saveNoteDraft("user-1", "ws-1", "note-a", {
      title: "Obnovený název",
      content: "<p>Obnovený text</p>",
      updatedAt: 5000,
    });

    await act(async () => {
      root.render(<NotesPage />);
    });
    await act(async () => {
      openNoteFromLibrary(container, "Poznámka A");
    });

    expect(container.querySelector('input[placeholder="Nová poznámka"]').value).toBe("Obnovený název");
    expect(container.textContent).toContain("Neuložené změny");
  });

  it("nově vytvořená poznámka čeká s Uloženo na potvrzení insertu a při chybě nabídne Zkusit znovu", async () => {
    let resolveInsert;
    const persistPromise = new Promise((resolve) => {
      resolveInsert = resolve;
    });
    appState.notes = [
      {
        id: "note-new",
        title: "Čerstvá poznámka",
        content: "<p>Věta</p>",
        status: "draft",
        pinned: false,
        archived: false,
        tags: [],
        extraProjectIds: [],
        extraTaskIds: [],
        persisted: false,
        persistPromise,
        saveError: null,
        updatedAt: 5000,
      },
    ];
    appState.openNoteId = "note-new";

    await act(async () => {
      root.render(<NotesPage />);
    });

    // Během probíhajícího insertu nesmí ukazovat Uloženo
    expect(container.textContent).toContain("Ukládám…");
    expect(container.textContent).not.toContain("Zkusit znovu");

    await act(async () => {
      resolveInsert({ ok: false, message: "Insert selhal" });
    });

    expect(container.textContent).toContain("Uložení se nezdařilo");
    expect(findButton(container, "Zkusit znovu")).toBeTruthy();
  });

  it("N01: po reloadu bez poznámky v DB nabídne banner osiřelého konceptu a akci Obnovit koncept", async () => {
    appState.notes = [];
    saveNoteDraft("user-1", "ws-1", "note-orphan-1", {
      title: "Nepovedený insert",
      content: "<p>Důležitý text</p>",
      updatedAt: 7000,
    });
    // Cizí workspace koncept se nesmí zobrazit
    saveNoteDraft("user-1", "ws-other", "note-orphan-2", {
      title: "Cizí workspace",
      content: "<p>Tajné</p>",
      updatedAt: 7000,
    });

    await act(async () => {
      root.render(<NotesPage />);
    });

    expect(container.textContent).toContain("Nepovedený insert");
    expect(container.textContent).not.toContain("Cizí workspace");
    const restoreBtn = findButton(container, "Obnovit koncept");
    expect(restoreBtn).toBeTruthy();

    await act(async () => {
      restoreBtn.click();
    });

    expect(mockRestoreOrphanNoteDraft).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "note-orphan-1",
        title: "Nepovedený insert",
      }),
    );
  });

  it("N03: při chybě načtení a prázdném seznamu zobrazí chybu s tlačítkem Zkusit načíst znovu místo prázdného seznamu", async () => {
    appState.notes = [];
    appState.notesLoadError = "DB connection failed";

    await act(async () => {
      root.render(<NotesPage />);
    });

    expect(container.textContent).toContain("Poznámky se nepodařilo načíst");
    expect(container.textContent).not.toContain("Žádné poznámky");
    const retryBtn = findButton(container, "Zkusit načíst znovu");
    expect(retryBtn).toBeTruthy();

    await act(async () => {
      retryBtn.click();
    });
    expect(mockRefetchAll).toHaveBeenCalledTimes(1);
  });

  it("N03: při chybě znovunačtení se zachovanými poznámkami zobrazí varování a tlačítko pro opakování", async () => {
    appState.notesLoadError = "Timeout při refetchi";

    await act(async () => {
      root.render(<NotesPage />);
    });

    expect(container.textContent).toContain("Poznámka A");
    expect(container.textContent).toContain("Poznámky se nepodařilo obnovit");
    expect(findButton(container, "Zkusit načíst znovu")).toBeTruthy();
  });
});
