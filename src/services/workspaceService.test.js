import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  acceptWorkspaceInvite,
  checkOpenAssignments,
  createWorkspace,
  ensurePersonalWorkspace,
  fetchMembers,
  fetchWorkspaceInvites,
  fetchWorkspaces,
  generateWorkspaceInviteLink,
  leaveWorkspace,
  normalizeWorkspace,
  removeWorkspaceMember,
  renameWorkspace,
  revokeWorkspaceInvite,
  seedIfEmpty,
  sid,
  updateMemberRole,
  updateWorkspaceIdentity,
} from "./workspaceService.js";

const mocks = vi.hoisted(() => {
  const query = {};
  query.single = vi.fn(() => ({ data: { user_id: "user-2" }, error: null }));
  query.select = vi.fn(() => query);
  query.update = vi.fn(() => query);
  query.insert = vi.fn(() => query);
  query.delete = vi.fn(() => query);
  query.eq = vi.fn(() => query);
  query.neq = vi.fn(() => query);
  query.in = vi.fn(() => ({ data: [], error: null }));
  query.is = vi.fn(() => query);
  query.gt = vi.fn(() => query);
  query.order = vi.fn(() => ({ data: [], error: null }));
  query.limit = vi.fn(() => query);
  return {
    query,
    from: vi.fn(() => query),
    rpc: vi.fn(),
    uuid4: vi.fn(() => "11111111-2222-3333-4444-555555555555"),
  };
});

vi.mock("../supabase.js", () => ({
  supabase: {
    from: mocks.from,
    rpc: mocks.rpc,
  },
}));

vi.mock("../utils.js", () => ({
  uuid4: mocks.uuid4,
}));

