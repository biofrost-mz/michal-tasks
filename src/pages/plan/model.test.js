import { expect, it } from "vitest";
import {
  assign,
  available,
  balance,
  load,
  normalizePlan,
  seq,
  suggest,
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
