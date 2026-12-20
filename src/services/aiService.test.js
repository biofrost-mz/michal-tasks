import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
}));

vi.mock("../supabase.js", () => ({
  supabase: {
    functions: {
      invoke: mocks.invoke,
    },
  },
}));

import {
  buildAiConsoleBody,
  getAiConsoleAction,
  invokeAiDailyPlan,
  invokeAiFunction,
  invokeAiProjectPlanner,
  invokeAiTaskAssist,
  invokeProjectChat,
  invokeTaskOptimize,
  runAiConsoleAction,
} from "./aiService.js";

describe("getAiConsoleAction", () => {
  it("falls back to draft task action for unknown ids", () => {
    const action = getAiConsoleAction("unknown-action");

    expect(action.id).toBe("draft_task");
    expect(action.functionName).toBe("ai-task-assist");
  });
});

describe("buildAiConsoleBody", () => {
  it("builds draft task request body", () => {
    const body = buildAiConsoleBody("draft_task", "Zavolat klientovi zítra", {
      availableTags: ["prace"],
      availableProjects: ["Klienti"],
    });

    expect(body.action).toBe("draft_task");
    expect(body.text).toBe("Zavolat klientovi zítra");
    expect(body.availableTags).toEqual(["prace"]);
    expect(body.availableProjects).toEqual(["Klienti"]);
    expect(body.todayDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("builds note request body", () => {
    const body = buildAiConsoleBody("note_summary", "Poznámka k poradě", {
      workspaceId: "workspace-1",
    });

    expect(body.action).toBe("note_summary");
    expect(body.note.title).toBe("Testovací poznámka");
    expect(body.note.content).toBe("Poznámka k poradě");
    expect(body.workspaceId).toBe("workspace-1");
  });

  it("builds project planner request body", () => {
    const body = buildAiConsoleBody("project_planner", "Vytvořit nový web", {
      availableTags: ["web", "design"],
    });

    expect(body).toEqual({
      userPrompt: "Vytvořit nový web",
      availableTags: ["web", "design"],
    });
  });

  it("builds task action request body", () => {
    const body = buildAiConsoleBody("priority", "Vyřešit kritický bug v AI", {
      workspaceId: "workspace-1",
      availableTags: ["ai"],
    });

    expect(body.action).toBe("priority");
    expect(body.task.title).toBe("Vyřešit kritický bug v AI");
    expect(body.task.description).toBe("Vyřešit kritický bug v AI");
    expect(body.availableTags).toEqual(["ai"]);
    expect(body.workspaceId).toBe("workspace-1");
  });

  it("použije výchozí text pro prázdný vstup a ořízne title na 90 znaků", () => {
    const emptyBody = buildAiConsoleBody("subtasks", "   ");
    expect(emptyBody.task.description).toBe("Připravit testovací úkol v aplikaci Zentero");

    const longBody = buildAiConsoleBody("tags", "a".repeat(120));
    expect(longBody.task.title.length).toBe(90);
    expect(longBody.task.description.length).toBe(120);
  });
});

describe("aiService invocations & runAiConsoleAction", () => {
  beforeEach(() => {
    mocks.invoke.mockReset();
  });

  it("runAiConsoleAction parsuje JSON string, ignoruje nevalidní JSON a zvládá objekt/prázdný výsledek", async () => {
    mocks.invoke.mockResolvedValueOnce({
      data: { result: '  {"priority":"high"}  ', meta: { model: "gemini" } },
      error: null,
    });
    const ok = await runAiConsoleAction("priority", "Test");
    expect(mocks.invoke).toHaveBeenCalledWith("ai-task-assist", { body: ok.body });
    expect(ok.parsedResult).toEqual({ priority: "high" });
    expect(ok.meta).toEqual({ model: "gemini" });
    expect(typeof ok.durationMs).toBe("number");

    mocks.invoke.mockResolvedValueOnce({
      data: { result: "not-json" },
      error: null,
    });
    const plain = await runAiConsoleAction("description", "Test");
    expect(plain.parsedResult).toBe("not-json");

    mocks.invoke.mockResolvedValueOnce({
      data: { result: { tasks: [1, 2] } },
      error: null,
    });
    const obj = await runAiConsoleAction("project_planner", "Web");
    expect(obj.parsedResult).toEqual({ tasks: [1, 2] });
    expect(mocks.invoke).toHaveBeenLastCalledWith("ai-project-planner", { body: obj.body });

    mocks.invoke.mockResolvedValueOnce({
      data: { result: "   " },
      error: null,
    });
    const blank = await runAiConsoleAction("tags", "Test");
    expect(blank.parsedResult).toBe("");
  });

  it("invoke* wrappery volají správné Edge funkce", async () => {
    mocks.invoke.mockResolvedValue({ data: { ok: true }, error: null });

    await invokeAiTaskAssist({ a: 1 });
    await invokeTaskOptimize({ b: 2 });
    await invokeProjectChat({ c: 3 });
    await invokeAiProjectPlanner({ d: 4 });
    await invokeAiDailyPlan({ e: 5 });
    await invokeAiFunction("custom-fn", { body: { f: 6 } });

    expect(mocks.invoke.mock.calls).toEqual([
      ["ai-task-assist", { body: { a: 1 } }],
      ["gemini-task-optimize", { body: { b: 2 } }],
      ["gemini-project-chat", { body: { c: 3 } }],
      ["ai-project-planner", { body: { d: 4 } }],
      ["ai-daily-plan", { body: { e: 5 } }],
      ["custom-fn", { body: { f: 6 } }],
    ]);
  });
});
