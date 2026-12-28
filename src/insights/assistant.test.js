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
