import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  acceptWorkspaceInvite,
  checkOpenAssignments,
  fetchWorkspaceInvites,
  revokeWorkspaceInvite,
  createWorkspace,
  generateWorkspaceInviteLink,
  renameWorkspace,
  sid,
  updateMemberRole,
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
