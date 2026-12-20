// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  saveAiHistoryEntry: vi.fn(),
}));

vi.mock("./aiHistoryService.js", () => ({
  saveAiHistoryEntry: mocks.saveAiHistoryEntry,
}));

import {
  buildAiProjectSaveReportSummary,
  finalizeAiProjectSaveReport,
  recordAiProjectTaskPersisted,
  recordAiProjectTaskTagsPersisted,
  startAiProjectSaveReport,
} from "./aiProjectSaveReportService.js";

const REPORT_KEY = "zentero:ai_project_save_report_pending";

function installDomAndStorage() {
  const store = new Map();
  const storage = {
    getItem: vi.fn((key) => (store.has(key) ? store.get(key) : null)),
    setItem: vi.fn((key, value) => store.set(key, String(value))),
    removeItem: vi.fn((key) => store.delete(key)),
  };
  vi.stubGlobal("localStorage", storage);
  return { store, storage };
}

describe("aiProjectSaveReportService", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    document.body.innerHTML = "";
    installDomAndStorage();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("vrací null pro prázdný nebo nevalidní plán", () => {
    expect(startAiProjectSaveReport(null)).toBeNull();
    expect(startAiProjectSaveReport({ projectName: "Prázdný", tasks: [] })).toBeNull();
    expect(localStorage.setItem).not.toHaveBeenCalled();
  });

  it("inicializuje report, deduplikuje tagy a normalizuje názvy úkolů", () => {
    const events = [];
    const onUpdate = (e) => events.push(e.detail);
    window.addEventListener("zentero:ai_project_save_report_updated", onUpdate);

    try {
      const report = startAiProjectSaveReport(
        {
          projectName: "  Web 2026  ",
          tasks: [
            { title: "  Návrh   designu ", tags: ["UI", "ui", " ", null] },
            { title: "Návrh designu", tags: ["frontend", "qa"] },
          ],
        },
        { model: "gemini-2.5", source: "edge" },
      );

      expect(report.projectName).toBe("Web 2026");
      expect(report.plannedTasks).toBe(2);
      expect(report.expectedTitles).toEqual(["návrh designu", "návrh designu"]);
      expect(report.tagAssignmentsExpected).toBe(3);
      expect(report.finalized).toBe(false);
      expect(events).toHaveLength(1);
    } finally {
      window.removeEventListener("zentero:ai_project_save_report_updated", onUpdate);
    }
  });

  it("započítá duplicitní názvy úkolů, odliší unlinked a ignoruje navíc/nečekané", () => {
    startAiProjectSaveReport({
      tasks: [
        { title: "Úkol A", tags: ["t1"] },
        { title: "Úkol A", tags: [] },
      ],
    });

    const r1 = recordAiProjectTaskPersisted({ id: "id-1", title: "úkol   a" }, { projectLinked: true });
    expect(r1.createdTasks).toBe(1);
    expect(r1.projectLinked).toBe(1);
    expect(r1.projectUnlinked).toBe(0);

    const r2 = recordAiProjectTaskPersisted({ id: "id-2", title: "Úkol A" }, { projectLinked: false });
    expect(r2.createdTasks).toBe(2);
    expect(r2.projectLinked).toBe(1);
    expect(r2.projectUnlinked).toBe(1);

    // Třetí se stejným názvem ani neznámý název nesmí zvýšit createdTasks ani přepisovat report
    localStorage.setItem.mockClear();
    expect(recordAiProjectTaskPersisted({ id: "id-3", title: "Úkol A" }, { projectLinked: true })).toBeNull();
    expect(recordAiProjectTaskPersisted({ id: "id-4", title: "Cizí úkol" }, { projectLinked: true })).toBeNull();
    expect(recordAiProjectTaskPersisted({ title: "Úkol A" }, { projectLinked: true })).toBeNull();
    expect(localStorage.setItem).not.toHaveBeenCalled();
  });

  it("započítá uložené a přeskočené tagy jen pro sledované taskIds", () => {
    startAiProjectSaveReport({
      tasks: [{ title: "Úkol 1", tags: ["a", "b"] }],
    });
    recordAiProjectTaskPersisted({ id: "t-1", title: "Úkol 1" }, { projectLinked: true });

    const saved = recordAiProjectTaskTagsPersisted("t-1", ["tag-a", "tag-a", "tag-b"], true);
    expect(saved.tagAssignmentsSaved).toBe(2);
    expect(saved.tagAssignmentsSkipped).toBe(0);

    const skipped = recordAiProjectTaskTagsPersisted("t-1", ["tag-c"], false);
    expect(skipped.tagAssignmentsSkipped).toBe(1);

    localStorage.setItem.mockClear();
    expect(recordAiProjectTaskTagsPersisted("unknown-id", ["tag-x"], true)).toBeNull();
    expect(recordAiProjectTaskTagsPersisted("", ["tag-x"], true)).toBeNull();
    expect(localStorage.setItem).not.toHaveBeenCalled();
  });

  it("bezpečně přežije chyby localStorage při čtení, zápisu i mazání", () => {
    localStorage.setItem.mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    expect(startAiProjectSaveReport({ tasks: [{ title: "A", tags: [] }] })).toBeNull();

    localStorage.getItem.mockImplementationOnce(() => {
      throw new Error("SecurityError");
    });
    expect(finalizeAiProjectSaveReport()).toBeNull();

    startAiProjectSaveReport({ tasks: [{ title: "B", tags: [] }] });
    recordAiProjectTaskPersisted({ id: "t-b", title: "B" }, { projectLinked: true });
    localStorage.removeItem.mockImplementationOnce(() => {
      throw new Error("remove blocked");
    });
    expect(() => finalizeAiProjectSaveReport()).not.toThrow();
  });

  it("buildAiProjectSaveReportSummary správně vrací success i warning", () => {
    const ok = buildAiProjectSaveReportSummary({
      plannedTasks: 2,
      createdTasks: 2,
      projectLinked: 2,
      projectUnlinked: 0,
      tagAssignmentsExpected: 2,
      tagAssignmentsSaved: 2,
      meta: { model: "gemini", source: "ai" },
    });
    expect(ok.status).toBe("success");
    expect(ok.title).toBe("AI projekt vytvořen");
    expect(ok.lines).toEqual([
      "Úkoly: 2/2",
      "Tagy: 2/2",
      "Projektová vazba: 2/2",
      "Model: gemini",
      "Zdroj: ai",
    ]);

    const warn = buildAiProjectSaveReportSummary({
      plannedTasks: 2,
      createdTasks: 1,
      projectLinked: 1,
      projectUnlinked: 0,
      tagAssignmentsExpected: 1,
      tagAssignmentsSaved: 0,
    });
    expect(warn.status).toBe("warning");
    expect(warn.title).toBe("AI projekt vytvořen s upozorněním");
    expect(warn.lines[3]).toBe("Model: lokální fallback");
    expect(warn.lines[4]).toBe("Zdroj: —");
  });

  it("finalizuje report automaticky po timeoutu, escapuje HTML v toastu a uloží historii", () => {
    startAiProjectSaveReport({
      projectName: `<img src=x onerror="alert(1)"> & "test" 'q'`,
      tasks: [{ title: "Bezpečný úkol", tags: ["a"] }],
    });
    recordAiProjectTaskPersisted({ id: "t-xss", title: "Bezpečný úkol" }, { projectLinked: true });
    recordAiProjectTaskTagsPersisted("t-xss", ["tag-a"], true);

    vi.advanceTimersByTime(1600);

    expect(mocks.saveAiHistoryEntry).toHaveBeenCalledTimes(1);
    const savedEntry = mocks.saveAiHistoryEntry.mock.calls[0][0];
    expect(savedEntry.status).toBe("success");
    expect(savedEntry.error).toBeNull();

    // HTML v názvu projektu musí být escapované (žádný vložený <img> tag)
    const toast = document.body.querySelector('[role="status"]');
    expect(toast).not.toBeNull();
    expect(toast.querySelector("img")).toBeNull();
    expect(toast.textContent).toContain(`<img src=x onerror="alert(1)"> & "test" 'q'`);
    expect(toast.innerHTML).toContain("&lt;img src=x onerror=");

    // Tlačítko zavřít odstraní notifikaci
    toast.querySelector("button").click();
    expect(document.body.querySelector('[role="status"]')).toBeNull();

    // Druhé finalize už nic neudělá (report byl vyčištěn)
    expect(finalizeAiProjectSaveReport()).toBeNull();
  });

  it("ignoruje poškozený nebo expirovaný pending report v localStorage", () => {
    localStorage.setItem(REPORT_KEY, "{not-valid-json");
    expect(finalizeAiProjectSaveReport()).toBeNull();

    localStorage.setItem(
      REPORT_KEY,
      JSON.stringify({ expiresAt: Date.now() - 1000, createdTasks: 1, finalized: false }),
    );
    expect(finalizeAiProjectSaveReport()).toBeNull();
    expect(localStorage.removeItem).toHaveBeenCalledWith(REPORT_KEY);
  });

  it("nefinalizuje report s 0 vytvořenými úkoly a při warning uloží error do historie", () => {
    startAiProjectSaveReport({ tasks: [{ title: "Úkol 1", tags: ["a"] }] });
    expect(finalizeAiProjectSaveReport()).toBeNull();

    recordAiProjectTaskPersisted({ id: "t-w", title: "Úkol 1" }, { projectLinked: false });
    const finalized = finalizeAiProjectSaveReport();
    expect(finalized.finalized).toBe(true);
    expect(mocks.saveAiHistoryEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "warning",
        error: expect.stringContaining("Projektová vazba: 0/1"),
      }),
    );
  });
});
