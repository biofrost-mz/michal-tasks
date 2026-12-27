import { expect, it } from "vitest";
import { normalizePlan, seq } from "../plan/model.js";
import { overloadedDays } from "./overload.js";

const [mon, tue, wed, thu, fri, sat, sun, next] = seq("2026-12-28", 8);
const task = (id, min, extra = {}) => ({ id, min, status: "todo", ...extra });
function check(tasks, dates, exceptions = {}, done = []) {
  const plan = normalizePlan({ capacity: 120, exceptions, dates: Object.fromEntries(
    Object.entries(dates).map(([id, value]) => [id, typeof value === "string" ? {date:value} : value])) });
  return overloadedDays(plan, tasks, done, mon);
}

it("respects reservations, unknown estimates, completed work and deadlines", () => {
  const tasks = [task("a",90,{ due:wed }),task("b",0),task("c",0),task("d",45,{status:"done"})];
  const [alert] = check(tasks, {a:mon,b:mon,c:tue,d:wed}, {[tue]:{block:15}}, [tasks[3]]);
  expect(alert).toMatchObject({ date:mon, excess:45, guessed:1, used:165 });
  expect(alert.options).toEqual([{ task:tasks[0], date:wed, left:30 }]);
});

it("never reschedules a fixed time, locked, implicit, waiting, doing or unsized task", () => {
  const tasks = [task("a",60),task("b",60),task("c",60,{inToday:true}),task("d",60,{status:"waiting"}),
    task("e",60,{status:"doing"}),task("f",0)];
  expect(check(tasks,{a:{date:mon,at:0},b:{date:mon,locked:true},d:mon,e:mon,f:mon})[0].options).toEqual([]);
});

it("prefers an earlier free slot to missing a deadline and never moves into the past", () => {
  const tasks = [task("a",90,{due:tue}),task("b",60,{status:"doing"})];
  expect(check(tasks,{a:tue,b:tue})[0].options[0].date).toBe(mon);
  expect(check(tasks,{a:mon,b:mon},{[tue]:{minutes:0}})[0].options).toEqual([]);
});

it("detects only the coming seven days, skips full weekends and avoids overbooking", () => {
  const dates = {a:fri,b:fri,c:sat,d:sun,e:next,f:thu};
  const tasks = Object.keys(dates).map((id) => task(id,id==="e"?180:id==="f"?120:75));
  const result = check(tasks,dates);
  expect(result.map((d) => d.date)).toEqual([fri,sat,sun]);
  expect(result[0].options[0].date).toBe(seq(next,2)[1]);
});

it("prefers full relief, then protects starred and high priority tasks", () => {
  const tasks = [task("a",60,{priority:"high"}),task("b",60,{starred:true}),task("c",60,{priority:"low"}),task("d",15)];
  const [alert] = check(tasks,{a:mon,b:mon,c:mon,d:mon},{[mon]:{minutes:140}});
  expect(alert.options.map((o) => o.task.id)).toEqual(["c","a","b","d"]);
});

it("does not warn for finished work alone or a day at exactly capacity", () => {
  expect(check([task("a",120)],{a:tue},{},[task("done",150)])).toEqual([]);
});
