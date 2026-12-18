import {conflictingTags, actionPatch, expirationChanges, planTagAssignments} from "./tagStudio.js";
import { describe, it, expect } from "vitest";
import {
  defaults,
  buildIndex,
  sections,
  duplicate,
  keyForTags,
  combination,
  matchesRule,
  expiredMeta,
} from "./tagStudio.js";
const tags = ["Čtení", "Práce", "Design", "Nápad"].map((name, i) => ({
  id: String(i),
  name,
  color: "#111111",
}));
const make = (id, status, tagIds) => ({
  id,
  status,
  tagIds,
  title: "Číst zadání",
});
const tasks = [
  make("a", "doing", ["0", "1"]),
  make("b", "done", ["0"]),
  make("c", "waiting", ["1", "2"]),
  make("d", "deleted", ["2"]),
  make("e", "todo", []),
];
const today = "2026-12-18";
const rows = buildIndex(tags, tasks, defaults, today);
describe("Štítky", () => {
  it("hledá bez diakritiky, porovnává i skryté názvy a dovolí uložit vlastní název", () => {
    expect(duplicate(tags, " CTENI ")).toBe(true);
    expect(duplicate(tags, " CTENI ", "0")).toBe(false);
    expect(sections(rows, defaults, "napad", "unused")[0].items[0].name).toBe(
      "Nápad",
    );
    expect(sections(rows, defaults, "", "unused")[0].items).toHaveLength(1);
  });
  it("počítá dokončené úkoly jednou a ignoruje koš a chybějící vazby", () => {
    const data = buildIndex(
      tags,
      [...tasks, make("x", "todo", ["0", "0", "missing"])],
      defaults,
      today,
    );
    expect(data.map((t) => t.tasks.length)).toEqual([3, 2, 1, 0]);
    expect(data[0].tasks.at(-1).hits).toEqual(["0"]);
  });
  it("seskupí oblíbené a nezařazené bez duplicit a bez změn původního seznamu", () => {
    const prefs = {
      ...defaults,
      groups: [{ id: "g", name: "Studio" }],
      meta: { 0: { group: "g", pin: true }, 1: { group: "g" } },
    };
    const grouped = sections(
      buildIndex(tags, tasks, prefs, today),
      prefs,
      "",
      "all",
    );
    expect(grouped.map((g) => g.id)).toEqual(["fav", "g", "none"]);
    expect(grouped.map((g) => g.items.length)).toEqual([1, 1, 2]);
    expect(
      sections(
        rows,
        { ...defaults, sort: "manual", order: ["3", "1"] },
        "",
        "all",
      )[0].items[0].id,
    ).toBe("3");
  });
  it("chytré shody nemění sdílená přiřazení a nepřidají hotové úkoly", () => {
    const data = buildIndex(
      tags,
      tasks,
      { ...defaults, meta: { 1: { rule: "text", words: "cist" } } },
      today,
    );
    expect(data.find((t) => t.id === "1").tasks.map((t) => t.id)).toEqual([
      "a",
      "c",
      "e",
    ]);
    expect(tasks.at(-1).tagIds).toEqual([]);
    expect(
      matchesRule({ rule: "late" }, { status: "todo", dueDate: today }, today),
    ).toBe(false);
    expect(
      matchesRule(
        { rule: "late" },
        { status: "todo", dueDate: "2026-12-17" },
        today,
      ),
    ).toBe(true);
  });
  it("zahrnuje hraniční den platnosti, po expiraci zachová přímé vazby", () => {
    const meta = { until: today, rule: "waiting" };
    const prefs = { ...defaults, meta: { 0: meta } };
    const current = buildIndex(tags, tasks, prefs, today).find(
      (t) => t.id === "0",
    );
    expect(current.archived).toBe(false);
    expect(current.tasks).toHaveLength(3);
    const later = buildIndex(tags, tasks, prefs, "2026-12-19").find(
      (t) => t.id === "0",
    );
    expect(later.archived).toBe(true);
    expect(later.tasks).toHaveLength(2);
    expect(expiredMeta(meta)).toMatchObject({ until: "", archived: false });
  });
  it("kombinace pracují s otevřenými úkoly a neodstraňují potichu chybějící podmínky", () => {
    const combo = { include: ["0", "1"], exclude: [] };
    expect(combination(rows, combo).map((t) => t.id)).toEqual(["a"]);
    expect(combination(rows, { ...combo, any: true }).map((t) => t.id)).toEqual(
      ["a", "c"],
    );
    expect(
      combination(rows, { ...combo, any: true, exclude: ["2"] }).map(
        (t) => t.id,
      ),
    ).toEqual(["a"]);
    for (const key of ["missing", "0"])
      expect(combination(rows, { ...combo, exclude: [key] })).toBeNull();
  });
  it("oddělí předvolby podle uživatele i pracovního prostoru", () => {
    expect(keyForTags("a:b", "c")).not.toBe(keyForTags("a", "b:c"));
    expect(keyForTags("a", "s")).not.toBe(keyForTags("b", "s"));
  });
});

describe("Rozšířené volby štítků",()=>{
 it("výlučná skupina zjistí pouze přímé konflikty",()=>{
  const prefs={groups:[{id:"g",exclusive:true}],meta:{a:{group:"g"},b:{group:"g"}}};
  expect(conflictingTags([{id:"a",meta:{group:"g"}},{id:"b",meta:{group:"g"}},{id:"c",meta:{}}],prefs,"a",{tagIds:["b","c"]}).map(t=>t.id)).toEqual(["b"]);
 });
 it("doplnění podúkolů zachová hotové a neduplikuje názvy",()=>{
  const task={subtasks:[{id:"x",text:"Číst",done:true}]};
  const patch=actionPatch({action:"steps",actionValue:"cist\nPoslat\nPoslat"},task,[],0,()=>"new");
  expect(patch.subtasks).toEqual([...task.subtasks,{id:"new",text:"Poslat",done:false}]);
 });
 it("platnost navrhuje pouze odstranění přímé vazby",()=>{
  const rows=[{id:"a",meta:{detach:true,until:"2026-12-17"},tasks:[{id:"t",tagIds:["a"],status:"todo"},{id:"fake",tagIds:[],status:"todo"}]}];
  expect(expirationChanges(rows,"2026-12-18")).toEqual([{type:"link",id:"a",taskId:"t",attach:false}]);
 });
 it("pozorovatel není platný řešitel automatizace",()=>{
  expect(actionPatch({action:"assignee",actionValue:"v"},{},[{userId:"v",role:"viewer"}])).toBeNull();
 });
});

  describe("Přiřazení štítků v úkolech",()=>{
    it("odmítne konflikt ve výlučné skupině",()=>{
      const prefs={groups:[{id:"g",exclusive:true}],meta:{0:{group:"g"},1:{group:"g"}}};
      expect(planTagAssignments(prefs,tags,{tagIds:["0","1"]},["0"]).error).toContain("Výlučná skupina");
    });
    it("potvrzuje pouze akce nově přiřazených štítků",()=>{
      const prefs={groups:[],meta:{0:{action:"priority",actionValue:"high"},1:{action:"priority",actionValue:"low"}}};
      expect(planTagAssignments(prefs,tags,{tagIds:["0","1"]},["0"]).patch).toEqual({priority:"low"});
      expect(planTagAssignments(prefs,tags,{tagIds:["0","1"]}).error).toContain("konfliktní");
    });
  });