describe("workspaceService collaboration writes", () => {
  beforeEach(() => {
    Object.values(mocks.query).forEach((fn) => fn.mockClear());
    mocks.from.mockClear();
    mocks.rpc.mockReset();
    mocks.uuid4.mockClear();
  });

  it("zastaví změnu oprávnění i při jediném novém úkolu", async () => {
    mocks.query.limit.mockResolvedValueOnce({ data: [{ id: "new" }] });
    await expect(checkOpenAssignments("ws-1", "u")).rejects.toThrow("otevřené úkoly");
    expect(mocks.query.eq).toHaveBeenCalledWith("workspace_id", "ws-1");
    expect(mocks.query.eq).toHaveBeenCalledWith("assignee_user_id", "u");
    expect(mocks.query.neq).toHaveBeenCalledWith("status", "done");
    expect(mocks.query.neq).toHaveBeenCalledWith("status", "deleted");
    mocks.query.limit.mockResolvedValueOnce({ data: [] });
    await expect(checkOpenAssignments("ws-1", "u")).resolves.toBeUndefined();
  });

  it("načte propadlé odkazy jen na vyžádání, bez tokenů", async () => {
    await fetchWorkspaceInvites("ws-1", true);
    expect(mocks.query.gt).not.toHaveBeenCalled();
    expect(mocks.query.select.mock.calls[0][0]).not.toMatch(/token|\*/);
    await fetchWorkspaceInvites("ws-1");
    expect(mocks.query.gt).toHaveBeenCalledWith("expires_at", expect.any(String));
  });

  it("nehlásí úspěch při zrušení odkazu bez změněného řádku", async () => {
    mocks.query.single.mockResolvedValueOnce({ error: new Error("no row") });
    await expect(revokeWorkspaceInvite("link", "ws-1")).rejects.toThrow("no row");
    expect(mocks.query.eq).toHaveBeenCalledWith("workspace_id", "ws-1");
    expect(mocks.query.is).toHaveBeenCalledWith("accepted_at", null);
    expect(mocks.query.is).toHaveBeenCalledWith("revoked_at", null);
  });

  it("přejmenuje workspace oříznutým názvem jen ownerovi", async () => {
    await renameWorkspace("ws-1", "  Tým Zentero  ", "owner");

    expect(mocks.from).toHaveBeenCalledWith("workspaces");
    expect(mocks.query.update).toHaveBeenCalledWith({ name: "Tým Zentero" });
    expect(mocks.query.eq).toHaveBeenCalledWith("id", "ws-1");
  });

  it("nepovolí přejmenování workspace adminovi ani členovi", async () => {
    await expect(renameWorkspace("ws-1", "Tým", "admin")).rejects.toThrow("Workspace může přejmenovat jen owner.");
    await expect(renameWorkspace("ws-1", "Tým", "member")).rejects.toThrow("Workspace může přejmenovat jen owner.");
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("nepovolí prázdný název workspace", async () => {
    await expect(renameWorkspace("ws-1", "   ", "owner")).rejects.toThrow("Název workspace nesmí být prázdný.");
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("uloží změnu role člena podle oprávnění volajícího", async () => {
    await updateMemberRole("ws-1", "user-2", "admin", "owner", "member");

    expect(mocks.from).toHaveBeenCalledWith("workspace_members");
    expect(mocks.query.update).toHaveBeenCalledWith({ role: "admin" });
    expect(mocks.query.eq).toHaveBeenCalledWith("workspace_id", "ws-1");
    expect(mocks.query.eq).toHaveBeenCalledWith("user_id", "user-2");

    await expect(updateMemberRole("ws-1", "user-2", "owner")).rejects.toThrow("Neplatná role člena.");
    await expect(updateMemberRole("ws-1", "user-2", "ghost")).rejects.toThrow("Neplatná role člena.");
  });

  it("nedovolí adminovi povýšit nebo měnit jiného admina", async () => {
    await expect(updateMemberRole("ws-1", "user-2", "admin", "admin", "member")).rejects.toThrow(
      "Na tuto změnu role nemáš oprávnění."
    );
    await expect(updateMemberRole("ws-1", "user-3", "viewer", "admin", "admin")).rejects.toThrow(
      "Na tuto změnu role nemáš oprávnění."
    );
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("vytvoří workspace i owner členství jednou servisní funkcí", async () => {
    const workspace = await createWorkspace("  Nový tým  ", "user-1");

    expect(workspace).toMatchObject({
      id: "11111111-2222-3333-4444-555555555555",
      name: "Nový tým",
      role: "owner",
    });
    expect(mocks.from).toHaveBeenNthCalledWith(1, "workspaces");
    expect(mocks.query.insert).toHaveBeenNthCalledWith(1, {
      id: "11111111-2222-3333-4444-555555555555",
      name: "Nový tým",
      created_by: "user-1",
    });
    expect(mocks.from).toHaveBeenNthCalledWith(2, "workspace_members");
    expect(mocks.query.insert).toHaveBeenNthCalledWith(2, {
      workspace_id: "11111111-2222-3333-4444-555555555555",
      user_id: "user-1",
      role: "owner",
    });
  });
});

describe("workspaceService invites", () => {
  beforeEach(() => {
    Object.values(mocks.query).forEach((fn) => fn.mockClear());
    mocks.from.mockClear();
    mocks.rpc.mockReset();
    mocks.uuid4.mockClear();
  });

  it("vytvoří invite přes preferované RPC", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: "server-token", error: null });

    await expect(generateWorkspaceInviteLink({
      workspaceId: "ws-1",
      role: "member",
      currentUserRole: "admin",
      userId: "user-1",
      origin: "https://tasks.example.test",
    })).resolves.toBe("https://tasks.example.test?invite=server-token");

    expect(mocks.rpc).toHaveBeenCalledWith("create_workspace_invite", {
      p_workspace_id: "ws-1",
      p_role: "member",
    });
    expect(mocks.from).not.toHaveBeenCalledWith("workspace_invites");
  });

  it("nepovolí admin invite od admina, jen od ownera", async () => {
    await expect(generateWorkspaceInviteLink({
      workspaceId: "ws-1",
      role: "admin",
      currentUserRole: "admin",
      userId: "user-1",
      origin: "https://tasks.example.test",
    })).rejects.toThrow("Admin pozvánky může vytvářet jen owner workspace.");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("odmítne vytvoření invite linku bez RPC fallbacku na plaintext", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "PGRST202", message: "could not find create_workspace_invite" },
    });

    await expect(generateWorkspaceInviteLink({
      workspaceId: "ws-1",
      role: "viewer",
      currentUserRole: "owner",
      userId: "user-1",
      origin: "https://tasks.example.test",
    })).rejects.toThrow("Vytváření pozvánek vyžaduje nasazenou RPC funkci create_workspace_invite.");

    expect(mocks.from).not.toHaveBeenCalledWith("workspace_invites");
  });

  it("přijme invite přes RPC a jasně hlásí chybějící RPC", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: "ws-accepted", error: null });
    await expect(acceptWorkspaceInvite("token-1")).resolves.toBe("ws-accepted");

    mocks.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "42883", message: "could not find accept_workspace_invite" },
    });
    await expect(acceptWorkspaceInvite("token-2")).rejects.toThrow(
      "Přijímání pozvánek vyžaduje nasazenou RPC funkci accept_workspace_invite."
    );
  });
});

