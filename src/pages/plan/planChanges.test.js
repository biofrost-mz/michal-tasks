import { expect, it } from "vitest";
import { assign } from "./model.js";
import { snapshot, planChanges, undoPlan } from "./planChanges.js";

const date = "2026-12-29";
it("neposílá výchozí hodnoty ani jiné úkoly ze staršího plánu", () => {
  const base = snapshot({ plan: { dates: { a: { date }, b: { date } } } });
  expect(planChanges(base, base.plan)).toEqual([]);
  expect(planChanges(base, assign(base.plan, [{ id: "a" }]))).toEqual([
    { field: "dates", item: "a", before: { date }, after: null },
  ]);
});

it("vrácení přesunu a kapacity zachová souběžnou rezervaci i jiný úkol", () => {
  const base = snapshot({ plan: {} });
  const next = assign({ ...base.plan, capacity: 300 }, [{ id: "a", date }]);
  const changes = planChanges(base, next);
  expect(changes).toHaveLength(2);
  const remote = { exceptions: { [date]: { block: 20 } }, dates: { b: { date } } };
  const saved = snapshot({ plan: { ...remote, capacity: 300, dates: { ...remote.dates, ...next.dates } } });
  expect(undoPlan(saved.plan, base.plan, changes)).toEqual(snapshot({ plan: remote }).plan);
  expect(saved.plan.dates.a.date).toBe(date);
});

it("porovnává výjimky pro jednotlivé dny včetně původních údajů", () => {
  const base = snapshot({ plan: { exceptions: { [date]: { minutes: 0 } } } });
  expect(planChanges(base, { ...base.plan, exceptions: {} })).toEqual([
    { field: "exceptions", item: date, before: { minutes: 0 }, after: null },
  ]);
});
