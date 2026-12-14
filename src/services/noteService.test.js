import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  deleteNoteDB,
  insertNote,
  normalizeNote,
  toNoteUpdatePayload,
  updateNoteDB,
  upsertNoteDB,
} from "./noteService.js";

const mockInsert = vi.fn();
const mockUpsert = vi.fn();
const mockUpdate = vi.fn();
const mockDelete = vi.fn();
const mockSelect = vi.fn();
const mockEq = vi.fn();

vi.mock("../supabase.js", () => ({
  supabase: {
    from: vi.fn(() => ({
      insert: mockInsert,
      upsert: mockUpsert,
      update: mockUpdate,
      delete: mockDelete,
    })),
  },
}));

describe("normalizeNote", () => {
  it("mapuje plný DB řádek na frontend objekt", () => {
    const raw = {
      id: "note-1",
      title: "Poradu ke Q3",
      content: "Obsah poznámky",
      primary_project_id: "proj-1",
      primary_task_id: "task-1",
      extra_project_ids: ["proj-2"],
      extra_task_ids: ["task-2"],
      pinned: true,
      status: "active",
      icon: "📝",
      archived: false,
      tags: ["tag-a"],
      created_at: "2026-06-01T10:00:00Z",
      updated_at: "2026-06-05T12:00:00Z",
    };

    const note = normalizeNote(raw);

    expect(note.id).toBe("note-1");
    expect(note.title).toBe("Poradu ke Q3");
    expect(note.content).toBe("Obsah poznámky");
    expect(note.primaryProjectId).toBe("proj-1");
    expect(note.primaryTaskId).toBe("task-1");
    expect(note.extraProjectIds).toEqual(["proj-2"]);
    expect(note.extraTaskIds).toEqual(["task-2"]);
    expect(note.pinned).toBe(true);
    expect(note.status).toBe("active");
    expect(note.icon).toBe("📝");
    expect(note.archived).toBe(false);
    expect(note.tags).toEqual(["tag-a"]);
    expect(note.workspaceId).toBeNull();
    expect(typeof note.createdAt).toBe("number");
    expect(typeof note.updatedAt).toBe("number");
  });

  it("doplňuje výchozí hodnoty pro chybějící pole", () => {
    const note = normalizeNote({ id: "note-2" });

    expect(note.title).toBe("");
    expect(note.content).toBe("");
    expect(note.primaryProjectId).toBeNull();
    expect(note.primaryTaskId).toBeNull();
    expect(note.extraProjectIds).toEqual([]);
    expect(note.extraTaskIds).toEqual([]);
    expect(note.pinned).toBe(false);
    expect(note.status).toBe("draft");
    expect(note.icon).toBeNull();
    expect(note.archived).toBe(false);
    expect(note.tags).toEqual([]);
  });

  it("pinned a archived jsou vždy boolean", () => {
    const note = normalizeNote({ id: "n", pinned: 1, archived: 0 });

    expect(note.pinned).toBe(true);
    expect(note.archived).toBe(false);
  });

  it("createdAt a updatedAt jsou timestamps", () => {
    const note = normalizeNote({ id: "note-3", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-06-01T00:00:00Z" });

    expect(note.createdAt).toBe(new Date("2026-01-01T00:00:00Z").getTime());
    expect(note.updatedAt).toBe(new Date("2026-06-01T00:00:00Z").getTime());
  });

  it("createdAt fallback na aktuální čas pokud chybí", () => {
    const before = Date.now();
    const note = normalizeNote({ id: "note-4" });
    const after = Date.now();

    expect(note.createdAt).toBeGreaterThanOrEqual(before);
    expect(note.createdAt).toBeLessThanOrEqual(after);
  });
});

describe("toNoteUpdatePayload", () => {
  it("mapuje frontend vazby na DB sloupce", () => {
    expect(toNoteUpdatePayload({
      title: "Nový název",
      primaryProjectId: "proj-1",
      primaryTaskId: null,
      extraProjectIds: ["proj-2"],
      extraTaskIds: [],
      updatedAt: "2026-07-01T09:00:00Z",
      createdAt: 123,
      workspaceId: "ws-1",
    })).toEqual({
      title: "Nový název",
      primary_project_id: "proj-1",
      primary_task_id: null,
      extra_project_ids: ["proj-2"],
      extra_task_ids: [],
      updated_at: "2026-07-01T09:00:00Z",
    });
  });

  it("propustí existující DB názvy kvůli současným voláním z aplikace", () => {
    expect(toNoteUpdatePayload({
      status: "deleted",
      updated_at: "2026-07-01T09:00:00Z",
      primary_project_id: null,
      title: undefined,
    })).toEqual({
      status: "deleted",
      updated_at: "2026-07-01T09:00:00Z",
      primary_project_id: null,
    });
  });
});

describe("noteService DB persistence (Sprint 02B.1)", () => {
  beforeEach(() => {
    mockInsert.mockReset();
    mockUpsert.mockReset();
    mockUpdate.mockReset();
    mockDelete.mockReset();
    mockSelect.mockReset();
    mockEq.mockReset();
  });

  it("insertNote vyžaduje workspaceId a ověřuje vložený řádek přes .select('id')", async () => {
    await expect(
      insertNote({ id: "n1", title: "Test", content: "" }, "user-1", null),
    ).rejects.toMatchObject({ code: "MISSING_WORKSPACE" });

    mockInsert.mockReturnValueOnce({ select: mockSelect });
    mockSelect.mockResolvedValueOnce({ data: [{ id: "n1" }], error: null });
    await expect(insertNote({ id: "n1", title: "Test", content: "Ahoj" }, "user-1", "ws-1")).resolves.toEqual({ id: "n1" });

    mockInsert.mockReturnValueOnce({ select: mockSelect });
    mockSelect.mockResolvedValueOnce({ data: [], error: null });
    await expect(insertNote({ id: "n2", title: "Test", content: "" }, "user-1", "ws-1")).rejects.toMatchObject({
      code: "NOTE_NOT_INSERTED",
    });

    mockInsert.mockReturnValueOnce({ select: mockSelect });
    mockSelect.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "RLS denied" } });
    await expect(insertNote({ id: "n3", title: "Test", content: "" }, "user-1", "ws-1")).rejects.toMatchObject({
      code: "42501",
    });
  });

  it("upsertNoteDB ověřuje uložený řádek přes onConflict: 'id' a .select('id')", async () => {
    mockUpsert.mockReturnValueOnce({ select: mockSelect });
    mockSelect.mockResolvedValueOnce({ data: [{ id: "n1" }], error: null });

    await expect(
      upsertNoteDB({ id: "n1", title: "Opakovaná", content: "Text" }, "user-1", "ws-1"),
    ).resolves.toEqual({ id: "n1" });
    expect(mockUpsert).toHaveBeenCalledWith(
      expect.objectContaining({ id: "n1", workspace_id: "ws-1", title: "Opakovaná" }),
      { onConflict: "id" },
    );

    mockUpsert.mockReturnValueOnce({ select: mockSelect });
    mockSelect.mockResolvedValueOnce({ data: [], error: null });
    await expect(
      upsertNoteDB({ id: "n1", title: "Selže", content: "" }, "user-1", "ws-1"),
    ).rejects.toMatchObject({ code: "NOTE_NOT_UPDATED" });
  });

  it("updateNoteDB kontroluje 0 aktualizovaných řádků i DB chybu", async () => {
    mockUpdate.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockReturnValueOnce({ select: mockSelect });
    mockSelect.mockResolvedValueOnce({ data: [{ id: "n1" }], error: null });
    await expect(updateNoteDB("n1", { title: "Upraveno" })).resolves.toEqual({ id: "n1" });

    mockUpdate.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockReturnValueOnce({ select: mockSelect });
    mockSelect.mockResolvedValueOnce({ data: [], error: null });
    await expect(updateNoteDB("n1", { title: "Upraveno" })).rejects.toMatchObject({ code: "NOTE_NOT_UPDATED" });
  });

  it("deleteNoteDB rozliší smazaný řádek, 0 zasažených řádků (RLS USING) i DB chybu", async () => {
    mockDelete.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockReturnValueOnce({ select: mockSelect });
    mockSelect.mockResolvedValueOnce({ data: [{ id: "n1" }], error: null });
    await expect(deleteNoteDB("n1")).resolves.toEqual({ id: "n1" });

    mockDelete.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockReturnValueOnce({ select: mockSelect });
    mockSelect.mockResolvedValueOnce({ data: [], error: null });
    await expect(deleteNoteDB("n1")).rejects.toMatchObject({ code: "NOTE_NOT_DELETED" });

    mockDelete.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockReturnValueOnce({ select: mockSelect });
    mockSelect.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "permission denied" } });
    await expect(deleteNoteDB("n1")).rejects.toMatchObject({ code: "42501" });
  });
});
