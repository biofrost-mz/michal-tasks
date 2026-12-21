import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  deleteProjectDB,
  formatDbError,
  insertProject,
  normalizeProject,
  toProjectUpdatePayload,
  updateProjectDB,
  updateProjectPositions,
} from "./projectService.js";

const mockInsert = vi.fn();
const mockUpdate = vi.fn();
const mockEq = vi.fn();
const mockDelete = vi.fn();

vi.mock("../supabase.js", () => ({
  supabase: {
    from: vi.fn(() => ({
      insert: mockInsert,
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

  it("propustí updated_at a vynechá undefined hodnoty", () => {
    expect(toProjectUpdatePayload({
      name: undefined,
      description: undefined,
      status: "deleted",
      position: undefined,
      updatedAt: undefined,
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

describe("formatDbError & normalizeProject", () => {
  it("formatDbError skládá části chyby nebo vrátí fallback", () => {
    expect(formatDbError(null)).toBe("Databázová operace selhala");
    expect(formatDbError({}, "Custom fallback")).toBe("Custom fallback");
    expect(
      formatDbError({ message: "fail", details: "det", hint: "hint", code: "42501" }),
    ).toBe("fail · det · hint · 42501");
  });

  it("normalizeProject extrahuje barvu z popisu a doplňuje výchozí hodnoty", () => {
    const p = normalizeProject(
      {
        id: "p1",
        name: "Web",
        description: "Nový web [color:#0f766e]",
        created_at: "2026-06-01T10:00:00Z",
        updated_at: "2026-06-02T10:00:00Z",
      },
      2,
    );

    expect(p.color).toBe("#0f766e");
    expect(p.description).toBe("Nový web");
    expect(p.status).toBe("active");
    expect(p.tags).toEqual([]);
    expect(p.position).toBe(3000);
    expect(p.createdAt).toBe(new Date("2026-06-01T10:00:00Z").getTime());
    expect(p.updatedAt).toBe(new Date("2026-06-02T10:00:00Z").getTime());

    const plain = normalizeProject({ id: "p2", name: "Bez barvy", position: 500 });
    expect(plain.color).toBeNull();
    expect(plain.description).toBe("");
    expect(plain.position).toBe(500);
  });
});

describe("insertProject & updateProjectPositions errors", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mockInsert.mockReset();
    mockUpdate.mockReset();
    mockEq.mockReset();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("insertProject uloží projekt a opakuje dočasné DB chyby (40001)", async () => {
    mockInsert
      .mockResolvedValueOnce({ error: { code: "40001", message: "serialization failure" } })
      .mockResolvedValueOnce({ error: null });

    const promise = insertProject(
      { id: "p1", name: "Projekt", description: "", status: "active", position: 1000 },
      "u1",
      "ws1",
    );
    await vi.runAllTimersAsync();
    await expect(promise).resolves.toBeUndefined();

    expect(mockInsert).toHaveBeenCalledTimes(2);
    expect(mockInsert).toHaveBeenLastCalledWith({
      id: "p1",
      owner: "u1",
      workspace_id: "ws1",
      created_by: "u1",
      name: "Projekt",
      description: "",
      status: "active",
      position: 1000,
      icon: null,
    });
  });

  it("insertProject vyhodí formátovanou chybu při neopakovateľné chybě", async () => {
    mockInsert.mockResolvedValueOnce({ error: { code: "42501", message: "permission denied" } });

    await expect(
      insertProject({ id: "p2", name: "Fail", description: "", status: "active", position: 1000 }, "u1", "ws1"),
    ).rejects.toThrow("permission denied · 42501");
    expect(mockInsert).toHaveBeenCalledTimes(1);
  });

  it("updateProjectPositions filtruje podle workspace_id pokud je předáno a propaguje první chybu", async () => {
    mockUpdate.mockReturnValueOnce({ eq: mockEq });
    mockEq.mockReturnValueOnce({ eq: mockEq }).mockResolvedValueOnce({ error: null });
    await updateProjectPositions([{ id: "p-ws", position: 300 }], "ws-1");
    expect(mockEq).toHaveBeenNthCalledWith(1, "id", "p-ws");
    expect(mockEq).toHaveBeenNthCalledWith(2, "workspace_id", "ws-1");

    mockEq.mockReset();
    const err = { code: "500", message: "update failed" };
    mockUpdate.mockReturnValueOnce({ eq: mockEq }).mockReturnValueOnce({ eq: mockEq });
    mockEq.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: err });

    await expect(
      updateProjectPositions([
        { id: "p1", position: 100 },
        { id: "p2", position: 200 },
      ]),
    ).rejects.toEqual(err);
  });
});
