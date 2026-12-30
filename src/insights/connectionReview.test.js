import { it, expect } from "vitest";
import { taskGraph } from "./graph.js";
import { connectionReview } from "./connectionReview.js";

const task = (id, title, extra = {}) => ({
  id,
  title,
  key: "task/" + id,
  type: "task",
  projects: ["p"],
  status: "todo",
  ...extra,
});
const project = { type: "project", id: "p", key: "project/p", title: "Web" };
const a = task("a", "Připravit cenovou nabídku");
const b = task("b", "Odeslat cenovou nabídku");
const c = task("c", "Poslat cenovou nabídku");
const contact = {
  type: "contact",
  id: "e",
  key: "contact/e",
  title: "Petr Černý",
};
const entry = {
  id: "e",
  name: "Petr Černý",
  kind: "person",
  aliases: [],
  workspace_id: "w",
  tasks: ["a", "b"],
  notes: [],
};
const note = {
  id: "n",
  key: "note/n",
  title: "Zápis",
  type: "note",
  text: "Petr Černý schválil cenu",
  tasks: [],
  projects: [],
};
const review = (rows, entries = [], edges = [], recurring) =>
  connectionReview(
    rows,
    entries,
    { loaded: true, ...taskGraph(rows, edges) },
    "w",
    recurring,
  );
it("porovnává česká slovesa a odlišuje fáze práce", () => {
  expect(review([b, c])).toMatchObject([{ kind: "duplicate" }]);
  expect(review([b, a])).toMatchObject([{ kind: "sequence", a, b }]);
  expect(review([a, task("n", "Připravit cenovou nabídku 2")])).toEqual([]);
  expect(
    review([b, { ...c, due: "2027-01-01" }], [], [], new Set(["b"])),
  ).toEqual([]);
  expect(review([b, { ...c, projects: ["other"] }])).toEqual([]);
  expect(review([b, { ...c, status: "done" }])).toEqual([]);
});
it("nenavrhne cyklus, stávající vazbu ani rozpor v termínech", () => {
  expect(review([a, b], [], [{ task_id: "a", prerequisite_id: "b" }])).toEqual(
    [],
  );
  expect(review([a, b], [], [{ task_id: "b", prerequisite_id: "a" }])).toEqual(
    [],
  );
  expect(
    review([
      { ...a, due: "2027-01-04" },
      { ...b, due: "2027-01-03" },
    ]),
  ).toEqual([]);
});
it("projekt odvodí až ze dvou přístupných položek a poznámku z celého jména", () => {
  const results = review([contact, project, note, a, b], [entry]);
  expect(results.map((x) => x.kind)).toEqual(["sequence", "note", "project"]);
  expect(
    review([contact, project, a, { ...note, text: "Petr" }], [entry]),
  ).toEqual([]);
  expect(
    review([contact, project, a, note, b], [{ ...entry, workspace_id: "z" }]),
  ).toHaveLength(1);
  expect(
    review([contact, project, note], [entry, { ...entry, id: "f" }]),
  ).toHaveLength(1);
  expect(
    review(
      [contact, { ...contact, key: "contact/f", id: "f" }, note],
      [entry, { ...entry, id: "f" }],
    ),
  ).toEqual([]);
});
it("neduplikuje vazbu na poznámku, rozpozná odkaz na společný úkol", () => {
  expect(review([contact, note], [{ ...entry, notes: ["n"] }])).toEqual([]);
  expect(
    review([contact, { ...note, text: "Zápis", tasks: ["a"] }, a], [entry]),
  ).toMatchObject([{ kind: "note" }]);
});
