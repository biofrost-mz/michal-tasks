import { it, expect } from "vitest";
import { dailyFocus } from "./dailyFocus.js";
import { taskGraph } from "./graph.js";

const today = "2026-03-30";
const task = (id, extra = {}) => ({
  id,
  title: "Úkol " + id,
  status: "todo",
  workspaceId: "a",
  projectId: "p",
  ...extra,
});
const edge = (task_id, prerequisite_id) => ({ task_id, prerequisite_id });
function run(
  tasks,
  { edges = [], dates = {}, entries = [], events = [], excluded = [] } = {},
) {
  const rows = [
    ...["p", "q"].map((id) => ({
      id,
      type: "project",
      status: "active",
      title: id,
    })),
    ...tasks
      .filter((t) => !excluded.includes(t.id))
      .map((t) => ({
        ...t,
        type: "task",
        key: "task/" + t.id,
        due: t.dueDate,
      })),
  ];
  return dailyFocus({
    rows,
    tasks,
    entries,
    space: "a",
    graph: taskGraph(tasks, edges),
    events,
    dates,
    today,
  });
}
const ids = (items) => items.map((i) => i.row.id);
it("zachová delší ručně seřazený Plán, naléhavý úkol navíc pohlídá", () => {
  const dates = Object.fromEntries(
    ["a", "b", "c", "d"].map((id, i) => [
      id,
      { date: today, order: 4 - i, locked: true },
    ]),
  );
  const result = run(
    [
      ...Object.keys(dates).map((id) => task(id)),
      task("e", { dueDate: today }),
    ],
    { dates },
  );
  expect(ids(result.focus)).toEqual(["d", "c", "b", "a"]);
  expect(ids(result.watch)).toEqual(["e"]);
});
it("najde první proveditelný krok přes více projektů a ustojí cyklus", () => {
  const tasks = [
    task("a", { dueDate: today }),
    task("b", { projectId: "q" }),
    task("c"),
    task("d", { priority: "high" }),
  ];
  const edges = [edge("a", "b"), edge("b", "c")];
  const result = run(tasks, { edges });
  expect(ids(result.focus)).toEqual(["c", "d"]);
  expect(result.focus[0].reason).toContain("Úkol b");
  expect(ids(result.watch).sort()).toEqual(["a", "b"]);
  expect(ids(run(tasks, { edges: [...edges, edge("c", "a")] }).focus)).toEqual([
    "d",
  ]);
});
it("neprozradí skrytý předpoklad a nenabízí cizí, ukončené ani neaktivní úkoly", () => {
  const result = run(
    [
      task("a", { dueDate: today }),
      task("skrytý", { title: "Tajné" }),
      task("c", { workspaceId: "b" }),
      task("d", { status: "done" }),
      task("e", { projectId: "archiv" }),
    ],
    { excluded: ["skrytý"], edges: [edge("a", "skrytý")] },
  );
  expect(result.focus).toEqual([]);
  expect(ids(result.watch)).toEqual(["a"]);
  expect(JSON.stringify(result)).not.toContain("Tajné");
});
it("oddělí čekání s kontaktem od práce i při dnešním termínu", () => {
  const r = run(
    [task("a", { status: "waiting", waitingFor: "Studio", dueDate: today })],
    {
      entries: [
        {
          workspace_id: "a",
          name: "Studio",
          aliases: [],
          tasks: ["a"],
          id: "firma",
        },
      ],
    },
  );
  expect(r.reminders[0].reason).toContain("Studio");
  expect([...r.focus, ...r.watch]).toEqual([]);
});
it("nepřepisuje budoucí plán a zohlední odklady v zásobníku", () => {
  const event = {
    field: "dates",
    item: "z",
    old_value: { date: "2026-03-01" },
    new_value: { date: today },
  };
  const r = run(
    [
      task("a", { dueDate: today }),
      task("b"),
      task("c"),
      task("z", { projectId: null }),
    ],
    {
      dates: { a: { date: "2026-04-04" }, b: { locked: true } },
      events: [event, event],
    },
  );
  expect(ids(r.focus)).toEqual(["z", "c"]);
  expect(r.focus[0].reason).toContain("2×");
  expect(ids(r.watch)).toEqual(["a"]);
});
