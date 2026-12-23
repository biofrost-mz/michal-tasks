import { expect, it } from "vitest";
import { waitingLabel, waitingRows } from "./waitingRows.js";

const none = { unsavedTasks: [], waitingChanges: [], tasks: [], quickTodos: [] };
it("víc změn jedné položky ukáže jednou a popíše je", () => {
  const rows = waitingRows({
    ...none,
    unsavedTasks: [{ id: "n", title: "Z vlaku" }],
    tasks: [{ id: "a", title: "Nabídka" }, { id: "b", title: "Faktura" }],
    waitingChanges: [
      { table: "tasks", type: "update", id: "a", view: { status: "done" } },
      { table: "tasks", type: "tags", id: "a", view: { tagIds: [] } },
      { table: "tasks", type: "update", id: "b", view: { status: "deleted" } },
      { table: "quick_todos", type: "insert", id: "q", view: { text: "Žárovky" } },
      { table: "quick_todos", type: "delete", id: "z", view: {} },
    ],
  });
  expect(rows.map((r) => [r.title, r.what, r.isNewTask])).toEqual([
    ["Z vlaku", "Nové", true],
    ["Nabídka", "Hotovo", false],
    ["Faktura", "Smazáno", false],
    ["Žárovky", "Nové", false],
    ["Položka seznamu", "Smazáno", false],
  ]);
  expect(waitingLabel(rows)).toBe("5 změn čeká");
});
it("samotné nové úkoly pojmenuje jako úkoly", () => {
  const rows = (n) => waitingRows({ ...none, unsavedTasks: Array.from({ length: n }, (_, i) => ({ id: String(i), title: "" })) });
  expect([1, 2, 5].map((n) => waitingLabel(rows(n)))).toEqual(["1 úkol čeká", "2 úkoly čekají", "5 úkolů čeká"]);
  expect(rows(1)[0].title).toBe("Bez názvu");
});
