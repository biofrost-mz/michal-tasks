import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const query = {};
  query.insert = vi.fn(() => query);
  query.update = vi.fn(() => query);
  query.delete = vi.fn(() => query);
  query.eq = vi.fn(() => query);
  query.select = vi.fn(() => query);
  query.single = vi.fn();
  return {
    query,
    from: vi.fn(() => query),
    rpc: vi.fn(),
  };
});

vi.mock("../supabase.js", () => ({
  supabase: {
    from: mocks.from,
    rpc: mocks.rpc,
  },
}));

import {
  changeTagTransaction,
  deleteTagDB,
  insertTag,
  insertTags,
  normalizeTag,
  setTaskTag,
  toTagUpdatePayload,
  updateTagDB,
} from "./tagService.js";

describe("normalizeTag", () => {
  it("normalizuje plný DB řádek štítku", () => {
    const tag = normalizeTag({
      id: "tag-1",
      name: "Práce",
      color: "#0f766e",
      created_at: "2026-06-01T10:00:00Z",
      updated_at: "2026-06-02T12:00:00Z",
    });

    expect(tag).toEqual({
      id: "tag-1",
      name: "Práce",
      color: "#0f766e",
      createdAt: new Date("2026-06-01T10:00:00Z").getTime(),
      updatedAt: new Date("2026-06-02T12:00:00Z").getTime(),
    });
  });

  it("doplňuje výchozí barvu a timestamp pokud chybí", () => {
    const before = Date.now();
    const tag = normalizeTag({ id: "tag-2", name: "Inbox" });
    const after = Date.now();

    expect(tag.color).toBe("#6366f1");
    expect(tag.createdAt).toBeGreaterThanOrEqual(before);
    expect(tag.createdAt).toBeLessThanOrEqual(after);
    expect(tag.updatedAt).toBe(tag.createdAt);
  });
});

describe("toTagUpdatePayload", () => {
  it("propouští jen DB pole tagu a mapuje updatedAt", () => {
    expect(toTagUpdatePayload({
      name: "Práce",
      color: "#0f766e",
      updatedAt: "2026-07-01T09:00:00Z",
      createdAt: 123,
      workspaceId: "ws-1",
    })).toEqual({
      name: "Práce",
      color: "#0f766e",
      updated_at: "2026-07-01T09:00:00Z",
    });
  });

  it("propustí updated_at kvůli současným voláním z aplikace", () => {
    expect(toTagUpdatePayload({
      name: "Osobní",
      updated_at: "2026-07-01T09:00:00Z",
    })).toEqual({
      name: "Osobní",
      updated_at: "2026-07-01T09:00:00Z",
    });
  });

  it("zvládne prázdný nebo null vstup bez chyby", () => {
    expect(toTagUpdatePayload()).toEqual({});
    expect(toTagUpdatePayload(null)).toEqual({});
  });
});

