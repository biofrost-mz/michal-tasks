import { it, expect } from "vitest";
import { assistantRequest, suggestSources, numbered } from "./assistant.js";
import { contextSources } from "./context.js";
import { taskGraph } from "./graph.js";
const entries = [
  {
    workspace_id: "w",
    id: "e",
    name: "Elischka",
    aliases: ["Elischkou", "Elischky"],
    tasks: ["a", "b"],
    notes: [],
  },
];
const tasks = [
  { id: "a", title: "Předat nabídku", status: "waiting", projectId: "p" },
  { id: "b", title: "Tajné", projectId: "excluded" },
  { id: "c", title: "Publikovat", status: "todo", priority: "high" },
];
const rows = contextSources(
  {
    activeWorkspaceId: "w",
    projects: [
      { id: "p", name: "Web" },
      { id: "excluded", name: "Skryté" },
    ],
    tasks,
  },
  { features: { ai: true }, ai: { excluded: ["excluded"] } },
  "workspace",
  null,
  entries,
  taskGraph(tasks, [{ task_id: "c", prerequisite_id: "a" }]),
);
it("vyhledá firmu podle tvaru jména bez vyloučených a nesouvisejících úkolů", () => {
  const picked = suggestSources(rows, "Na co čekám od Elischky?", entries);
  expect(picked.map((r) => r.id).sort()).toEqual(["a", "e"]);
  expect(numbered(picked)).not.toContain("Tajné");
});
it("naváže na výběr a rozliší čekání a blokaci", () => {
  expect(
    suggestSources(rows, "Co je blokované?", entries).map((r) => r.id),
  ).toEqual(["c"]);
  const waiting = suggestSources(rows, "Na co čekám?", entries);
  expect(waiting.map((r) => r.id)).toEqual(["a"]);
  expect(suggestSources(rows, "Jak dál?", entries, waiting)).toContain(
    waiting[0],
  );
});
it("odešle pouze vybrané řádky a omezí historii", () => {
  const chosen = rows.filter((r) => r.id === "a");
  const body = assistantRequest(
    "Co dál?",
    chosen,
    Array(4).fill({ question: "Kdy?", answer: "Dnes [2]" }),
  );
  expect(body.messages).toHaveLength(4);
  expect(body.messages.at(-1).content).not.toContain("[2]");
  expect(body.projectContext.project.description).toEqual(numbered(chosen));
  expect(() => assistantRequest("?", [], [])).toThrow();
  expect(() =>
    assistantRequest("?", [{ text: "x".repeat(4000) }], []),
  ).toThrow();
});

import { planTargets, previewPlan } from "./assistantPlan.js";
import { archiveChat, restoreChat } from "./savedChat.js";
it("plánuje přes přelom roku, odmítne nejasný den a nerozhoduje podle odpovědi AI", () => {
  const target = (q) => planTargets(q, "2026-12-28");
  expect(target("Rozlož úkoly na příští týden")).toEqual([
    "2027-01-04",
    "2027-01-05",
    "2027-01-06",
    "2027-01-07",
    "2027-01-08",
  ]);
  expect(target("Přesuň na zítra")).toEqual(["2026-12-29"]);
  expect(target("Přesuň na středu")).toEqual(["2026-12-30"]);
  expect(target("Přesuň na dnes nebo zítra")).toEqual([]);
  expect(target("Co mám dnes?")).toBeNull();
  expect(target("Vrať do zásobníku")).toEqual([null]);
});
it("návrh přeskočí hotové, zamčené a blokované úkoly", () => {
  const input = ["a", "b", "c", "d", "e"].map((id) => ({
    id,
    type: "task",
    blocked: id === "b",
    status: id === "c" ? "done" : "todo",
  }));
  const plan = { dates: { a: { locked: true } } };
  expect(previewPlan(input, plan, ["1", "2"]).map((r) => r.date)).toEqual([
    null,
    null,
    null,
    "1",
    "2",
  ]);
  expect(previewPlan(input, plan, [null])[1].reason).toBe("");
});
it("nedokončené nezamění za dokončené a vyloučí cizí priority", () => {
  const data = [
    ...rows,
    { ...rows.find((r) => r.id === "a"), id: "completed", status: "done" },
  ];
  expect(
    suggestSources(
      data,
      "Přesuň nedokončené úkoly Elischky na zítra",
      entries,
    ).map((r) => r.id),
  ).toEqual(["a"]);
  expect(suggestSources(data, "Přesuň faktury na dnes", entries)).toEqual([]);
});
it("obnoví jen shodné, stále dostupné podklady bez uložení jejich textu", async () => {
  const chat = [{ question: "?", answer: "!", rows }];
  const saved = await archiveChat(chat);
  expect(JSON.stringify(saved)).not.toContain("nabídku");
  const map = new Map(rows.map((r) => [r.key, r]));
  expect(await restoreChat(saved, map)).toEqual(chat);
  map.set(rows[0].key, { ...rows[0], text: "Změna" });
  await expect(restoreChat(saved, map)).rejects.toThrow();
  await expect(restoreChat(saved, new Map())).rejects.toThrow();
});
it("lokální plánování neusekne třináctý úkol a nevybere všechny při konkrétním dotazu", () => {
  const data = Array.from({ length: 15 }, (_, id) => ({
    id,
    type: "task",
    text: id ? "Web" : "Faktury",
    status: "todo",
  }));
  expect(
    suggestSources(data, "Rozlož všechny úkoly na příští týden", []),
  ).toHaveLength(15);
  expect(suggestSources(data, "Přesuň všechny faktury na zítra", [])).toEqual([
    data[0],
  ]);
});

import { assistantIdeas } from "./assistant.js";
it("nabídne jen aktuální viditelné podklady a neplánuje blokované", () => {
  const ideas = assistantIdeas(rows);
  expect(ideas.find((i) => i.kind === "waiting").keys).toEqual(["task/a"]);
  expect(ideas.find((i) => i.kind === "plan").keys).toEqual(["task/a"]);
  expect(ideas.find((i) => i.kind === "blocked").keys).toEqual(["task/c"]);
  expect(JSON.stringify(ideas)).not.toContain("Tajné");
  expect(assistantIdeas([])).toEqual([]);
});
it("rozliší dnešek, resty a hotové při přípravě doporučení", () => {
  const ideas = assistantIdeas(
    ["2026-01-02", "2026-01-01", "2026-01-01"].map((due, key) => ({
      type: "task",
      key,
      due,
      status: key === 2 ? "done" : "todo",
    })),
    "2026-01-02",
  );
  expect(ideas.map((i) => [i.kind, i.keys])).toEqual([
    ["late", [1]],
    ["today", [0]],
    ["plan", [1]],
  ]);
});
