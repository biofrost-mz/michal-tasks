import { it, expect } from "vitest";
import {
  context,
  importance,
  suggestions,
  waitingHints,
  waitFields,
  undoFields,
  sameWait,
} from "./work.js";
const task = {
  id: "a",
  workspaceId: "w",
  projectId: "p",
  title: "Připravit nabídku stavby",
  status: "doing",
  createdAt: "2026-12-29",
};
const note = {
  id: "n",
  workspaceId: "w",
  primaryTaskId: "a",
  content: "<ul><li>Doplnit dopravu</li></ul>",
  updatedAt: "2026-12-30",
};
const today = "2026-12-31";
it("resumes from the latest visible note and first unfinished step", () => {
  const c = context(
    {
      ...task,
      subtasks: [{ done: true, text: "A" }, { text: "B" }],
      phases: [
        { text: "B", date: 40 },
        { text: "A", date: 10 },
      ],
    },
    [
      note,
      { ...note, id: "z", archived: true, updatedAt: today },
      { ...note, id: "d", workspaceId: "x", updatedAt: today },
    ],
  );
  expect(c.note).toBe(note);
  expect(c.step.text).toBe("B");
  expect(c.phase.text).toBe("B");
});
it("selects sources without duplicating existing steps or importing another project's history", () => {
  const past = {
    ...task,
    id: "b",
    title: "Připravit nabídku domu",
    status: "done",
    subtasks: [{ text: "Porovnat sazby" }],
  };
  const options = suggestions(
    {
      ...task,
      description: "- Přidat termín\n- Přidat termín\n- Sleva",
      subtasks: [{ text: "Sleva" }],
    },
    [
      past,
      {
        ...past,
        projectId: "x",
        title: task.title,
        subtasks: [{ text: "Cizí krok" }],
      },
    ],
    [note],
  );
  expect(options.slice(0, 3).map((o) => o.text)).toEqual([
    "Přidat termín",
    "Doplnit dopravu",
    "Porovnat sazby",
  ]);
  expect(options[3].source).toBe("Podle zadání");
});
it("combines a linked person, company and the last reply with a weekday review", () => {
  const e = {
    workspace_id: "w",
    id: "e",
    tasks: ["a"],
    name: "Petr",
    company_id: "f",
  };
  const h = waitingHints(
    {
      ...task,
      phases: [{ reply: { who: "Petr" }, text: "Odpověď · Pošlu ceny" }],
    },
    [
      e,
      { id: "f", workspace_id: "w", name: "Studio" },
      { ...e, workspace_id: "x", name: "Jiný" },
    ],
    today,
  );
  expect(h.names).toEqual(["Petr", "Studio"]);
  expect(h.reason).toBe("Pošlu ceny");
  expect(h.check).toBe("2027-01-04");
});
it("keeps a valid promise but ignores superseded context", () => {
  const t = {
    ...task,
    waitingFor: "Petr",
    waitingContext: { summary: "Petr", promised: "2027-01-01" },
  };
  expect(
    waitFields(t, ["Petr"], "Ceny", "2027-01-04").waitingContext.promised,
  ).toBe("2027-01-01");
  expect(waitingHints(t, [], today).check).toBe("2027-01-04");
  expect(
    waitFields({ ...t, waitingFor: "Jan" }, ["Jan"], "Ceny", today)
      .waitingContext.promised,
  ).toBeUndefined();
});
it("explains urgency without replacing the manual priority", () => {
  const t = { ...task, priority: "low" };
  const graph = {
    blocked: new Set(),
    after: new Map([["a", [{ dueDate: today }]]]),
  };
  expect(importance(t, graph, today).level).toBe("Vysoká");
  expect(t.priority).toBe("low");
  expect(
    importance(
      {
        ...t,
        status: "waiting",
        waitingFor: "X",
        waitingContext: { summary: "X", checkOn: today },
      },
      null,
      today,
    ).level,
  ).toBe("Střední");
});
it("accounts for repeated postponements and the final task of a project", () => {
  const tasks = [{ ...task, id: "b", status: "done" }];
  expect(importance(task, null, today, { tasks, moves: 2 }).weight).toBe(4);
  expect(
    importance(task, null, today, { tasks: [...tasks, { ...task, id: "c" }] })
      .weight,
  ).toBe(0);
});
it("undo never overwrites newer edits", () => {
  expect(undoFields(task, { status: "todo" }, { status: "waiting" })).toEqual(
    {},
  );
  expect(
    undoFields(task, { status: "todo" }, { status: "todo", title: "B" }),
  ).toEqual({ status: "doing" });
  expect(sameWait(task, { ...task, waitingFor: "B" })).toBe(false);
});