describe("workspaceService seed ids", () => {
  it("vytváří platná a stabilní UUID pro každý prostor zvlášť", () => {
    const ws = "ba038d10-6814-4e30-b754-afe696dca5dc";
    const id = sid(ws, "seed-proj-test");
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(sid(ws, "seed-proj-test")).toBe(id);
    expect(sid(ws, "seed-tag-it")).not.toBe(id);
    expect(sid("ffffffff-6814-4e30-b754-afe696dca5dc", "seed-proj-test")).not.toBe(id);
  });
});

describe("workspaceService queries, members, validation & lifecycle", () => {
  beforeEach(() => {
    Object.values(mocks.query).forEach((fn) => fn.mockClear());
    mocks.from.mockClear();
    mocks.rpc.mockReset();
    mocks.uuid4.mockClear();
    mocks.query.eq.mockImplementation(() => mocks.query);
    mocks.query.insert.mockImplementation(() => mocks.query);
    mocks.query.delete.mockImplementation(() => mocks.query);
    mocks.query.in.mockImplementation(() => ({ data: [], error: null }));
    mocks.query.limit.mockImplementation(() => mocks.query);
  });

  it("normalizeWorkspace převede záznam s časovým razítkem i bez něj", () => {
    const ws = normalizeWorkspace({
      role: "owner",
      workspaces: { id: "ws-1", name: "Osobní", created_at: "2026-06-01T10:00:00Z" },
    });
    expect(ws).toEqual({
      id: "ws-1",
      name: "Osobní",
      role: "owner",
      identity: null,
      createdAt: new Date("2026-06-01T10:00:00Z").getTime(),
    });

    const before = Date.now();
    const fallback = normalizeWorkspace({ role: "member", workspaces: { id: "ws-2", name: "Tým" } });
    expect(fallback.createdAt).toBeGreaterThanOrEqual(before);
  });

  it("fetchWorkspaces vrací normalizované prostory a propaguje chybu", async () => {
    mocks.query.eq.mockResolvedValueOnce({
      data: [{ role: "admin", workspaces: { id: "ws-1", name: "Tým", created_at: null } }],
      error: null,
    });
    const list = await fetchWorkspaces("user-1");
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: "ws-1", name: "Tým", role: "admin" });

    mocks.query.eq.mockResolvedValueOnce({ data: null, error: { message: "db error" } });
    await expect(fetchWorkspaces("user-1")).rejects.toEqual({ message: "db error" });
  });

  it("fetchMembers doplní profily, přežije výpadek user_profiles a propaguje chybu členů", async () => {
    mocks.query.eq.mockResolvedValueOnce({
      data: [{ user_id: "u1", role: "owner", joined_at: "2026-01-01" }],
      error: null,
    });
    mocks.query.in.mockResolvedValueOnce({
      data: [{ id: "u1", email: "a@b.cz", display_name: "Michal" }],
    });

    await expect(fetchMembers("ws-1")).resolves.toEqual([
      { userId: "u1", role: "owner", joinedAt: "2026-01-01", email: "a@b.cz", displayName: "Michal" },
    ]);

    mocks.query.eq.mockResolvedValueOnce({
      data: [{ user_id: "u2", role: "member", joined_at: "2026-01-02" }],
      error: null,
    });
    mocks.query.in.mockRejectedValueOnce(new Error("user_profiles missing"));

    await expect(fetchMembers("ws-1")).resolves.toEqual([
      { userId: "u2", role: "member", joinedAt: "2026-01-02", email: null, displayName: null },
    ]);

    mocks.query.eq.mockResolvedValueOnce({ data: null, error: { message: "members failed" } });
    await expect(fetchMembers("ws-1")).rejects.toEqual({ message: "members failed" });
  });

  it("removeWorkspaceMember a leaveWorkspace respektují expectedRole a propagují error", async () => {
    mocks.query.single.mockResolvedValueOnce({ error: null });
    await expect(removeWorkspaceMember("ws-1", "u2", "member")).resolves.toBeUndefined();
    expect(mocks.query.eq).toHaveBeenCalledWith("role", "member");

    mocks.query.single.mockResolvedValueOnce({ error: { message: "role mismatch" } });
    await expect(removeWorkspaceMember("ws-1", "u2", "member")).rejects.toEqual({ message: "role mismatch" });

    mocks.query.eq
      .mockReturnValueOnce(mocks.query)
      .mockResolvedValueOnce({ error: null });
    await expect(leaveWorkspace("ws-1", "u2")).resolves.toBeUndefined();
  });

  it("generateWorkspaceInviteLink odmítne neplatnou roli, neoprávněnou roli a propaguje RPC chybu", async () => {
    await expect(generateWorkspaceInviteLink({
      workspaceId: "ws-1",
      role: "owner",
      currentUserRole: "owner",
      origin: "https://tasks.example.test",
    })).rejects.toThrow("Neplatná role pozvánky.");

    await expect(generateWorkspaceInviteLink({
      workspaceId: "ws-1",
      role: "member",
      currentUserRole: "member",
      origin: "https://tasks.example.test",
    })).rejects.toThrow("Nemáš oprávnění zvát členy.");

    const rpcErr = { code: "42501", message: "forbidden" };
    mocks.rpc.mockResolvedValueOnce({ data: null, error: rpcErr });
    await expect(generateWorkspaceInviteLink({
      workspaceId: "ws-1",
      role: "member",
      currentUserRole: "owner",
      origin: "https://tasks.example.test",
    })).rejects.toEqual(rpcErr);
  });

  it("acceptWorkspaceInvite propaguje zprávu z RPC nebo výchozí fallback text", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "expired" } });
    await expect(acceptWorkspaceInvite("tok")).rejects.toThrow("expired");

    mocks.rpc.mockResolvedValueOnce({ data: null, error: {} });
    await expect(acceptWorkspaceInvite("tok")).rejects.toThrow("Pozvánka není platná nebo vypršela");
  });

  it("checkOpenAssignments vyhodí chybu při DB erroru nebo nevalidní odpovědi", async () => {
    mocks.query.limit.mockResolvedValueOnce({ data: null, error: { message: "query fail" } });
    await expect(checkOpenAssignments("ws-1", "u1")).rejects.toEqual({ message: "query fail" });

    mocks.query.limit.mockResolvedValueOnce({ data: null, error: null });
    await expect(checkOpenAssignments("ws-1", "u1")).rejects.toThrow("Otevřené úkoly se nepodařilo ověřit.");
  });

  it("ensurePersonalWorkspace vrátí existující prostor, založí nový, a při chybě dotazu nezakládá duplicitní workspace", async () => {
    mocks.query.order.mockReturnValueOnce(mocks.query);
    mocks.query.limit.mockResolvedValueOnce({ data: [{ workspace_id: "ws-existing" }], error: null });
    await expect(ensurePersonalWorkspace("u1")).resolves.toBe("ws-existing");
    expect(mocks.query.insert).not.toHaveBeenCalled();

    mocks.query.order.mockReturnValueOnce(mocks.query);
    mocks.query.limit.mockResolvedValueOnce({ data: null, error: { code: "500", message: "network down" } });
    await expect(ensurePersonalWorkspace("u1")).rejects.toEqual({ code: "500", message: "network down" });
    expect(mocks.query.insert).not.toHaveBeenCalled();

    mocks.query.order.mockReturnValueOnce(mocks.query);
    mocks.query.limit.mockResolvedValueOnce({ data: [], error: null });
    mocks.query.insert.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: null });
    await expect(ensurePersonalWorkspace("u2")).resolves.toBe("11111111-2222-3333-4444-555555555555");
    expect(mocks.from).toHaveBeenCalledWith("workspaces");
    expect(mocks.from).toHaveBeenCalledWith("workspace_members");
  });

  it("seedIfEmpty vytvoří projekt, štítky a úkol (vč. owner na task_tags) a neodkazuje na nevytvořené seed entity", async () => {
    const wsId = "ba038d10-6814-4e30-b754-afe696dca5dc";

    // Empty workspace -> inserts project, tags, task, task_tags with owner
    mocks.query.eq
      .mockResolvedValueOnce({ count: 0, error: null })
      .mockResolvedValueOnce({ count: 0, error: null })
      .mockResolvedValueOnce({ count: 0, error: null });
    mocks.query.insert
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: null })
      .mockResolvedValueOnce({ error: null });

    await seedIfEmpty("user-1", wsId);
    expect(mocks.query.insert).toHaveBeenCalledTimes(4);
    expect(mocks.query.insert.mock.calls[2][0].project_id).toBe(sid(wsId, "seed-proj-test"));
    expect(mocks.query.insert.mock.calls[3][0]).toEqual({
      owner: "user-1",
      task_id: sid(wsId, "seed-task-test"),
      tag_id: sid(wsId, "seed-tag-it"),
    });

    // Partially populated workspace (projects + tags exist, tasks empty) -> no dangling project_id / task_tags
    mocks.query.insert.mockClear();
    mocks.query.eq
      .mockResolvedValueOnce({ count: 2, error: null })
      .mockResolvedValueOnce({ count: 3, error: null })
      .mockResolvedValueOnce({ count: 0, error: null });
    mocks.query.insert.mockResolvedValueOnce({ error: null });

    await seedIfEmpty("user-1", wsId);
    expect(mocks.query.insert).toHaveBeenCalledTimes(1);
    expect(mocks.query.insert.mock.calls[0][0].project_id).toBeNull();

    // Non-empty workspace -> no inserts
    mocks.query.insert.mockClear();
    mocks.query.eq
      .mockResolvedValueOnce({ count: 1, error: null })
      .mockResolvedValueOnce({ count: 5, error: null })
      .mockResolvedValueOnce({ count: 2, error: null });

    await seedIfEmpty("user-1", wsId);
    expect(mocks.query.insert).not.toHaveBeenCalled();

    // Error on count query -> throws
    mocks.query.eq.mockResolvedValueOnce({ count: null, error: { message: "count fail" } });
    await expect(seedIfEmpty("user-1", wsId)).rejects.toEqual({ message: "count fail" });
  });

  it("updateWorkspaceIdentity kontroluje roli owner, sanitizuje hodnoty a přežije chybějící sloupec", async () => {
    await expect(
      updateWorkspaceIdentity("ws-1", { theme: 1, mark: 7, pattern: 0, hex: "#00783d", description: "A" }, "member"),
    ).rejects.toThrow(/owner/i);

    mocks.query.eq.mockResolvedValueOnce({ error: null });
    await expect(
      updateWorkspaceIdentity(
        "ws-1",
        { theme: 99, mark: 12, pattern: 1, hex: "invalid", description: "x".repeat(200) },
        "owner",
      ),
    ).resolves.toEqual({
      synced: true,
      identity: { theme: 0, mark: 12, pattern: 1, hex: "", description: "x".repeat(120) },
    });

    mocks.query.eq.mockResolvedValueOnce({ error: { code: "42703", message: 'column "identity" does not exist' } });
    await expect(
      updateWorkspaceIdentity("ws-1", { theme: 2, mark: 3, pattern: 0, hex: "#49e68a", description: "Ok" }, "owner"),
    ).resolves.toEqual({
      synced: false,
      identity: { theme: 2, mark: 3, pattern: 0, hex: "#49e68a", description: "Ok" },
    });
  });
});
