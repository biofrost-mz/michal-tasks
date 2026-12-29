import { it, expect } from "vitest";
import {
  dailyProfile,
  recordDailyChoice,
  readLearning,
  soleMember,
} from "./dailyLearning.js";
import { dailyFocus } from "./dailyFocus.js";
import { taskGraph } from "./graph.js";

const today = "2026-03-30";
const task = (id, patch = {}) => ({
  id,
  title: "Kontrola faktury",
  createdAt: "2026-03-01",
  workspaceId: "a",
  projectId: "p",
  status: "todo",
  ...patch,
});
const completed = Array.from({ length: 3 }, (_, i) =>
  task("h" + i, {
    completedAt: i === 0 ? "2026-03-28" : "2026-03-29T22:15:00Z",
    status: "done",
  }),
);
const dates = Object.fromEntries(completed.map((t) => [t.id, { date: today }]));
function fixture(extra = {}) {
  const tasks = [
    ...completed,
    task("a", { projectId: "q", title: "Doplnit popis" }),
    task("z"),
    ...(extra.more || []),
  ];
  const rows = [
    ...tasks.map((t) => ({ ...t, type: "task", due: t.dueDate })),
    ...["p", "q"].map((id) => ({
      type: "project",
      id,
      title: id,
      status: "active",
    })),
  ];
  return {
    tasks,
    rows,
    space: "a",
    events: [],
    today,
    plan: { capacity: 300, dates },
    learning: readLearning({ enabled: true }),
    graph: taskGraph(tasks, []),
    entries: [],
    ...extra,
  };
}
it("vyžaduje výslovné zapnutí a bez něj zachová pořadí", () => {
  const data = fixture({ learning: readLearning({ enabled: 1 }) });
  expect(dailyProfile(data)).toBeNull();
  expect(dailyFocus(data).focus[0].row.id).toBe("a");
  expect(recordDailyChoice(data.learning, {}, [])).toBeNull();
});
it("rozpozná opakování českých tvarů a odůvodní změnu pořadí", () => {
  const data = fixture();
  const profile = dailyProfile(data);
  expect(profile.totals.done).toBe(3);
  expect(
    profile.score(
      task("other", { title: "Kontrola fakturami", projectId: "q" }),
    ).value,
  ).toBe(2);
  expect(dailyFocus(data).focus[0]).toMatchObject({
    row: { id: "z" },
    reason: expect.stringMatching(/Podobné úkoly za 60 dní · 3 hotovo/),
  });
});
it("nevytlačí dnešní, ručně plánované ani důležitější úkoly", () => {
  for (const patch of [
    { dueDate: today },
    { priority: "high" },
    { priority: "medium" },
    { dueDate: "2026-04-01" },
  ]) {
    const data = fixture({
      more: [task("b", { projectId: "q", title: "Jiný úkol", ...patch })],
    });
    expect(dailyFocus(data).focus[0].row.id).toBe("b");
  }
  const data = fixture({
    plan: {
      capacity: 300,
      dates: {
        ...dates,
        a: { date: today, order: 1 },
        z: { date: today, order: 2 },
      },
    },
  });
  expect(dailyFocus(data).focus.map((i) => i.row.id)).toEqual(["a", "z"]);
});
it("vynechá cizí prostor, vyloučené úkoly, stará dokončení a práci mimo osobní Plán", () => {
  const data = fixture();
  data.tasks = data.tasks.map((t) =>
    t.id === "h0"
      ? { ...t, workspaceId: "b" }
      : t.id === "h1"
        ? { ...t, completedAt: "2025-01-01" }
        : t,
  );
  data.rows = data.rows.filter((r) => r.id !== "h2");
  expect(dailyProfile(data).totals.done).toBe(0);
  expect(dailyProfile(fixture({ plan: { dates: {} } })).totals.done).toBe(0);
});
it("za přijatý tip považuje jen potvrzenou původní volbu a omezuje velikost", () => {
  const p = { date: today, keys: ["task/a", "task/b", "task/c"] };
  const old = readLearning({
    enabled: true,
    accepted: Array.from({ length: 105 }, (_, i) => ({
      id: String(i),
      date: today,
    })),
  });
  const next = recordDailyChoice(old, p, [
    { id: "a", date: today },
    { id: "b", date: "2026-03-31" },
    { id: "d", date: today },
  ]);
  expect(next.accepted).toHaveLength(100);
  expect(next.accepted[0]).toEqual({ id: "a", date: today });
  expect(next.accepted[1].id).toBe("0");
  expect(recordDailyChoice(old, null, [])).toBeNull();
  expect(recordDailyChoice(old, p, [])).toBeNull();
  expect(dailyProfile(fixture({ learning: next })).totals.accepted).toBe(0);
  expect(
    dailyProfile(
      fixture({ learning: next, plan: { dates: { a: { date: today } } } }),
    ).totals.accepted,
  ).toBe(1);
});
it("počítá různé odložené úkoly a nepoužije staré přesuny", () => {
  const more = ["d", "e", "f"].map((id) => task(id, { projectId: "q" }));
  const events = more.map((t) => ({
    item: t.id,
    field: "dates",
    occurred_at: t.id === "d" ? "2026-03-29" : today,
    old_value: { date: "2026-03-29" },
    new_value: { date: today },
  }));
  const profile = dailyProfile(
    fixture({
      more,
      events: [
        ...events,
        events[0],
        { ...events[0], item: "z", occurred_at: "2025-03-20" },
      ],
    }),
  );
  expect(profile.totals.delayed).toBe(3);
  expect(
    profile.score(task("g", { projectId: "q", title: "Jiné" })).value,
  ).toBe(-1);
});
it("jeden hromadný den nezaloží návyk a neplatné dokončení se nepočítá", () => {
  const data = fixture();
  data.tasks = data.tasks.map((t) => ({ ...t, completedAt: today }));
  const batch = dailyProfile(data);
  expect(batch.totals.done).toBe(3);
  expect(batch.hasPattern).toBe(false);
  expect(batch.score(task("new")).value).toBe(0);
  data.tasks[0].createdAt = today;
  data.tasks[1].createdAt = "2026-04-02";
  data.tasks[2].createdAt = null;
  expect(dailyProfile(data).totals.done).toBe(0);
});
it("vlastní práce mimo Plán ovlivní jen fráze v osobním prostoru", () => {
  const data = fixture({ soloUser: "me", plan: { dates: {} } });
  data.tasks = data.tasks.map((t) => ({ ...t, createdBy: "me" }));
  const profile = dailyProfile(data);
  expect(profile.outsidePlan).toBe(3);
  expect(profile.leaders).toEqual([]);
  expect(profile.score(task("new")).value).toBe(2);
  expect(profile.score(task("new", { title: "Jiný název" })).value).toBe(0);
  data.tasks[0].assigneeUserId = "other";
  data.tasks[1].createdBy = "other";
  expect(dailyProfile(data).outsidePlan).toBe(1);
  expect(dailyProfile({ ...data, soloUser: null }).outsidePlan).toBe(0);
  const app = { userId: "me", workspaceMembers: [{ userId: "me" }] };
  expect(soleMember(app)).toBe("me");
  expect(soleMember({ ...app, workspaceMembers: [] })).toBeNull();
  expect(
    soleMember({
      ...app,
      workspaceMembers: [...app.workspaceMembers, { userId: "b" }],
    }),
  ).toBeNull();
});
it("při slabém vzorku zachová i původní pořadí smíšených priorit", () => {
  const data = fixture({
    plan: { capacity: 300, dates: {} },
    more: [task("b", { priority: "medium" })],
  });
  expect(dailyFocus(data)).toEqual(
    dailyFocus({ ...data, learning: undefined }),
  );
});
