import { expect, it } from "vitest";
import {
  assign,
  available,
  balance,
  carried,
  clock,
  dayFlow,
  load,
  placeInDay,
  nextFreeDay,
  spread,
  normalizePlan,
  seq,
  suggest,
  tasksCount,
} from "./model.js";

const [mon, tue, wed] = seq("2026-03-30", 3);
const task = { id: "a", s: 0, min: 60, p: 0 };
it("keeps civil days across daylight saving and subtracts reservations only once", () => {
  const days = seq("2026-03-28", 3);
  expect(days).toEqual(["2026-03-28", "2026-03-29", mon]);
  expect(available(days[1], 360)).toBe(0);
  expect(
    available(days[1], 360, { [days[1]]: { minutes: 120, block: 30 } }),
  ).toBe(90);
  expect(available(mon, 60, { [mon]: { block: 120 } })).toBe(0);
});
it("suggests only estimated, movable tasks within deadlines and across shared capacity", () => {
  const tasks = [
    task,
    { ...task, id: "b", due: tue },
    { ...task, id: "c", min: 0 },
    { ...task, id: "d", p: 1, date: mon },
    { ...task, id: "e", locked: true },
    { ...task, id: "f", due: mon },
    ...[1, 2, 3].map((s) => ({ ...task, id: String(s), s })),
  ];
  expect(
    suggest(tasks, [mon, tue, wed], 60, {}, mon).map((t) => [t.id, t.date]),
  ).toEqual([
    ["b", tue],
    ["a", wed],
  ]);
  expect(suggest([task], [mon], 60, {}, tue)).toEqual([]);
});
it("can exchange tasks without moving locked tasks or touching other projects", () => {
  const a = { ...task, date: mon },
    b = { ...task, id: "b", min: 30, date: tue };
  const base = [a, { ...b, id: "c", date: mon, locked: true }];
  const moves = balance([...base, b], [mon, tue], 60, {}, 0, mon);
  expect(moves).toEqual([
    { ...a, date: tue },
    { ...b, date: mon },
  ]);
  expect(load([base[1], ...moves], mon)).toBe(60);
  expect(
    balance([...base, { ...b, p: 1 }], [mon, tue], 60, {}, 0, mon),
  ).toEqual([]);
  expect(
    balance([{ ...a, due: mon }, base[1], b], [mon, tue], 60, {}, -1, mon),
  ).toEqual([]);
});
it("ignores malformed dates and preserves the previous schedule on unplanning", () => {
  const plan = normalizePlan({
    dates: { a: { date: mon, locked: true }, b: { date: "2026-02-31" } },
    capacity: -1,
  });
  expect(assign(plan, [task]).dates).toEqual({});
  expect(plan.dates).toEqual({ a: { date: mon, locked: true } });
  expect(plan.capacity).toBe(360);
});

it("declines Czech counts", () => {
  expect([0, 1, 2, 4, 5, 22].map(tasksCount)).toEqual([
    "0 úkolů",
    "1 úkol",
    "2 úkoly",
    "4 úkoly",
    "5 úkolů",
    "22 úkolů",
  ]);
});

it("uses configured working days while preserving old plans and daily exceptions", () => {
  const saturday = "2026-04-04";
  const old = normalizePlan({ capacity: 360 });
  expect(old.weekdays).toEqual([1, 2, 3, 4, 5]);
  const plan = normalizePlan({ weekdays: [6, 6, 2, 8, "1"] });
  expect(plan.weekdays).toEqual([6, 2]);
  expect(available(mon, 360, {}, plan.weekdays)).toBe(0);
  expect(available(saturday, 360, {}, plan.weekdays)).toBe(360);
  expect(
    available(saturday, 360, { [saturday]: { minutes: 0 } }, plan.weekdays),
  ).toBe(0);
  expect(
    suggest([task], [mon, saturday], 360, {}, mon, plan.weekdays)[0].date,
  ).toBe(saturday);
});

it("prioritizes higher priority tasks sharing a deadline without exceeding daily capacity", () => {
  const low = { ...task, id: "a", due: tue, priority: "low" };
  const high = { ...task, id: "z", due: tue, priority: "high" };
  expect(suggest([low, high], [mon], 60, {}, mon)).toEqual([
    { ...high, date: mon },
  ]);
});

