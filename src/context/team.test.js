import { describe, expect, it, vi } from "vitest";
import {
  applyTeamChange,
  distribute,
  membersFor,
  openTasks,
  planChange,
  teamKey,
} from "./team.js";

const owner = { userId: "me", role: "owner", displayName: "Michal" };
const person = { userId: "eva", role: "member", displayName: "Eva Malá" };
const admin = { userId: "jan", role: "admin", displayName: "Jan Šíma" };
const viewer = { userId: "dan", role: "viewer", displayName: "Dan" };
const task = (
  id,
  assigneeUserId = "eva",
  status = "todo",
  workspaceId = "space",
) => ({ id, assigneeUserId, status, workspaceId });
const plan = { a: "me", b: "jan" };
const active = () => true;
function fixture() {
  const app = {
    userId: "me",
    workspaceRole: "owner",
    activeWorkspaceId: "space",
    workspaceMembers: [owner, person, admin, viewer],
    tasks: [
      task("a"),
      task("b"),
      task("c", "me"),
      task("d", "eva", "done"),
      task("e", "eva", "deleted"),
      task("f", "eva", "todo", "other"),
      task("g", null),
    ],
    updateTask: vi.fn(async (id, patch) => ({
      ok: !!patch(app.tasks.find((t) => t.id === id)),
    })),
    updateMemberRole: vi.fn(),
    removeMember: vi.fn(),
  };
  return app;
}
describe("Členové týmu", () => {
  it("hledá bez diakritiky, respektuje filtr a připnutí v konkrétním prostoru", () => {
    const app = fixture();
    const filter = { term: "sima", role: "all", order: "tasks", pins: ["dan"] };
    expect(membersFor(app.workspaceMembers, openTasks(app), filter)).toEqual([
      admin,
    ]);
    expect(
      membersFor(app.workspaceMembers, openTasks(app), { ...filter, term: "" }),
    ).toEqual([viewer, person, owner, admin]);
    expect(
      membersFor(app.workspaceMembers, [], { ...filter, role: "viewer" }),
    ).toEqual([]);
    expect(teamKey("a:b", "c")).not.toEqual(teamKey("a", "b:c"));
  });
  it("rozděluje jen přiřazené otevřené úkoly z daného prostoru podle vytížení a stabilního pořadí", () => {
    const app = fixture();
    const tasks = openTasks(app);
    expect(tasks.map((t) => t.id)).toEqual(["a", "b", "c"]);
    expect(distribute(tasks, app.workspaceMembers, "eva")).toEqual({
      a: "jan",
      b: "me",
    });
    expect(distribute(tasks, [viewer, person], "eva")).toEqual({});
  });
  it("odmítne cizí či změněné členství, vlastní účet, neplatnou roli a zásah správce do vyšších oprávnění", () => {
    const app = fixture();
    for (const target of [
      owner,
      { ...person, role: "admin" },
      { ...person, userId: "x" },
    ])
      expect(planChange(app, target, null, plan)).toBeNull();
    for (const role of ["owner", "invalid", undefined])
      expect(planChange(app, person, role, plan)).toBeNull();
    app.workspaceRole = "admin";
    expect(planChange(app, admin, null, plan)).toBeNull();
    expect(planChange(app, person, "admin", plan)).toBeNull();
    app.workspaceRole = "member";
    expect(planChange(app, person, null, plan)).toBeNull();
  });
  it("před odebráním nebo omezením vyžaduje oprávněného řešitele každého úkolu", () => {
    for (const next of [null, "viewer"])
      for (const b of [undefined, "eva", "dan", "ghost"])
        expect(planChange(fixture(), person, next, { ...plan, b })).toBeNull();
  });
  it("samostatně předá část práce beze změny přístupu", async () => {
    const app = fixture(),
      verify = vi.fn();
    expect(
      await applyTeamChange(
        app,
        person,
        "member",
        { a: "jan" },
        verify,
        active,
      ),
    ).toBe(1);
    expect(app.updateTask).toHaveBeenCalledWith("a", expect.any(Function), {
      silent: true,
      handoff: { from: "eva", workspaceId: "space" },
    });
    expect(verify).not.toHaveBeenCalled();
    expect(app.updateMemberRole).not.toHaveBeenCalled();
    expect(app.removeMember).not.toHaveBeenCalled();
  });
  it.each([null, "viewer"])(
    "mění přístup na %s až po předání a finální kontrole",
    async (next) => {
      const app = fixture(),
        verify = vi.fn();
      expect(
        await applyTeamChange(app, person, next, plan, verify, active),
      ).toBe(2);
      expect(verify).toHaveBeenCalledWith("space", "eva");
      expect(app.updateTask.mock.invocationCallOrder[1]).toBeLessThan(
        verify.mock.invocationCallOrder[0],
      );
      const change = next === null ? app.removeMember : app.updateMemberRole;
      expect(change.mock.invocationCallOrder[0]).toBeGreaterThan(
        verify.mock.invocationCallOrder[0],
      );
      expect(change.mock.calls[0]).toEqual(
        next === null ? ["eva"] : ["eva", next],
      );
    },
  );
  it("při částečném selhání vrátí počet uložených změn a nepokračuje", async () => {
    const app = fixture(),
      verify = vi.fn();
    app.updateTask
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false });
    await expect(
      applyTeamChange(app, person, null, plan, verify, active),
    ).rejects.toThrow("Předáno 1 z 2");
    expect(verify).not.toHaveBeenCalled();
    expect(app.removeMember).not.toHaveBeenCalled();
  });
  it("zastaví se při změně řešitele, prostoru nebo stavu ve frontě", async () => {
    const app = fixture();
    app.updateTask.mockResolvedValue({ ok: false });
    await expect(
      applyTeamChange(app, person, "viewer", plan, vi.fn(), active),
    ).rejects.toThrow();
    const [id, patch] = app.updateTask.mock.calls[0];
    expect(patch(task(id, "jan"))).toBeNull();
    expect(patch(task(id, "eva", "todo", "other"))).toBeNull();
    expect(patch(task(id, "eva", "done"))).toBeNull();
    expect(patch(task(id))).toEqual({ assigneeUserId: "me" });

    expect(app.updateMemberRole).not.toHaveBeenCalled();
  });
  it("neomezí přístup, pokud přibyl úkol nebo uživatel přepnul prostor", async () => {
    const app = fixture();
    await expect(
      applyTeamChange(
        app,
        person,
        "viewer",
        plan,
        vi.fn().mockRejectedValue(new Error()),
        active,
      ),
    ).rejects.toThrow();
    await expect(
      applyTeamChange(app, person, "viewer", plan, vi.fn(), () => false),
    ).rejects.toThrow();
    expect(app.updateTask).toHaveBeenCalledTimes(2);
    expect(app.updateMemberRole).not.toHaveBeenCalled();
  });
});
