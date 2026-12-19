import { initialPicks } from "./model.js";
import { it, expect, vi } from "vitest";
import {
  taskRows,
  taskPatch,
  planChanges,
  noteRows,
  preferences,
  preferenceKey,
} from "./adapter.js";
const today = "2026-12-19";
const task = {
  id: "a",
  workspaceId: "one",
  status: "doing",
  dueDate: "2026-12-18",
  tagIds: ["web"],
  subtasks: [{ id: "s", text: "Test", pinnedNext: true, done: false }],
};
const tags = [{ id: "web", name: "Web" }];
const [row] = taskRows([task], tags, { a: { date: today } }, {}, today, "one");
it("retains the status and deadline when a late task is scheduled today", () => {
  expect(row).toMatchObject({
    status: "doing",
    due: task.dueDate,
    planDay: today,
    overdue: true,
    tags: ["Web"],
  });
  expect(
    taskRows(
      [
        { ...task, status: "done" },
        { ...task, status: "deleted" },
        { ...task, workspaceId: "two" },
      ],
      tags,
      {},
      {},
      today,
      "one",
    ).map((t) => t.overdue),
  ).toEqual([false]);
});
it("sends only modified fields, preserving subtask metadata", () => {
  expect(taskPatch({ ...row, starred: true }, row, tags)).toEqual({
    starred: true,
  });
  expect(
    taskPatch({ steps: [{ ...row.steps[0], title: "New" }] }, row, tags),
  ).toEqual({ subtasks: [{ ...task.subtasks[0], text: "New" }] });
  expect(taskPatch({ tags: [], p: 0, due: "" }, row, tags)).toEqual({
    tagIds: [],
    dueDate: null,
  });
  expect(() => taskPatch({ tags: ["Gone"] }, row, tags)).toThrow(/Štítek/);
});
it("never changes deadlines, and refuses to move locked assignments", () => {
  const removed = { ...row, planDay: null, skipDay: today };
  expect(planChanges([removed], [row], today)).toEqual({
    changes: [{ id: "a", date: null }],
    skipped: { a: today },
  });
  expect(() =>
    planChanges([removed], [{ ...row, locked: true }], today),
  ).toThrow(/zamčený/);
  expect(
    planChanges([removed], [{ ...row, planDay: undefined }], today).changes,
  ).toEqual([]);
});
it("limits recent notes to visible notes in the workspace", () => {
  const n = {
    workspaceId: "one",
    content: "<p>Text</p>",
    updatedAt: Date.now(),
  };
  expect(
    noteRows(
      [
        n,
        { ...n, archived: true },
        { ...n, status: "deleted" },
        { ...n, workspaceId: "two" },
      ],
      "one",
    ).map((x) => x.body),
  ).toEqual(["Text"]);
});
it("separates personal layouts and keeps new panels after a preferences upgrade", () => {
  const key = preferenceKey("a", "b");
  expect(key).not.toEqual(preferenceKey("a", "c"));
  expect(key).not.toEqual(preferenceKey("c", "b"));
  vi.stubGlobal("localStorage", {
    getItem: () => JSON.stringify({ widgets: ["notes", "removed", "notes"] }),
  });
  try {
    expect(preferences(key, "").widgets).toEqual([
      "notes",
      "focus",
      "status",
      "calendar",
      "activity",
      "projects",
    ]);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("uses the due date only when there is no explicit assignment or dismissal", () => {
  const due = { ...task, dueDate: today };
  const shown = (dates, skipped) =>
    taskRows([due], tags, dates, skipped, today, "one")[0].inToday;
  expect(shown({}, {})).toBe(true);
  expect(shown({ a: { date: "2026-12-20" } }, {})).toBe(false);
  expect(shown({}, { a: today })).toBe(false);
  expect(shown({ a: { date: today } }, { a: today })).toBe(true);
});

it("fits suggestions into remaining capacity without silently moving another day", () => {
  const fixed = { id: "fixed", min: 40, inToday: true };
  const options = [
    fixed,
    { id: "late", min: 30 },
    { id: "other", min: 5, planDay: "2026-12-20" },
    { id: "locked", min: 5, locked: true },
    { id: "waiting", min: 5, status: "waiting" },
    { id: "missing", min: 0 },
    { id: "fits", min: 20 },
  ];
  expect(initialPicks(options, [fixed], 60)).toEqual(["fixed", "fits"]);
  expect(initialPicks(options, [fixed], 30)).toEqual(["fixed"]);
});
