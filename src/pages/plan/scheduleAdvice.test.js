import { expect, it } from "vitest";
import { scheduleAdvice, postponements } from "./scheduleAdvice.js";
import { normalizePlan, seq } from "./model.js";

const [mon, tue] = seq("2026-12-28", 2);
const plan = normalizePlan({ capacity: 90, exceptions: { [mon]: { block: 15 } } });
const task = { id: "z", min: 60, s: 0 };
const moved = { field: "dates", item: "z", old_value: { date: mon }, new_value: { date: tue } };
const advice = (pending, tasks = [], history = []) => scheduleAdvice(tasks, pending, plan, [mon, tue], mon, history);

it("počítá jen přesun na pozdější den", () => {
  expect(postponements([moved, { ...moved, new_value: null }, { ...moved, old_value: null },
    { ...moved, new_value: { date: mon, locked: true } }, { ...moved, old_value: { date: tue }, new_value: { date: mon } },
    { ...moved, field: "exceptions" }]).get("z")).toBe(1);
});

it("započte rezervaci i úkol bez odhadu z jiného projektu", () => {
  const occupied = [{ id: "other", date: mon, p: 2, min: 0 }];
  const { proposed, groups } = advice([task,{ ...task, id:"b", min:45 }], occupied);
  expect(proposed.find((t) => t.id === "z").date).toBe(tue);
  expect(groups[0]).toMatchObject({ date: mon, limit: 75, booked: 30, estimated: 1 });
});

it("odklady rozhodují až po termínu a prioritě", () => {
  const other = { ...task, id: "a" };
  const first = (t) => advice([task, t], [], [moved]).proposed[0].id;
  expect(first(other)).toBe("z");
  expect(first({ ...other, priority: "high" })).toBe("a");
  expect(first({ ...other, due: mon })).toBe("a");
});

it("neposouvá termín, nevkládá čekající ani zamčené úkoly a vysvětlí vynechání", () => {
  const { proposed, skipped } = advice([{ ...task, due: mon, min: 90 }, { ...task, id: "b", min: 0 },
    { ...task, id: "c", locked: true }, { ...task, id: "d", s: 2 }]);
  expect(proposed).toEqual([]);
  expect(skipped.map((s) => s.reason)).toEqual(["Do termínu se nevejde","Chybí odhad"]);
});
