import { expect, it } from "vitest";
import { taskGraph } from "../../insights/graph.js";
import { overviewLearning } from "./overviewLearning.js";
import { briefing } from "./briefing.js";

const today = "2026-12-30";
const task = (id, extra = {}) => ({
  id,
  title: id,
  workspaceId: "w",
  status: "todo",
  ...extra,
});
const history = [1, 2, 3].map((i) =>
  task("h" + i, {
    status: "done",
    projectId: "p",
    createdAt: "2026-11-02",
    completedAt: "2026-12-2" + i,
    title: "Kontrola faktury",
  }),
);
const a = task("a"),
  b = task("b", { projectId: "p" });
const app = {
  userId: "me",
  activeWorkspaceId: "w",
  projects: [{ id: "p", status: "active", name: "Web" }],
  tasks: [a, b, ...history],
};
const choices = history.map((t) => ({
  kind: "ready",
  ids: [t.id],
  accepted: true,
  day: t.completedAt,
}));
const memory = {
  learning: { enabled: true, accepted: [] },
  signalChoices: choices,
};
const dates = Object.fromEntries(
  history.map((t) => [t.id, { date: t.completedAt }]),
);
function learn(overrides = {}) {
  return overviewLearning({
    app,
    memory,
    today,
    plan: { dates: {} },
    events: [],
    ...overrides,
  });
}
function picks(tasks, personalize, edges = []) {
  return briefing({
    tasks,
    graph: { ...taskGraph(tasks, edges), loaded: true },
    today,
    events: [],
    risks: [],
    visible: () => true,
    historyReady: true,
    canMove: true,
    personalize,
  });
}
it("přebírá opakovaná přijetí i odmítnutí odblokovaných úkolů a umožní porovnání", () => {
  const edges = [{ task_id: b.id, prerequisite_id: "h1" }];
  const result = picks(app.tasks, learn(), edges);
  expect(result.picks).toEqual([b, a]);
  expect(result.comparison.original).toEqual([a, b]);
  expect(result.comparison.reasons[0].reason).toMatch(/přijímáš/);
  const negative = learn({
    memory: {
      ...memory,
      signalChoices: choices.map((c) => ({ ...c, accepted: false })),
    },
  });
  const other = picks(app.tasks, negative, [
    { task_id: a.id, prerequisite_id: "h1" },
  ]);
  expect(other.picks).toEqual([b, a]);
  expect(other.comparison.reasons[0].reason).toMatch(/odmítáš/);
});
it("převezme vzor projektu z Plánu i shodu frází bez záznamů o podnětech", () => {
  const similar = task("c", { title: "Kontrola faktury" });
  const score = learn({
    memory: { learning: memory.learning },
    plan: { dates },
    app: { ...app, tasks: [...app.tasks, similar] },
  });
  expect(picks([a, b, similar], score).picks).toEqual([similar, b, a]);
});
it("bez souhlasu, dostatku dat nebo s cizí historií se pořadí nemění", () => {
  for (const patch of [
    { busy: true },
    { notice: "chyba" },
    { learning: { enabled: false } },
    { signalChoices: choices.slice(0, 2) },
    { signalChoices: choices.map((c) => ({ ...c, day: today })) },
    { signalChoices: choices.map((c) => ({ ...c, day: "2026-01-01" })) },
  ]) {
    expect(learn({ memory: { ...memory, ...patch } })).toBeNull();
  }
  expect(learn({ app: { ...app, activeWorkspaceId: "other" } })).toBeNull();
  expect(
    learn({ app: { ...app, projects: [{ id: "p", status: "archived" }] } }),
  ).toBeNull();
});
it("učení nepřebije závazky ani priority a nemění nabídku odkladu", () => {
  const prefer = (t) => ({ value: t.id === "b" ? 3 : 0, reason: "Test" });
  for (const props of [
    { due: today },
    { due: "2026-12-29" },
    { due: "2026-12-31" },
    { priority: "high" },
    { starred: true },
    { planDay: today, inToday: true },
    { locked: true },
    { status: "doing" },
  ]) {
    const tasks = [{ ...a, ...props }, b];
    expect(picks(tasks, prefer).picks).toEqual(picks(tasks, null).picks);
    expect(picks(tasks, prefer).comparison).toBeFalsy();
  }
  const tasks = ["a", "b", "c", "d", "e"].map((id) =>
    task(id, { planDay: today, inToday: true }),
  );
  expect(picks(tasks, prefer)).toEqual(picks(tasks, null));
});

it("nabídne prioritu mimo Plán bez vytlačení oblíbených a rozpracovaných úkolů", () => {
  const group = ["a", "b", "c"].map((id) =>
    task(id, { status: "doing", priority: "medium" }),
  );
  const urgent = task("x", { priority: "high", createdBy: "me" });
  const done = history.map((t) => ({ ...t, createdBy: "me", title: t.id }));
  const run = (past, extra = {}, members = [{ userId: "me" }]) => {
    const tasks = [...group, { ...urgent, ...extra }, ...past];
    return picks(
      tasks,
      learn({
        app: { ...app, tasks, workspaceMembers: members },
        memory: { learning: memory.learning },
      }),
    );
  };
  expect(run(done).picks).toEqual(group);
  expect(run(done).alternative).toEqual(urgent);
  expect(run(done.slice(1)).alternative).toBeUndefined();
  expect(
    run(done.map((t) => ({ ...t, completedAt: "2026-12-22" }))).alternative,
  ).toBeUndefined();
  expect(
    run(done, {}, [{ userId: "me" }, { userId: "other" }]).alternative,
  ).toBeUndefined();
  for (const props of [
    { assigneeUserId: "other" },
    { starred: true },
    { planDay: "2027-01-02" },
    { due: "2027-01-03" },
    { locked: true },
    { skipDay: today },
    { priority: "medium" },
  ])
    expect(run(done, props).alternative).toBeUndefined();
});
