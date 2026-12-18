import { describe, it, expect } from "vitest";
import { defaults, groupsFor, matches, nextStep, shift } from "./collection.js";
const today = "2026-03-29";
const task = {
  title: "Úpravy",
  subtasks: [],
  collaborators: [],
  tagIds: ["tag"],
  assigneeUserId: "a",
  status: "doing",
  dueDate: today,
};
const lookup = { person: { a: "Jan Šíma" }, tag: { tag: "Web" }, project: {} };
describe("Moje úkoly", () => {
  it("hlídá také starší textová čekání u rozpracovaného úkolu", () => {
    const waiting = {...task, waitingFor: "Podklady", updatedAt: Date.now() - 4 * 86400000};
    const filter = {...defaults, stale: true};
    expect(matches(waiting, filter, today, "", lookup)).toBe(true);
    expect(matches({...waiting, status:"done"}, filter, today, "", lookup)).toBe(false);
  });
  it("hledá řešitele bez diakritiky a kombinuje štítek s časem", () => {
    const filters = { ...defaults, tag: "tag", minutes: "30" };
    expect(matches(task, filters, today, "sima", lookup)).toBe(false);
    expect(
      matches({ ...task, estimateMinutes: 30 }, filters, today, "sima", lookup),
    ).toBe(true);
    expect(
      matches({ ...task, estimateMinutes: 31 }, filters, today, "sima", lookup),
    ).toBe(false);
  });
  it("počítá lokální dny přes změnu času a konec roku", () => {
    expect(shift(today, 1)).toBe("2026-03-30");
    expect(shift("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("neskupuje dokončené se zpožděnými", () => {
    const late = { ...task, dueDate: "2026-03-28" };
    expect(
      groupsFor(
        [task, late, { ...late, status: "done" }],
        today,
        "date",
        "default",
        lookup,
      ).map(([label]) => label),
    ).toEqual(["Po termínu", "Dnes", "Hotovo"]);
  });
  it("upřednostní připnutý nedokončený krok", () => {
    expect(
      nextStep({
        ...task,
        subtasks: [
          { done: true, pinnedNext: true },
          { text: "a" },
          { text: "b", pinnedNext: true },
        ],
      }).text,
    ).toBe("b");
  });
});
