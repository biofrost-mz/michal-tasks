import { expect, it } from "vitest";
import {
  assign,
  available,
  balance,
  load,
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
