import { describe, expect, it, vi } from "vitest";

vi.mock("../supabase.js", () => ({ supabase: {} }));
const { addableWorkspaces, adminUserAction, listAdminUsers, matchesUser, readFunctionError } = await import("./adminUsersService.js");

const jsonResponse = (status, body) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const client = (result) => ({
  auth: { getSession: async () => ({ data: { session: { access_token: "tok" } } }) },
  functions: { invoke: vi.fn(async () => result) },
});

describe("adminUsersService", () => {
  it("seznam posílá akci list a vrací prostory", async () => {
    const c = client({ data: { users: [{ id: "u" }], workspaces: [{ id: "w" }], me: "a" }, error: null });
    const r = await listAdminUsers({ client: c });
    expect(r).toEqual({ users: [{ id: "u" }], workspaces: [{ id: "w" }], me: "a" });
    expect(c.functions.invoke).toHaveBeenCalledWith("admin-users", { headers: { Authorization: "Bearer tok" }, body: { action: "list" } });
  });

  it("409 vrací důvody odmítnutí", async () => {
    const error = Object.assign(new Error("non-2xx"), { context: jsonResponse(409, { error: "A B", reasons: ["A", "B"] }) });
    const c = client({ data: null, error });
    await expect(adminUserAction("delete", "u", {}, { client: c })).rejects.toMatchObject({ reasons: ["A", "B"], status: 409, message: "A B" });
  });

  it("403 bez těla je srozumitelné", async () => {
    const e = await readFunctionError({ message: "x", context: new Response("nope", { status: 403 }) });
    expect(e.message).toMatch(/oprávnění/);
  });

  it("přidat jde jen do prostorů, kde účet není", () => {
    expect(addableWorkspaces({ memberships: [{ workspace_id: "w1" }] }, [{ id: "w1" }, { id: "w2" }])).toEqual([{ id: "w2" }]);
  });

  it("hledání bez diakritiky i podle prostoru", () => {
    const u = { email: "eva@x.cz", display_name: "Eva Malá", memberships: [{ workspace_name: "Studio Forma" }] };
    expect(matchesUser(u, "mala")).toBe(true);
    expect(matchesUser(u, "forma")).toBe(true);
    expect(matchesUser(u, "jan")).toBe(false);
  });
});
