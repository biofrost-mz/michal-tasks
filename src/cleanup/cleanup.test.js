import { describe, expect, it } from "vitest";
import { adviceMap, agoLabel, cleanupPayload, staleTasks } from "./cleanup.js";

const NOW = Date.parse("2026-12-18T12:00:00Z");
const DAY = 86_400_000;

describe("týdenní úklid", () => {
  it("vybere jen otevřené úkoly bez aktivity 14 dní, nejstarší první", () => {
    const tasks = [
      { id: "a", status: "todo", updatedAt: NOW - 20 * DAY },
      { id: "b", status: "todo", updatedAt: NOW - 3 * DAY },
      { id: "c", status: "done", updatedAt: NOW - 40 * DAY },
      { id: "d", status: "deleted", updatedAt: NOW - 40 * DAY },
      { id: "e", status: "waiting", createdAt: NOW - 60 * DAY },
    ];
    expect(staleTasks(tasks, NOW).map((t) => t.id)).toEqual(["e", "a"]);
  });

  it("popisky stáří česky", () => {
    expect(agoLabel(1)).toBe("včera");
    expect(agoLabel(3)).toBe("před 3 dny");
    expect(agoLabel(7)).toBe("před týdnem");
    expect(agoLabel(21)).toBe("před 3 týdny");
    expect(agoLabel(45)).toBe("před měsícem");
    expect(agoLabel(90)).toBe("před 3 měsíci");
  });

  it("rada AI jen pro známé úkoly a známé verdikty", () => {
    const map = adviceMap([
      { id: "a", verdict: "done", reason: "Hotové" },
      { id: "x", verdict: "done" },
      { id: "e", verdict: "explode" },
    ], ["a", "e"]);
    expect(map).toEqual({ a: { verdict: "done", reason: "Hotové" } });
    expect(adviceMap("nic", ["a"])).toBeNull();
  });

  it("AI dostane nejvýš 15 úkolů bez popisu a příloh", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ id: `t${i}`, title: `Úkol ${i}`, description: "tajné", createdAt: NOW - 30 * DAY }));
    const payload = cleanupPayload(many, NOW);
    expect(payload).toHaveLength(15);
    expect(Object.keys(payload[0]).sort()).toEqual(["daysAgo", "dueDate", "id", "priority", "title"]);
    expect(payload[0].daysAgo).toBe(30);
  });
});
