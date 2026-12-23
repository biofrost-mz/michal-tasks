import { describe, expect, it } from "vitest";
import {
  DOCK_IDS, NAV_SECTIONS, buildRoute, goTarget, isTypingTarget, makeReturnPoint, navCounts,
  moreTargets, parseRoute, returnPointFor, visibleTargets,
} from "./model.js";

describe("navigační model", () => {
  it("má jedinečná id a zkratky", () => {
    const ids = NAV_SECTIONS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    const keys = [...NAV_SECTIONS, ...visibleTargets({ isSystemAdmin: true }).secondary]
      .map((t) => t.go).filter(Boolean);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("administraci ukáže jen systémovému správci", () => {
    expect(visibleTargets().secondary.some((t) => t.id === "admin")).toBe(false);
    expect(visibleTargets({ isSystemAdmin: true }).secondary.some((t) => t.id === "admin")).toBe(true);
  });

  it("zkratky g + klávesa", () => {
    expect(goTarget("t")).toBe("tasks");
    expect(goTarget("T")).toBe("tasks");
    expect(goTarget("h")).toBe("dashboard");
    expect(goTarget("p")).toBe("timeline");
    expect(goTarget("m")).toBe("team");
    expect(goTarget("i")).toBe("notifications");
    expect(goTarget("x")).toBeNull();
  });

  it("počítá otevřené úkoly a nevyřízený Rychlý seznam", () => {
    expect(navCounts({
      tasks: [{ status: "todo" }, { status: "done" }, { status: "deleted" }, { status: "doing" }],
      quickTodos: [{ done: false }, { done: true }],
    })).toEqual({ tasks: 2, quick: 1 });
  });

  it("adresa tam a zpět včetně filtru", () => {
    const route = { page: "project-detail", id: "p 1", filter: "overdue" };
    expect(parseRoute(buildRoute(route))).toEqual(route);
    expect(parseRoute("#tasks")).toEqual({ page: "tasks", id: null, filter: null });
    expect(parseRoute("")).toEqual({ page: null, id: null, filter: null });
    expect(buildRoute({ page: "notes" })).toBe("#notes");
  });

  it("návrat platí jen pro stejný účet a prostor a jen z jiné stránky", () => {
    const point = makeReturnPoint({ userId: "u1", workspaceId: "w1", page: "tasks", filter: "overdue" });
    expect(point.label).toBe("Úkoly");
    expect(returnPointFor(point, { userId: "u1", workspaceId: "w1", page: "notes" })).toBe(point);
    expect(returnPointFor(point, { userId: "u1", workspaceId: "w2", page: "notes" })).toBeNull();
    expect(returnPointFor(point, { userId: "u2", workspaceId: "w1", page: "notes" })).toBeNull();
    expect(returnPointFor(point, { userId: "u1", workspaceId: "w1", page: "tasks" })).toBeNull();
    expect(makeReturnPoint({ userId: null, workspaceId: "w1", page: "tasks" })).toBeNull();
  });

  it("pozná psaní do pole", () => {
    expect(isTypingTarget({ tagName: "INPUT" })).toBe(true);
    expect(isTypingTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
    expect(isTypingTarget({ tagName: "BUTTON" })).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});

describe("nabídka Více na telefonu", () => {
  it.each([false, true])("obsahuje každý cíl mimo lištu právě jednou (správce: %s)", (isSystemAdmin) => {
    const { primary, secondary } = visibleTargets({ isSystemAdmin });
    const expected = [...primary, ...secondary].map((t) => t.id).filter((id) => !DOCK_IDS.includes(id));
    const { tiles, space, account } = moreTargets({ isSystemAdmin });
    expect([...tiles, ...space, ...account].map((t) => t.id).sort()).toEqual(expected.sort());
  });

  it("má šest dlaždic, takže tři sloupce nenechají prázdné místo", () => {
    expect(moreTargets().tiles).toHaveLength(6);
  });
});
