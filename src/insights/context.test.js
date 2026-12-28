import { it, expect } from "vitest";
import { contextSources, packContext } from "./context.js";
import { taskGraph } from "./graph.js";

const app = {
  activeWorkspaceId: "w",
  projects: [
    { id: "p", name: "Web" },
    { id: "x", name: "Secret" },
  ],
  tasks: [
    { id: "a", title: "Předat", projectId: "p", workspaceId: "w" },
    { id: "b", title: "Tisk", projectId: "x" },
    { id: "c", title: "Návrh", projectId: "p" },
    { id: "foreign", workspaceId: "z", title: "Cizí" },
  ],
  notes: [
    { id: "n", primaryTaskId: "a", content: "<b>Podklad</b>" },
    { id: "hidden", primaryTaskId: "a", extraProjectIds: ["x"] },
    { id: "arch", archived: true, primaryTaskId: "a" },
    { id: "other", primaryTaskId: "a", extraTaskIds: ["b"] },
  ],
};
const entries = [
  {
    workspace_id: "w",
    id: "e",
    name: "Studio",
    email: "private",
    tasks: ["a", "b", "foreign"],
    notes: [],
  },
];
const graph = taskGraph(
  app.tasks,
  ["b", "c"].map((prerequisite_id) => ({ task_id: "a", prerequisite_id })),
);
const rows = (kind, id, ai = true) =>
  contextSources(
    app,
    { features: { ai }, ai: { excluded: ["x"] } },
    kind,
    id,
    entries,
    graph,
  );
it("vynechá cizí prostor, archiv i vyloučené vazby včetně nepřímých", () => {
  for (const [kind, id] of [
    ["task", "a"],
    ["project", "p"],
    ["contact", "e"],
    ["note", "n"],
  ]) {
    const list = rows(kind, id);
    expect(list[0].id).toBe(id);
    expect(list.every((r) => ["a", "c", "n", "e", "p"].includes(r.id))).toBe(
      true,
    );
    expect(list.map((r) => r.id)).toContain("c");
    expect(new Set(list.map((r) => r.key)).size).toBe(list.length);
  }
});
it("respektuje vypnutí AI a vyřadí zakázaný výchozí záznam", () => {
  expect(rows("project", "p", false)).toEqual([]);
  expect(rows("task", "b")).toEqual([]);
  expect(rows("note", "other")).toEqual([]);
});
it("posílá přesný výběr bez HTML, e-mailu a interních identifikátorů", () => {
  const list = rows("task", "a");
  expect(packContext(list, ["note/n", "contact/e"])).toBe(
    "Kontakt · Studio\nPoznámka · Bez názvu · Podklad",
  );
  expect(packContext(list, [])).toBe("");
});
