import { describe, expect, it } from "vitest";
import { deleteBlockers, disableBlockers, membershipChangeError, membershipRemoveError, soleOwnerWorkspaces } from "./policy.ts";

const none = { tasks: 0, projects: 0, notes: 0, quick_todos: 0, attachments: 0, assigned: 0 };
const ms = [
  { workspace_id: "w1", user_id: "u1", role: "owner" },
  { workspace_id: "w1", user_id: "u2", role: "member" },
  { workspace_id: "w2", user_id: "u1", role: "owner" },
  { workspace_id: "w2", user_id: "u3", role: "owner" },
  { workspace_id: "w3", user_id: "u1", role: "viewer" },
];

describe("admin-users policy", () => {
  it("jediný vlastník", () => {
    expect(soleOwnerWorkspaces("u1", ms)).toEqual(["w1"]);
    expect(soleOwnerWorkspaces("u2", ms)).toEqual([]);
  });

  it("smazat jde jen prázdný účet bez vlastnictví", () => {
    expect(deleteBlockers({ targetIsAdmin: false, memberships: ms, userId: "u2", owned: none })).toEqual([]);
    const r = deleteBlockers({ targetIsAdmin: true, memberships: ms, userId: "u1", owned: { ...none, tasks: 3, notes: 1, assigned: 2 } });
    expect(r).toHaveLength(4);
    expect(r[1]).toBe("Účet vlastní 3 úkoly, 1 poznámku. Smazáním by zmizely i ve sdílených prostorech.");
    expect(r[2]).toBe("Je řešitelem 2 úkolů.");
    expect(r[3]).toBe("Je jediným vlastníkem 1 prostoru.");
  });

  it("správce nejde zakázat", () => {
    expect(disableBlockers({ targetIsAdmin: true })).toHaveLength(1);
    expect(disableBlockers({ targetIsAdmin: false })).toEqual([]);
  });

  it("role a vlastník", () => {
    const owner = ms[0];
    expect(membershipChangeError({ role: "member", current: null, workspaceExists: false })).toMatch(/neexistuje/);
    expect(membershipChangeError({ role: "owner", current: null, workspaceExists: true })).toBe("Neplatná role.");
    expect(membershipChangeError({ role: "member", current: owner, workspaceExists: true })).toMatch(/Vlastníka/);
    expect(membershipChangeError({ role: "viewer", current: ms[1], workspaceExists: true })).toBeNull();
    expect(membershipRemoveError({ current: owner })).toMatch(/Vlastníka/);
    expect(membershipRemoveError({ current: null })).toMatch(/není členem/);
    expect(membershipRemoveError({ current: ms[1] })).toBeNull();
  });
});
