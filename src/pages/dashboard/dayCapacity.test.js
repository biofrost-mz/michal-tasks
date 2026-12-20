import { describe, expect, it } from "vitest";
import { eligibleDayAddition, fillDayCapacity } from "./model.js";

const today = "2026-12-20";
const task = (id, fields = {}) => ({
  id,
  status: "todo",
  min: 30,
  steps: [],
  ...fields,
});

describe("Doplnění volného času v Mém dni", () => {
  it("přidá úkoly podle priority, nepřekročí zbývající čas a vynechá příliš dlouhé", () => {
    const tasks = [
      task("long", { overdue: true, min: 120 }),
      task("low"),
      task("high", { priority: "high", min: 45 }),
      task("small", { min: 15 }),
    ];
    expect(fillDayCapacity(tasks, [], 60, today)).toEqual({
      additions: ["high", "small"],
      remaining: 0,
    });
  });
  it("nepřesune existující plány ani zamčené či vyřazené úkoly a neodhadne neznámou délku", () => {
    const tasks = [
      task("locked", { locked: true }),
      task("planned", { planDay: "2026-12-21" }),
      task("waiting", { status: "waiting" }),
      task("skipped", { skipDay: today }),
      task("selected"),
      task("unknown", { min: 0 }),
      task("done", { status: "done" }),
      task("free"),
    ];
    expect(fillDayCapacity(tasks, ["selected"], 90, today)).toEqual({
      additions: ["free"],
      remaining: 60,
    });
    expect(eligibleDayAddition(tasks[0], [], today)).toBe(false);
    expect(fillDayCapacity(tasks, [], -20, today)).toEqual({
      additions: [],
      remaining: 0,
    });
  });
});
