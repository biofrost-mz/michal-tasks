import { it, expect } from "vitest";
import { taskInsights, changeSignals } from "./taskInsights.js";
const task = { id: "now", title: "Připravit nabídku webu", status: "todo" };
const today = "2026-12-29";
const step = { text: "Ověřit rozsah", done: true };
const done = [1, 2].map((n) => ({
  ...task,
  id: "h" + n,
  status: "done",
  projectId: "p",
  createdBy: "me",
  createdAt: "2026-12-01",
  completedAt: "2026-12-1" + n,
  subtasks: [step, step, { text: "Chybí", done: false }],
}));
const company = {
  name: "Elischka",
  aliases: ["Elischky"],
  tasks: ["h1", "h2"],
  workspace_id: "w",
};
function run(tasks = done, extra = {}) {
  return taskInsights({
    tasks,
    task,
    entries: [company],
    space: "w",
    today,
    user: "me",
    rows: [
      ...[task, ...tasks].map((t) => ({ type: "task", id: t.id })),
      ...["p", "q"].map((id) => ({ id, type: "project", status: "active" })),
    ],
    ...extra,
  });
}
it("counts each completion once and only recommends completed steps", () => {
  const tips = run([...done, ...done]);
  expect(tips.project).toMatchObject({ id: "p", count: 2 });
  expect(tips.steps).toEqual([{ text: step.text, count: 2 }]);
  expect(tips.contacts[0]).toMatchObject({ direct: false, count: 2 });
  expect(tips.days).toBe(2);
});
it("requires distinct Prague days and a majority", () => {
  const same = run(
    done.map((t, i) => ({
      ...t,
      completedAt: i ? "2026-12-12T00:01Z" : "2026-12-11T23:59Z",
    })),
  );
  expect(same.project).toBeNull();
  expect(same.steps).toEqual([]);
  const split = run([
    ...done,
    ...done.map((t) => ({ ...t, id: t.id + "x", projectId: "q" })),
  ]);
  expect(split.project).toBeNull();
  expect(split.contacts).toEqual([]);
});
it("ignores unavailable history and excluded tasks", () => {
  expect(run(done, { user: null }).examples).toEqual([]);
  expect(run(done, { rows: [] })).toBeNull();
  for (const patch of [
    { workspaceId: "different" },
    { projectId: "hidden" },
    { createdBy: "someone" },
    { completedAt: null },
    { completedAt: "2027-01-01" },
    { completedAt: "2026-11-20" },
    { status: "deleted" },
  ])
    expect(run(done.map((t) => ({ ...t, ...patch }))).examples).toEqual([]);
});
it("avoids crossing projects or suggesting existing steps and links", () => {
  expect(run(done, { task: { ...task, projectId: "q" } }).examples).toEqual([]);
  const tips = run(done, {
    task: { ...task, projectId: "p", subtasks: [{ text: "overit rozsah!" }] },
    entries: [{ ...company, tasks: [task.id] }],
  });
  expect(tips.steps).toEqual([]);
  expect(tips.contacts).toEqual([]);
});
it("recognizes an alias on word boundaries without personal learning", () => {
  for (const [waitingFor, n] of [
    ["Na Elischky", 1],
    ["Elischkyabc", 0],
  ])
    expect(
      run([], { task: { ...task, waitingFor }, user: null }).contacts,
    ).toHaveLength(n);
});
it("requires a title match even with a similar description", () => {
  const description = "cenová kalkulace";
  for (const [title, n] of [
    ["Nabídka tisku", 2],
    ["Objednat tisk", 0],
  ])
    expect(
      run(
        done.map((t) => ({ ...t, title, description })),
        { task: { ...task, description } },
      ).examples,
    ).toHaveLength(n);
});
it("only flags matching open titles in the same project", () => {
  const copy = { ...task, id: "other" };
  expect(run([copy]).duplicate).toBe(copy);
  expect(run([{ ...copy, projectId: "p" }]).duplicate).toBeNull();
  expect(run([{ ...copy, title: task.title + " 42" }]).duplicate).toBeNull();
});
it("checks actual transitions, latest state and the seven-day threshold", () => {
  const waiting = { ...task, status: "waiting" };
  const event = {
    field: "status",
    old_value: "done",
    new_value: "waiting",
    occurred_at: "2026-12-22",
  };
  expect(changeSignals(waiting, [event], today).map((s) => s.kind)).toEqual([
    "waiting",
    "reopened",
  ]);
  expect(
    changeSignals(waiting, [event], "2026-12-28").map((s) => s.kind),
  ).toEqual(["reopened"]);
  expect(
    changeSignals(
      waiting,
      [event, { ...event, new_value: "todo", occurred_at: "2026-12-23" }],
      today,
    ),
  ).toEqual([]);
  expect(changeSignals(waiting, [], today)).toEqual([]);
});
it("does not count the first deadline or earlier moves as postponements", () => {
  const events = [1, 3, 2, 4].map((n, i, a) => ({
    field: "due_date",
    occurred_at: "2026-12-10",
    old_value: i ? "2026-12-1" + a[i - 1] : null,
    new_value: "2026-12-1" + n,
  }));
  expect(changeSignals(task, events, today)).toEqual([
    { kind: "postponed", count: 2 },
  ]);
});
