import { describe, expect, it, vi } from "vitest";
import { toProjectUpdatePayload, updateProjectPositions, updateProjectDB, deleteProjectDB } from "./projectService.js";

const mockUpdate = vi.fn();
const mockEq = vi.fn();
const mockDelete = vi.fn();

vi.mock("../supabase.js", () => ({
  supabase: {
    from: vi.fn(() => ({
      update: mockUpdate,
      delete: mockDelete,
    })),
  },
}));

describe("toProjectUpdatePayload", () => {
  it("propouští jen DB pole projektu a mapuje updatedAt", () => {
    expect(toProjectUpdatePayload({
      name: "Nový projekt",
      description: "Popis",
      status: "active",
      position: 2000,
      updatedAt: "2026-07-01T09:00:00Z",
      color: "#123456",
      createdAt: 123,
    })).toEqual({
      name: "Nový projekt",
      description: "Popis",
      status: "active",
      position: 2000,
      updated_at: "2026-07-01T09:00:00Z",
    });
  });

  it("propustí updated_at kvůli současným voláním z aplikace", () => {
    expect(toProjectUpdatePayload({
      status: "deleted",
      updated_at: "2026-07-01T09:00:00Z",
    })).toEqual({
      status: "deleted",
      updated_at: "2026-07-01T09:00:00Z",
    });
  });
});

describe("updateProjectPositions", () => {
  it("uloží pozice projektů přes DB position payload", async () => {
    mockUpdate
      .mockReturnValueOnce({ eq: mockEq })
      .mockReturnValueOnce({ eq: mockEq });
    mockEq
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: null });

    await updateProjectPositions([
      { id: "project-1", position: 1000, color: "#123456" },
      { id: "project-2", position: 2000, updatedAt: 123 },
    ]);

    expect(mockUpdate).toHaveBeenNthCalledWith(1, { position: 1000 });
    expect(mockUpdate).toHaveBeenNthCalledWith(2, { position: 2000 });
    expect(mockEq).toHaveBeenNthCalledWith(1, "id", "project-1");
    expect(mockEq).toHaveBeenNthCalledWith(2, "id", "project-2");
  });
});

describe("project persistence in a workspace", () => {
  function query(result) {
    const chain = {
      eq: vi.fn(() => chain),
      select: vi.fn(() => chain),
      single: vi.fn(async () => result),
    };
    return chain;
  }

  it("limits the update to the active workspace and verifies the row", async () => {
    const chain = query({ data: { id: "p1" }, error: null });
    mockUpdate.mockReturnValueOnce(chain);
    await updateProjectDB("p1", { status: "deleted" }, "ws-a");
    expect(chain.eq.mock.calls).toEqual([["id", "p1"], ["workspace_id", "ws-a"]]);
    expect(chain.select).toHaveBeenCalledWith("id");
  });

  it("rejects a deletion that RLS did not confirm without unlinking tasks", async () => {
    const chain = query({ data: null, error: null });
    mockDelete.mockReturnValueOnce(chain);
    const updatesBefore = mockUpdate.mock.calls.length;
    await expect(deleteProjectDB("p1", "ws-b")).rejects.toThrow("Smazání projektu nebylo potvrzeno");
    expect(chain.eq.mock.calls).toEqual([["id", "p1"], ["workspace_id", "ws-b"], ["status", "deleted"]]);
    expect(mockUpdate.mock.calls.length).toBe(updatesBefore);
  });

  it("will not mutate a project without an active workspace", async () => {
    await expect(updateProjectDB("p1", { status: "deleted" }, null)).rejects.toThrow("Chybí pracovní prostor");
    await expect(deleteProjectDB("p1", null)).rejects.toThrow("Chybí pracovní prostor");
  });
});
