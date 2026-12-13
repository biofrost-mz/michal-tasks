import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  insertQuickTodo,
  toQuickTodoUpdatePayload,
  updateQuickTodoDB,
} from "./quickTodoService.js";

const mockInsert = vi.fn();
const mockUpdate = vi.fn();
const mockEq = vi.fn();
const mockSelect = vi.fn();

vi.mock("../supabase.js", () => ({
  supabase: {
    from: vi.fn(() => ({
      insert: mockInsert,
      update: mockUpdate,
    })),
  },
}));

describe("toQuickTodoUpdatePayload", () => {
  it("mapuje frontend pole na DB sloupce", () => {
    expect(toQuickTodoUpdatePayload({
      text: "Nový název",
      done: false,
      priority: "high",
      dueDate: "2026-07-10",
      tags: ["prace"],
      description: "Detail",
    })).toEqual({
      text: "Nový název",
      done: false,
      priority: "high",
      due_date: "2026-07-10",
      tags: ["prace"],
      description: "Detail",
    });
  });

  it("nepropouští neznámá frontend/UI pole do Supabase update", () => {
    expect(toQuickTodoUpdatePayload({
      text: "Název",
      dueDate: null,
      due_date: "nesmí projít",
      createdAt: 123,
      unknown: true,
    })).toEqual({
      text: "Název",
      due_date: null,
    });
  });
});

describe("insertQuickTodo & updateQuickTodoDB (Sprint 02B.2)", () => {
  beforeEach(() => {
    mockInsert.mockReset();
    mockUpdate.mockReset();
    mockEq.mockReset();
    mockSelect.mockReset();
  });

  it("insertQuickTodo vyžaduje workspaceId a ověří vložený řádek", async () => {
    await expect(
      insertQuickTodo({ id: "qt-1", text: "Test" }, "user-1", null),
    ).rejects.toMatchObject({ code: "MISSING_WORKSPACE" });

    mockInsert.mockReturnValueOnce({ select: mockSelect });
    mockSelect.mockResolvedValueOnce({ data: [{ id: "qt-1" }], error: null });
    await expect(
      insertQuickTodo({ id: "qt-1", text: "Test" }, "user-1", "ws-1"),
    ).resolves.toEqual({ id: "qt-1" });

    mockInsert.mockReturnValueOnce({ select: mockSelect });
    mockSelect.mockResolvedValueOnce({ data: [], error: null });
    await expect(
      insertQuickTodo({ id: "qt-2", text: "Test" }, "user-1", "ws-1"),
    ).rejects.toMatchObject({ code: "QUICK_TODO_NOT_INSERTED" });
  });

  it("updateQuickTodoDB volá .select('id') a hlásí chybu při 0 aktualizovaných řádcích", async () => {
    mockUpdate.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockReturnValueOnce({ select: mockSelect });
    mockSelect.mockResolvedValueOnce({ data: [{ id: "qt-1" }], error: null });

    await expect(
      updateQuickTodoDB("qt-1", { text: "Přejmenováno", dueDate: "2026-07-10" }),
    ).resolves.toEqual({ id: "qt-1" });

    expect(mockUpdate).toHaveBeenCalledWith({ text: "Přejmenováno", due_date: "2026-07-10" });
    expect(mockEq).toHaveBeenCalledWith("id", "qt-1");
    expect(mockSelect).toHaveBeenCalledWith("id");

    mockUpdate.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockReturnValueOnce({ select: mockSelect });
    mockSelect.mockResolvedValueOnce({ data: [], error: null });
    await expect(
      updateQuickTodoDB("qt-missing", { done: true }),
    ).rejects.toMatchObject({ code: "QUICK_TODO_NOT_UPDATED" });
  });
});
