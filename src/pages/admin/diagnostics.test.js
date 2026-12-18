import { describe, expect, it } from "vitest";
import { buildDiagnostics, sanitizeRemoteLogs, summarizeAiCalls } from "./diagnostics.js";

const PROMPT = "Tajné AI zadání o rozvodu a dluzích";
const ANSWER = "Odpověď AI s osobními údaji";

const input = {
  exportedAt: "2026-12-18T20:00:00.000Z",
  appVersion: "9.9.9",
  workspaceId: "ws-1",
  dbLatency: 120,
  tasks: [
    { id: "t1", title: "Úkol s citlivým názvem", description: PROMPT, status: "done" },
    { id: "t2", title: "Druhý", status: "todo" },
    { id: "t3", title: "Smazaný", status: "deleted" },
  ],
  projects: [{ id: "p1", name: "Projekt X", status: "archived" }],
  notes: [{ id: "n1", title: "Deník", content: "Ahoj ✓" }],
  attachments: [{ id: "a1", name: "smlouva.pdf", size: 2048 }],
  quickTodos: [{ id: "q1", text: "Koupit léky", done: false }],
  trash: { tasks: [{ id: "x" }], notes: [] },
  aiHistory: [
    { functionName: "ai-task-assist", status: "success", durationMs: 1000, summary: ANSWER, metadata: { inputPreview: PROMPT, inputLength: 40 } },
    { functionName: "ai-task-assist", status: "error", durationMs: 3000, error: `Chyba pro zadání: ${PROMPT}` },
    { action: "ai-daily-plan", status: "success" },
  ],
  errorLogs: [{ timestamp: "t", type: "unhandled_error", message: "fetch ?token_hash=abc123 selhal", stack: "Bearer abcdefghijklmnopqr", url: "https://x.cz/?invite=pozv#tasks" }],
};

describe("export diagnostiky", () => {
  it("neobsahuje obsah AI zadání ani názvy a texty", () => {
    const json = JSON.stringify(buildDiagnostics(input));
    for (const secret of [PROMPT, ANSWER, "citlivým", "Projekt X", "Deník", "Ahoj", "smlouva", "Koupit léky", "abc123", "abcdefghijklmnopqr", "pozv"]) {
      expect(json).not.toContain(secret);
    }
  });

  it("počty odpovídají datům", () => {
    const d = buildDiagnostics(input);
    expect(d.counts).toMatchObject({ tasks: 2, tasksDone: 1, projects: 1, projectsArchived: 1, notes: 1, noteTextBytes: 8, attachments: 1, attachmentBytes: 2048, quickTodos: 1, quickTodosOpen: 1, trash: { tasks: 1, projects: 0, notes: 0 } });
    expect(d.errorLogs[0].url).toBe("https://x.cz/#tasks"); // stránka zůstane, pozvánka zmizí
  });

  it("AI jen počty", () => {
    expect(summarizeAiCalls(input.aiHistory)).toEqual({
      calls: 3,
      byFunction: { "ai-task-assist": { success: 1, warning: 0, error: 1, other: 0 }, "ai-daily-plan": { success: 1, warning: 0, error: 0, other: 0 } },
      averageMs: 2000,
    });
  });

  it("produkční logy bez tokenů", () => {
    const out = JSON.stringify(sanitizeRemoteLogs([{ id: 1, created_at: "c", message: "code=999xyz", url: "https://x.cz/#access_token=eyJabcdefgh.eyJabcdefgh.abcdefgh", metadata: { inputPreview: PROMPT } }]));
    expect(out).not.toMatch(/999xyz|eyJabcdefgh|Tajné/);
  });
});
