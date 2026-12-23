import { it, expect } from "vitest";
import {
  forecast,
  focusIdeas,
  reviewRows,
  reverse,
  inactive,
  duplicateSteps,
} from "./model.js";
const now = Date.parse("2026-12-17T12:00Z");
const task = {
  id: "a",
  workspaceId: "x",
  updatedAt: now - 14 * 86400000,
  status: "todo",
  estimateMinutes: 90,
  dueDate: "2026-12-22",
  subtasks: [],
};
it("excludes fresh, completed and foreign tasks even at the 14-day boundary", () => {
  expect(inactive(task, now)).toBe(false);
  expect(inactive(task, now + 1)).toBe(true);
  const app = {
    activeWorkspaceId: "x",
    projects: [],
    deletedTasks: [],
    tasks: [task, { ...task, workspaceId: "y" }, { ...task, status: "done" }],
  };
  expect(reviewRows(app, {}, now + 1, "2026-12-17")).toHaveLength(1);
});
it("zahrne úkoly po termínu, bez termínu a čekající a řekne proč", () => {
  const today = "2026-12-17", day = 86400000;
  const open = (id, over) => ({ ...task, id, updatedAt: now - 8 * day, dueDate: "2026-12-30", ...over });
  const app = {
    activeWorkspaceId: "x",
    projects: [],
    deletedTasks: [],
    tasks: [
      open("po", { dueDate: "2026-12-14", updatedAt: now }),
      open("dnes", { dueDate: today, updatedAt: now }),
      open("bez", { dueDate: null }),
      open("nový", { dueDate: null, updatedAt: now - day }),
      open("čeká", { status: "waiting" }),
      open("klid", { updatedAt: now - 20 * day }),
      open("hotový", { status: "done", dueDate: "2026-12-01" }),
    ],
  };
  expect(reviewRows(app, {}, now, today).map((r) => [r.id, r.reason])).toEqual([
    ["po", "3 dny po termínu"],
    ["bez", "Bez termínu"],
    ["čeká", "Čeká 8 dní"],
    ["klid", "20 dní beze změny"],
  ]);
});
it("uses the working days chosen in the plan", () => {
  const { load } = forecast(
    [],
    { dates: {}, exceptions: {}, weekdays: [6] },
    "2026-12-17",
    6,
  );
  expect(load("2026-12-19").cap).toBe(360);
  expect(load("2026-12-21").cap).toBe(0);
});
it("counts planned work only once, respects reservations and holidays", () => {
  const schedule = {
    dates: { a: { date: "2026-12-21" } },
    exceptions: { "2026-12-21": { block: 60 }, "2026-12-25": { minutes: 120 } },
  };
  const { week, load } = forecast(
    [task, { ...task, id: "b", estimateMinutes: null }],
    schedule,
    "2026-12-17",
    6,
  );
  expect(week.map((x) => x.cap)).toEqual([300, 360, 360, 0, 120]);
  expect(week.map((x) => x.minutes)).toEqual([90, 0, 0, 0, 0]);
  expect(load("2026-12-21", "a").minutes).toBe(0);
});
it("protects new changes when undoing splits, rescheduling and recurring completion", () => {
  const record = { kind: "split", ids: ["s", "u"], steps: ["První", "Další"] };
  const subtasks = [
    { id: "s", text: "První" },
    { id: "u", text: "Další" },
    { id: "other", done: true },
  ];
  expect(reverse({ ...task, subtasks }, record)).toEqual({
    subtasks: [subtasks[2]],
  });
  expect(duplicateSteps(subtasks, [" první"])).toBe(true);
  subtasks[0].done = true;
  expect(reverse({ ...task, subtasks }, record)).toBeNull();
  expect(reverse(task, { kind: "later", date: "2026-12-23" })).toBeNull();
  expect(
    reverse({ ...task, status: "done", recurrence: {} }, { kind: "done" }),
  ).toBeNull();
});
it("limits focus ideas to three open tasks and prefers the pinned next step", () => {
  const tasks = [
    { ...task, status: "done", starred: true },
    { ...task, id: "b", status: "waiting", waitingFor: "Klient" },
    {
      ...task,
      id: "c",
      starred: true,
      subtasks: [{ text: "A" }, { text: "B", pinnedNext: true }],
    },
    { ...task, id: "d" },
    { ...task, id: "e" },
  ];
  const ideas = focusIdeas(tasks, "2026-12-25");
  expect(ideas.map((t) => t.id)).toEqual(["c", "b", "d"]);
  expect(ideas[0].next).toBe("B");
  expect(ideas[1].next).toContain("Klient");
});
