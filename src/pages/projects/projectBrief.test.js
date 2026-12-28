import { expect, it } from "vitest";
import { projectBrief } from "./projectBrief.js";
import { taskGraph } from "../../insights/graph.js";
import { projectRisks } from "../tags/relationships.js";
const p = { id: "p", workspaceId: "a", name: "Studio", status: "active" };
const today = "2026-03-30";
const task = (id, patch = {}) => ({
  id,
  title: "Úkol " + id,
  workspaceId: "a",
  projectId: "p",
  createdAt: "2026-03-30",
  status: "todo",
  ...patch,
});

it("řadí termíny a dokončení v pražských dnech i při posunu času", () => {
  const tasks = [
    task(1, { status: "done", completedAt: "2026-03-23T23:15:00Z" }),
    task(2, { status: "done", completedAt: "2026-03-23T22:45:00Z" }),
    task(3, { status: "done", updatedAt: "2026-03-29T22:15:00Z" }),
    task(4, { dueDate: "2026-04-06" }),
    task(5, { dueDate: "2026-04-05" }),
    task(6, { dueDate: today }),
  ];
  const b = projectBrief(p, tasks, today);
  expect(b.recent.map((t) => t.id)).toEqual([3, 1]);
  expect(b.soon.map((t) => t.id)).toEqual([6, 5]);
  expect(b.next.id).toBe(6);
  expect(b.reasons).toEqual([]);
});
it("nezapočítá koš, jiný prostor či projekt a nedoporučí hotovou práci", () => {
  const b = projectBrief(
    p,
    [
      task(1, { status: "deleted" }),
      task(2, { workspaceId: "b" }),
      task(3, { projectId: "x" }),
      task(4, { status: "done" }),
    ],
    today,
  );
  expect(b.text).toContain("Hotovo 1 z 1");
  expect(b.issues).toEqual([]);
  expect(b.next).toBeNull();
  expect(b.title).toBe("Vše hotovo");
});
it("úkol s více potížemi započítá jednou a doporučí vyřešit předpoklad", () => {
  const tasks = [
    task(1, { dueDate: "2026-03-20" }),
    task(2, { status: "doing" }),
  ];
  const graph = taskGraph(tasks, [{ task_id: 1, prerequisite_id: 2 }]);
  const b = projectBrief(p, tasks, today, new Map([[1, 2]]), graph);
  expect(b.issues).toHaveLength(1);
  expect(b.issues[0].details).toHaveLength(3);
  expect(b.next.id).toBe(2);
  expect(b.action).toBe("Odblokovat práci");
  const event = {
    field: "dates",
    item: 1,
    old_value: { date: "2026-03-19" },
    new_value: { date: "2026-03-20" },
  };
  expect(
    projectRisks([p], tasks, [event, event], today, graph)[0].reasons,
  ).toEqual(b.reasons);
});
it("po dokončení předpokladu zmizí blokace", () => {
  const tasks = [task(1, { dueDate: today }), task(2, { status: "done" })];
  const b = projectBrief(
    p,
    tasks,
    today,
    new Map(),
    taskGraph(tasks, [{ task_id: 1, prerequisite_id: 2 }]),
  );
  expect(b.issues).toHaveLength(0);
  expect(b.next.id).toBe(1);
});
it("odliší čekání bez změny od neaktivity celého projektu", () => {
  const rows = [
    task(1, {
      status: "waiting",
      createdAt: "2026-03-23",
      waitingFor: "Grafik",
    }),
  ];
  const b = projectBrief(p, rows, today);
  expect(b.reasons).toHaveLength(2);
  expect(b.action).toBe("Ověřit odpověď");
  expect(b.issues[0].details).toContain("Grafik");
  expect(projectBrief(p, rows, "2026-04-06").reasons).toHaveLength(3);
});
it("archiv a prázdné projekty nepovažuje za problém", () => {
  expect(
    projectBrief(
      { ...p, status: "archived" },
      [task(1, { dueDate: "2020-01-01" })],
      today,
    ).issues,
  ).toEqual([]);
  expect(projectBrief(p, [], today).reasons).toEqual([]);
});
