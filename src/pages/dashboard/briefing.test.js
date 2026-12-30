import { it, expect } from "vitest";
import { taskGraph } from "../../insights/graph.js";
import { projectRisks } from "../tags/relationships.js";
import { briefing, changesSince } from "./briefing.js";

const today = "2026-12-30";
const task = (id, props = {}) => ({ id, status: "todo", ...props });
const planned = (id, props) =>
  task(id, { planDay: today, inToday: true, ...props });
const edge = (prior, id) => ({ task_id: id, prerequisite_id: prior });
function run(tasks, edges = [], options = {}) {
  return briefing({
    tasks,
    graph: { ...taskGraph(tasks, edges), loaded: true },
    today,
    events: [],
    risks: [],
    canMove: true,
    historyReady: true,
    visible: () => true,
    ...options,
  });
}

it("upřednostní poslední překážku před zítřejším termínem, vynechá blokované a skryté úkoly", () => {
  const tasks = [
    planned("a"),
    task("b"),
    task("c", { dueDate: "2026-12-31" }),
    task("d", { skipDay: today }),
    task("e", { planDay: "2027-01-01" }),
    task("f"),
  ];
  const result = run(tasks, [edge("b", "c")], { visible: (id) => id !== "f" });
  expect(result.picks.map((t) => t.id)).toEqual(["b", "a"]);
  expect(result.impact.get("b").urgent).toBe(true);
  expect(
    run(tasks, [edge("b", "c"), edge("a", "c")]).impact.get("b").unlocks,
  ).toBe(0);
});
it("čekání se vrátí až v den domluvené kontroly", () => {
  const waiting = (checkOn) =>
    task(checkOn, {
      status: "waiting",
      waitingFor: "Petr",
      waitingContext: { summary: "Petr", checkOn },
    });
  expect(
    run([
      waiting(today),
      waiting("2026-12-31"),
      planned("a"),
      task("b", { due: today }),
    ]).picks.map((t) => t.id),
  ).toEqual(["b", today, "a"]);
});
const busy = [
  planned("a", { locked: true }),
  planned("b", { starred: true }),
  planned("c", { priority: "high" }),
  planned("d", { due: "2027-01-02" }),
  planned("e"),
];
it("nabídne jen bezpečný přesun mimo hlavní výběr a pouze při větší zátěži", () => {
  const { picks, later } = run(busy);
  expect(later).toEqual([busy[4]]);
  expect(picks).not.toContainEqual(busy[4]);
  expect(run(busy.slice(-3)).later).toEqual([]);
  expect(run(busy, [edge("e", "a")]).later).toEqual([]);
  const moved = {
    field: "dates",
    item: "e",
    old_value: { date: "2026-12-29" },
    new_value: { date: today },
  };
  for (const options of [
    { events: [moved, moved] },
    { historyReady: false },
    { canMove: false },
    { graph: taskGraph(busy, []) },
  ])
    expect(run(busy, [], options).later).toEqual([]);
});
it("na první návštěvě nezobrazí historii a pak zobrazí jednu změnu na úkol", () => {
  const tasks = [
    task("old", { updatedAt: 10 }),
    task("new", { createdAt: 11 }),
    task("reply", { phases: [{ reply: {}, date: 12 }] }),
    task("done", { status: "done", completedAt: 13 }),
    task("edit", { updatedAt: 14 }),
  ];
  expect(changesSince(tasks, 0)).toEqual([]);
  expect(changesSince(tasks, 10).map((i) => i.label)).toEqual([
    "Upraveno",
    "Dokončeno",
    "Nová odpověď",
    "Nový úkol",
  ]);
});
it("projekt bez pohybu musí mít otevřený úkol a alespoň 14 dní bez změny", () => {
  const projects = ["a", "b", "c"].map((id) => ({ id, status: "active" }));
  const tasks = projects.map((p) =>
    task(p.id, {
      projectId: p.id,
      updatedAt: Date.parse(p.id === "a" ? "2026-12-17" : "2026-12-16"),
      status: p.id === "c" ? "done" : "todo",
    }),
  );
  const risks = projectRisks(projects, tasks, [], today, taskGraph(tasks, []));
  expect(run(tasks, [], { risks }).stalled.map((r) => r.project.id)).toEqual([
    "b",
  ]);
});

it("po dvou tipech bez reakce dá prostor jinému úkolu, ale chrání závazky", () => {
  const a = task("a"),
    b = task("b"),
    cooled = new Set(["a"]);
  const tips = (items, edges = []) => run(items, edges, { cooled }).picks;
  expect(tips([a, b])).toEqual([b]);
  expect(tips([a])).toEqual([a]);
  for (const extra of [
    { starred: true },
    { priority: "high" },
    { due: today },
    { planDay: today },
    { status: "doing" },
  ]) {
    const protectedTask = { ...a, ...extra };
    expect(tips([protectedTask, b])).toContainEqual(protectedTask);
  }
  expect(tips([a, b, task("c")], [edge("a", "c")])).toContainEqual(a);
});