describe("tagService DB operations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.query.insert.mockImplementation(() => mocks.query);
    mocks.query.update.mockImplementation(() => mocks.query);
    mocks.query.delete.mockImplementation(() => mocks.query);
    mocks.query.eq.mockImplementation(() => mocks.query);
    mocks.query.select.mockImplementation(() => mocks.query);
  });

  it("insertTag a insertTags vloží řádky včetně owner, created_by a workspace_id", async () => {
    mocks.query.insert.mockResolvedValueOnce({ error: null });

    await insertTag({ id: "t1", name: "Bug", color: "#ef4444" }, "user-1", "ws-1");

    expect(mocks.from).toHaveBeenCalledWith("tags");
    expect(mocks.query.insert).toHaveBeenCalledWith([
      {
        id: "t1",
        owner: "user-1",
        workspace_id: "ws-1",
        created_by: "user-1",
        name: "Bug",
        color: "#ef4444",
      },
    ]);

    mocks.query.insert.mockResolvedValueOnce({ error: { code: "23505", message: "duplicate" } });
    await expect(insertTags([{ id: "t2", name: "Dup", color: "#000" }], "user-1", "ws-1"))
      .rejects.toEqual({ code: "23505", message: "duplicate" });
  });

  it("updateTagDB filtruje podle id i workspace_id a ověří vrácené id", async () => {
    mocks.query.single.mockResolvedValueOnce({ data: { id: "t1" }, error: null });

    await updateTagDB("t1", { name: "Nový", workspaceId: "ws-evil" }, "ws-1");

    expect(mocks.from).toHaveBeenCalledWith("tags");
    expect(mocks.query.update).toHaveBeenCalledWith({ name: "Nový" });
    expect(mocks.query.eq).toHaveBeenNthCalledWith(1, "id", "t1");
    expect(mocks.query.eq).toHaveBeenNthCalledWith(2, "workspace_id", "ws-1");
    expect(mocks.query.select).toHaveBeenCalledWith("id");
  });

  it("updateTagDB a deleteTagDB vyhodí chybu při DB erroru nebo chybějícím id", async () => {
    mocks.query.single.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "RLS denied" } });
    await expect(updateTagDB("t1", { color: "#fff" }, "ws-1"))
      .rejects.toEqual({ code: "42501", message: "RLS denied" });

    mocks.query.single.mockResolvedValueOnce({ data: {}, error: null });
    await expect(deleteTagDB("t1", "ws-1")).rejects.toThrow("Změnu štítku nelze ověřit.");

    mocks.query.single.mockResolvedValueOnce({ data: { id: "t1" }, error: null });
    await expect(deleteTagDB("t1", "ws-1")).resolves.toBeUndefined();
    expect(mocks.query.delete).toHaveBeenCalled();
    expect(mocks.query.eq).toHaveBeenCalledWith("workspace_id", "ws-1");
  });

  it("setTaskTag připojí a odebere vazbu a ověří vrácený tag_id", async () => {
    mocks.query.single.mockResolvedValueOnce({ data: { tag_id: "tag-1" }, error: null });
    await setTaskTag("task-1", "tag-1", "user-1", true);

    expect(mocks.from).toHaveBeenCalledWith("task_tags");
    expect(mocks.query.insert).toHaveBeenCalledWith({
      owner: "user-1",
      task_id: "task-1",
      tag_id: "tag-1",
    });

    mocks.query.single.mockResolvedValueOnce({ data: { tag_id: "tag-1" }, error: null });
    await setTaskTag("task-1", "tag-1", "user-1", false);
    expect(mocks.query.delete).toHaveBeenCalled();
    expect(mocks.query.eq).toHaveBeenCalledWith("task_id", "task-1");
    expect(mocks.query.eq).toHaveBeenCalledWith("tag_id", "tag-1");

    mocks.query.single.mockResolvedValueOnce({ data: { tag_id: "other" }, error: null });
    await expect(setTaskTag("task-1", "tag-1", "user-1", true))
      .rejects.toThrow("Přiřazení nelze ověřit.");

    mocks.query.single.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "denied" } });
    await expect(setTaskTag("task-1", "tag-1", "user-1", false))
      .rejects.toEqual({ code: "42501", message: "denied" });
  });

  it("changeTagTransaction volá RPC tag_studio_change a validuje odpověď", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { id: "t1", taskIds: ["a", "b"] }, error: null });

    const res = await changeTagTransaction({
      workspaceId: "ws-1",
      action: "merge",
      id: "t1",
      targetId: "t2",
      snapshot: { name: "Starý" },
    });

    expect(res).toEqual({ id: "t1", taskIds: ["a", "b"] });
    expect(mocks.rpc).toHaveBeenCalledWith("tag_studio_change", {
      p_workspace_id: "ws-1",
      p_action: "merge",
      p_tag_id: "t1",
      p_target_id: "t2",
      p_snapshot: { name: "Starý" },
    });

    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: "rpc fail" } });
    await expect(changeTagTransaction({ workspaceId: "ws-1", action: "delete", id: "t1" }))
      .rejects.toEqual({ message: "rpc fail" });

    mocks.rpc.mockResolvedValueOnce({ data: { id: "wrong", taskIds: [] }, error: null });
    await expect(changeTagTransaction({ workspaceId: "ws-1", action: "delete", id: "t1" }))
      .rejects.toThrow("Změnu štítku se nepodařilo ověřit.");

    mocks.rpc.mockResolvedValueOnce({ data: { id: "t1", taskIds: "invalid" }, error: null });
    await expect(changeTagTransaction({ workspaceId: "ws-1", action: "delete", id: "t1" }))
      .rejects.toThrow("Změnu štítku se nepodařilo ověřit.");
  });
});