it("lays the day out from order and estimates and finishes at a real time", () => {
  const list = [
    { ...task, id: "b", order: 1, min: 90 },
    { ...task, id: "a", order: 0 },
    { ...task, id: "done", s: 3 },
    { ...task, id: "c", min: 0, order: 2 },
  ];
  const day = dayFlow(list, 480);
  expect(day.rows.map((t) => [t.id, clock(t.from), clock(t.to), t.guess])).toEqual([
    ["a", "8:00", "9:00", false],
    ["b", "9:00", "10:30", false],
    ["c", "10:30", "11:00", true],
  ]);
  expect(clock(day.end)).toBe("11:00");
});
it("flows around tasks with a fixed start and reports their collisions", () => {
  const day = dayFlow(
    [
      { ...task, id: "call", at: 540, min: 30 },
      { ...task, id: "clash", at: 555, min: 30 },
      { ...task, id: "long", order: 0, min: 90 },
      { ...task, id: "short", order: 1, min: 30 },
    ],
    480,
  );
  expect(day.rows.map((t) => [t.id, t.from, t.clash])).toEqual([
    ["call", 540, false],
    ["clash", 555, true],
    ["long", 585, false],
    ["short", 675, false],
  ]);
});
it("never plans remaining work into hours that have already passed", () => {
  const day = dayFlow([task, { ...task, id: "fixed", at: 480 }], 480, 613);
  expect(day.rows.map((t) => [t.id, t.from])).toEqual([["fixed", 480], ["a", 615]]);
  expect(dayFlow([], 480).end).toBe(null);
});
it("orders a day by hand and keeps the order and fixed start when saved", () => {
  const list = ["a", "b", "c"].map((id) => ({ ...task, id, date: mon }));
  expect(placeInDay(list, list[2], mon, "a").map((t) => [t.id, t.order])).toEqual([["c", 0], ["a", 1], ["b", 2]]);
  expect(placeInDay(list, list[0], mon, null).map((t) => t.id)).toEqual(["b", "c", "a"]);
  const other = { ...task, id: "x", date: tue };
  const plan = assign({ dates: {} }, placeInDay(list, { ...other, at: 600 }, mon, "b"));
  expect(plan.dates.x).toEqual({ date: mon, locked: false, at: 600, order: 1 });
  expect(normalizePlan(plan).dates.x).toEqual(plan.dates.x);
  expect(normalizePlan({ dates: { x: { date: mon, at: 2000, order: -1 } } }).dates.x).toEqual({ date: mon, locked: false });
  expect([normalizePlan({}).start, normalizePlan({ start: 540 }).start, normalizePlan({ start: "9" }).start]).toEqual([480, 540, 480]);
});
it("finds unfinished work from past days and spreads it into free capacity", () => {
  const old = [
    { ...task, id: "due", date: mon, due: mon, locked: true },
    { ...task, id: "doing", date: mon, s: 1 },
    { ...task, id: "done", date: mon, s: 3 },
    { ...task, id: "today", date: tue },
    { ...task, id: "nocost", date: mon, min: 0 },
  ];
  expect(carried(old, tue).map((t) => t.id)).toEqual(["due", "doing", "nocost"]);
  const moves = spread(old, [tue, wed], 120, {}, tue);
  expect(moves.map((t) => [t.id, t.date, t.locked])).toEqual([
    ["due", tue, false],
    ["doing", wed, false],
    ["nocost", tue, false],
  ]);
});

it("finds the first future day with capacity, accounting for reservations and existing bookings", () => {
  const plan = normalizePlan({
    capacity: 120,
    dates: { a: { date: wed }, other: { date: tue } },
    exceptions: { [wed]: { block: 75 } },
  });
  const tasks = [task, { id: "other", min: 90 }];
  expect(nextFreeDay(plan, tasks, task, mon)).toBe("2026-04-02");
  expect(nextFreeDay(plan, tasks, { ...task, min: 0 }, mon)).toBe(tue);
  expect(nextFreeDay(plan, tasks, { ...task, min: 180 }, mon)).toBeNull();
  expect(nextFreeDay(normalizePlan({ capacity: 120 }), tasks, task, "2026-04-03")).toBe("2026-04-06");
});
