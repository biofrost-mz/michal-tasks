import { it, expect } from "vitest";
import { taskGraph } from "../insights/graph.js";
import {
  overview,
  readyReason,
  nextTasks,
  predecessor,
  routine,
  appendSteps,
  promises,
  reviewFinish,
} from "./flow.js";
const today = "2026-12-31";
const a = {
  id: "a",
  title: "Připravit nabídku rekonstrukce",
  projectId: "p",
  workspaceId: "w",
  status: "doing",
};
const b = {
  ...a,
  id: "b",
  title: "Odeslat nabídku rekonstrukce",
  projectId: "other",
  status: "todo",
};
const c = { ...a, id: "c", title: "Zkontrolovat nabídku rekonstrukce" };
const done = { ...a, status: "done", completedAt: today };
function graph(tasks, ids = []) {
  return {
    ...taskGraph(
      tasks,
      ids.map(([task_id, prerequisite_id]) => ({ task_id, prerequisite_id })),
    ),
    loaded: true,
  };
}
it("only frees work after the final prerequisite, excluding waiting and finished tasks", () => {
  const g = graph(
    [done, b, c],
    [
      ["b", "a"],
      ["b", "c"],
    ],
  );
  expect(nextTasks(done, g)).toEqual([]);
  expect(nextTasks(c, g)).toEqual([b]);
  expect(readyReason(b, g, today)).toBe("");
  for (const status of ["waiting", "done", "deleted"])
    expect(
      nextTasks(done, graph([done, { ...b, status }], [["b", "a"]])),
    ).toEqual([]);
});
it("shows only recent handoffs and fails closed on graph errors", () => {
  const g = graph([done, b], [["b", "a"]]);
  expect(overview([done, b], g, today, "u").ready).toEqual([b]);
  expect(readyReason(b, g, "2027-01-09")).toBe("");
  expect(readyReason(b, { ...g, error: true }, today)).toBe("");
});
it("does not mistake an incoming reply for completion", () => {
  const reply = {
    ...a,
    phases: [{ reply: { action: "received" }, date: today }],
  };
  const g = graph([reply, b], [["b", "a"]]);
  expect(overview([reply, b], g, today, "u").ready).toEqual([reply]);
  expect(readyReason({ ...reply, status: "waiting" }, g, today)).toBe("");
});
it("suggests a preceding step across projects but never crosses spaces or creates cycles", () => {
  const g = graph([a, b]);
  expect(predecessor(b, [a], g)?.task).toBe(a);
  expect(predecessor(a, [b], g)).toBeNull();
  expect(predecessor(b, [{ ...a, workspaceId: "x" }], g)).toBeNull();
  for (const edge of [
    [["a", "b"]],
    [["b", "a"]],
    [
      ["c", "b"],
      ["a", "c"],
    ],
  ])
    expect(predecessor(b, [a], graph([a, b, c], edge))).toBeNull();
});
it("recognizes an explicit prerequisite even if the titles share no terms", () => {
  expect(
    predecessor(
      { ...a, description: "Nejdřív sehnat souhlas." },
      [{ ...b, title: "Sehnat souhlas" }],
      graph([a, b]),
    ).task.id,
  ).toBe("b");
});
it("keeps personal promises separate from waiting and closed entries", () => {
  const t = {
    ...a,
    status: "waiting",
    waitingFor: "Jan",
    phases: [
      { id: "1", text: "Poslat", pledge: { owner: "u", day: today } },
      { id: "2", pledge: { owner: "x" } },
      { id: "3", pledge: { owner: "u", closed: 1 } },
    ],
  };
  expect(promises(t, "u").map((x) => x.id)).toEqual(["1", "waiting"]);
  expect(promises({ ...t, status: "done" }, "u").map((x) => x.id)).toEqual([
    "1",
  ]);
});
it("summarizes unfinished steps, promises, waiting and dependent work before completing", () => {
  const t = {
    ...a,
    status: "waiting",
    subtasks: [{ done: false }, { done: true }],
    phases: [{ id: "1", pledge: { owner: "u" } }],
  };
  const text = reviewFinish(t, graph([t, b], [["b", "a"]]), "u");
  for (const word of ["podúkolů: 1", "čekáš", "sliby: 1", b.title])
    expect(text).toContain(word);
  expect(reviewFinish(a, graph([a]), "u")).toBe("");
});
it("requires distinct completed examples and appends missing steps only", () => {
  const step = { text: "Porovnat ceny", done: true };
  const t = {
    ...done,
    id: "d",
    subtasks: [step, step, { text: "Nedokončeno", done: false }],
  };
  expect(routine(a, [t, t, { ...t, id: "f", projectId: "z" }])).toBeNull();
  const other = { ...t, id: "e" };
  expect(routine(a, [t, other])).toEqual([{ text: step.text, count: 2 }]);
  expect(
    appendSteps({ ...a, subtasks: [step] }, [{ text: "POROVNAT CENY!" }]),
  ).toEqual({});
  expect(appendSteps(done, [step])).toEqual({});
});
