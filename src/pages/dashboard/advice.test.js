import { expect, it } from "vitest";
import { morning, reviewItems, nextWeek } from "./advice.js";
import { FOLLOWUP_PHASE_PREFIX } from "../../services/followupService.js";
import { normalizePlan } from "../plan/model.js";

const friday = "2027-01-08", monday = "2027-01-11";
const task = (id, fields={}) => ({ id, min: 45, status: "todo", ...fields });
const moves = Array.from({length:3}, () => ({
  field:"dates", item:"a", old_value:{date:friday}, new_value:{date:monday},
}));
const event = (id, status, date) => ({task_id:id,new_value:status,occurred_at:date+"T10:00:00Z"});

it("vybere nejvýše tři priority a nepřepisuje budoucí plán ani vyřazení", () => {
  const list = [task("a"), task("b",{due:friday}), task("c",{inToday:true}),task("d",{due:"2027-01-07"}),
    task("e",{status:"waiting",due:friday}),task("f",{status:"done",due:friday}),
    task("g",{due:friday,skipDay:friday}),task("h",{due:friday,planDay:monday})];
  expect(morning(list,friday).map(t=>t.id)).toEqual(["d","b","c"]);
});

it("tři přesuny dávají jediný návrh i u dlouho rozpracovaného úkolu", () => {
  const a=task("a",{status:"doing"});
  const states=[event("a","doing","2027-01-01")];
  expect(reviewItems([a],friday,moves,states).map(r=>r.kind)).toEqual(["split"]);
  expect(reviewItems([a],friday,moves.slice(1),states)[0]).toMatchObject({kind:"stale",age:7,exact:true});
  expect(reviewItems([task("a",{status:"done"})],friday,moves,states)).toEqual([]);
});

it("bere nejnovější přechod do stavu a po připomenutí počká další tři dny", () => {
  const states=[event("a","waiting","2027-01-05"),event("a","waiting","2026-12-01")];
  const a=task("a",{status:"waiting", updatedAt:Date.parse(friday)});
  expect(reviewItems([a],friday,[],states)[0]).toMatchObject({kind:"waiting",age:3});
  expect(reviewItems([a],"2027-01-07",[],states)).toEqual([]);
  a.phases=[{date:Date.parse("2027-01-07"),text:FOLLOWUP_PHASE_PREFIX+" (Eva)"}];
  expect(reviewItems([a],friday,[],states)).toEqual([]);
  expect(reviewItems([a],"2027-01-10",[],states)[0]).toMatchObject({age:3,reminded:true});
});

it("při chybějící historii používá úpravy a pražská data včetně změny času", () => {
  const a=task("a",{status:"doing",updatedAt:"2026-03-26T23:10:00Z"});
  expect(reviewItems([a],"2026-04-03",[],[])[0]).toMatchObject({kind:"stale",age:7,exact:false});
  expect(reviewItems([task("b",{status:"waiting"})],friday,[],[])).toEqual([]);
});

it("páteční návrh začíná v pondělí a respektuje termín, rezervace a pevné dny", () => {
  const plan=normalizePlan({capacity:120,exceptions:{[monday]:{block:30}},dates:{held:{date:monday,locked:true}}});
  const result=nextWeek([task("a"),task("b",{due:monday}),task("c",{inToday:true}),
    task("held",{min:60}),task("late",{due:friday}),task("done",{status:"done"})],plan,friday,[]);
  expect(result.days).toHaveLength(7);
  expect(result.days[0]).toBe(monday);
  expect(result.proposed.map(t=>[t.id,t.date])).toEqual([["a","2027-01-12"]]);
  expect(result.skipped.map(t=>t.task.id)).toEqual(["b"]);
  expect(nextWeek([],plan,"2026-12-28",[]).days[0]).toBe("2027-01-04");
});
