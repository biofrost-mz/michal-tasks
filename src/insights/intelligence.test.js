import { it, expect } from "vitest";
import {
  ranked,
  passages,
  signals,
  patterns,
  commitments,
  relationships,
  relatedRows,
  memoryRows,
  workflowSources,
} from "./intelligence.js";
import { suggestSources } from "./assistant.js";
const task = (id, title) => ({
  type: "task",
  title,
  text: title,
  id,
  key: "task/" + id,
  status: "todo",
  projects: ["p"],
});
const a = task("1", "Zkontrolovat faktury"),
  b = task("2", "Poslat kalkulaci"),
  hidden = task("3", "Skrytý");
const p = { type: "project", id: "p", key: "project/p", title: "Web" };
const e = {
  id: "e",
  name: "Elischka",
  aliases: ["Elischku"],
  tasks: ["1", "2", "3"],
  notes: ["n"],
};
const company = { type: "contact", id: "e", key: "contact/e", title: e.name };
const note = {
  id: "n",
  type: "note",
  key: "note/n",
  title: "Zápis",
  text: "Schůzka",
  tasks: ["1"],
  projects: ["p"],
  updated: 100,
};
const rows = [a, b, p, company, note];
it("řadí vlivem českých významových skupin a rozlišuje přesnou shodu", () => {
  expect(ranked([a, b], "platby")).toEqual([a]);
  expect(ranked([a, b], "nabídka")).toEqual([b]);
  expect(ranked([a, task("4", "Platby")], "platby")[0].id).toBe("4");
  expect(
    suggestSources([a, { ...b, priority: "high" }], "Najdi platby", []),
  ).toEqual([a]);
});
it("vrátí i hotové výsledky, stejnou otevřenou práci upřednostní", () => {
  const done = { ...a, status: "done", updated: 100 };
  expect(ranked([done, a], "faktury")).toEqual([a, done]);
});
it("připojí pouze dostupné vazby úkolů, firem, projektů a poznámek", () => {
  const graph = { before: new Map([["1", [b, hidden]]]) };
  const links = relationships(rows, [e], graph);
  expect([...links.get(a.key).keys()].sort()).toEqual(
    [b.key, p.key, note.key, company.key].sort(),
  );
  expect(
    relatedRows([company], links, new Map([[a.key, a]])).map((x) => x.row),
  ).toEqual([a]);
  expect(links.has(hidden.key)).toBe(false);
});
it("nevypíše paměť z nedostupného zdroje", () => {
  const facts = [
    { anchor: hidden.key, id: "h", text: "Skrytý" },
    { anchor: a.key, id: "a", text: "Veřejný" },
  ];
  expect(memoryRows(facts, new Map([[a.key, a]])).map((x) => x.id)).toEqual([
    "a",
  ]);
});
it("nabídne opakující se volby i z hotových, vynechá skryté úkoly", () => {
  const items = [a, { ...b, status: "done" }, hidden].map((r) => ({
    ...r,
    priority: "high",
    tagIds: ["t"],
    projectId: "p",
  }));
  const ideas = patterns(rows, [e], items, [{ id: "t", name: "Web" }]);
  expect(ideas).toHaveLength(3);
  expect(ideas.every((i) => i.evidence === 2)).toBe(true);
  expect(patterns([a, company], [e], items, [])).toEqual([]);
});
it("najde i konec poznámky, historii nikdy nepřevezme ze skrytého úkolu", () => {
  const events = [a, hidden].map((r) => ({
    task_id: r.id,
    new_value: "done",
    occurred_at: "2026-01-01",
  }));
  const extra = passages(
    rows,
    new Map([["n", { content: "text ".repeat(120) + "cenová kalkulace" }]]),
    events,
  );
  expect(ranked(extra, "nabídka")[0].type).toBe("passage");
  expect(extra.filter((r) => r.type === "event").map((r) => r.id)).toEqual([
    "1",
  ]);
});
it("nezaloží duplicitu včetně úkolů z jiného zápisu", () => {
  const content =
    "<p>Úkol: Zkontrolovat faktury</p><p>Dodat texty</p><p>Úkol: Dodat texty</p>";
  const result = commitments(
    [
      { ...note, content },
      { ...note, content },
    ],
    [a],
  );
  expect(result.map((r) => [r.title, r.project])).toEqual([
    ["Dodat texty", "p"],
  ]);
});
it("poslední schůzku vybírá podle kontaktu a data", () => {
  const recent = { ...note, id: "m", updated: 200 };
  const data = workflowSources(
    "Z poslední schůzky vytvoř úkoly pro Elischku",
    [note, company, recent],
    [e],
  );
  expect(data).toEqual([note, company]);
  expect(
    workflowSources("Vytvoř úkoly z poslední schůzky", [note, recent], []),
  ).toEqual([recent]);
});
it("doporučí urgenci, opakovaný přesun, duplicity, volnou návaznost, zápis i nečinný projekt", () => {
  const event = {
    item: "1",
    field: "dates",
    old_value: { date: "2026-01-01" },
    new_value: { date: "2026-01-02" },
  };
  const data = [
    { ...a, status: "waiting", updated: 1 },
    { ...a, id: "2", unlocked: true, updated: 1 },
    { ...note, hasActions: true },
    { ...p, id: "other", updated: 1 },
  ];
  expect(signals(data, [event, event]).map((x) => x.kind)).toEqual([
    "delayed",
    "remind",
    "ready",
    "similar",
    "idle",
    "notes",
  ]);
});
