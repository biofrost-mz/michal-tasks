import { it, expect } from "vitest";
import {
  identify,
  replyBody,
  promisedDay,
  reviewDay,
  scopeTasks,
  suggestReplies,
  timeline,
} from "./replies.js";
import { checkOn } from "./review.js";
import { projectBrief } from "../pages/projects/projectBrief.js";
import { reviewItems } from "../pages/dashboard/advice.js";
import { signals } from "../insights/intelligence.js";
import { proactiveIdeas } from "../insights/proactive.js";
const today = "2026-12-30";
const contact = {
  id: "p",
  company_id: "f",
  name: "Eva Nová",
  email: "eva@example.invalid",
  tasks: ["a", "b"],
};
const tasks = ["Cenová nabídka", "Podklady pro tisk"].map((title, i) => ({
  title,
  id: i ? "b" : "a",
  status: "waiting",
  workspaceId: "w",
  projectId: "pr",
  phases: [],
}));
const message =
  "Od: Eva <eva@example.invalid>\nCenovou nabídku posílám v příloze. Podklady pro tisk dodám do pátku.\n> Staré znění";
it("vyhledá odesílatele a oddělí splněnou část od příslibu", () => {
  expect(identify(message, [contact])).toBe(contact);
  expect(identify(message, [contact, contact])).toBeNull();
  const items = suggestReplies(message, tasks, contact, today);
  const a = items.find((i) => i.task.id === "a");
  const b = items.find((i) => i.task.id === "b");
  expect(a).toMatchObject({
    selected: true,
    action: "received",
    text: "Cenovou nabídku posílám v příloze.",
  });
  expect(b).toMatchObject({
    selected: true,
    action: "promise",
    who: "Eva Nová",
    promised: "2027-01-01",
    checkOn: "2027-01-04",
  });
});
it("v nejistotě zachová stav, vynechá historii a nevybere duplicitní zápis", () => {
  expect(replyBody("Ano\nDne 12. 3. napsal Jan:\nAhoj")).toBe("Ano");
  const [note] = suggestReplies(
    "Podklady pro tisk neposílám, možná zítra.",
    tasks,
    contact,
    today,
  );
  expect(note.action).toBe("note");
  const task = {
    ...note.task,
    phases: [{ reply: {}, text: "Odpověď · " + note.text }],
  };
  expect(suggestReplies(note.text, [task], contact, today)[0].selected).toBe(
    false,
  );
  expect(
    suggestReplies("Díky, ozvu se.", tasks, contact, today).every(
      (i) => !i.selected,
    ),
  ).toBe(true);
});
it("rozpozná jméno u závazku a zachová neplatný den prázdný", () => {
  expect(
    suggestReplies(
      "Podklady pro tisk Petr dodá zítra.",
      tasks,
      contact,
      today,
    )[0],
  ).toMatchObject({ who: "Petr", promised: "2026-12-31" });
  expect(promisedDay("do 31. 2.", today)).toBe("");
  expect(promisedDay("do 5. 1.", today)).toBe("2027-01-05");
  expect(reviewDay("", today, 2)).not.toBe(reviewDay("", today, 0));
});
it("nespojí jiné prostory ani vyloučené projekty, sdílí záznam s firmou", () => {
  const app = {
    activeWorkspaceId: "w",
    projects: [{ id: "pr", status: "active" }],
    tasks: [...tasks, { ...tasks[0], workspaceId: "z" }],
  };
  expect(scopeTasks(app)).toHaveLength(2);
  expect(scopeTasks(app, ["pr"])).toEqual([]);
  const history = [
    {
      ...tasks[0],
      phases: [{ date: 1, reply: { contact: "p", company: "f" } }],
    },
  ];
  expect(timeline(history, { id: "f", tasks: [] })).toHaveLength(1);
  expect(timeline(history, { id: "x", tasks: [] })).toHaveLength(0);
});
it("budoucí kontrola má přednost i před starým čekáním a blízkým termínem", () => {
  const t = {
    ...tasks[0],
    waitingFor: "Eva",
    waitingContext: { summary: "Eva", checkOn: "2027-01-04" },
    updatedAt: Date.parse("2026-11-01"),
    dueDate: today,
  };
  const p = { status: "active", id: "pr" };
  expect(projectBrief(p, [t], today).week.followUps).toHaveLength(0);
  expect(projectBrief(p, [t], "2027-01-04").week.followUps).toHaveLength(1);
  expect(reviewItems([t], today, [], [])).toHaveLength(0);
  expect(reviewItems([t], "2027-01-04", [], [])).toHaveLength(1);
  expect(checkOn({ ...t, waitingFor: "Jan" })).toBeNull();
  const row = {
    ...t,
    type: "task",
    key: "task/a",
    updated: t.updatedAt,
    checkOn: checkOn(t),
    projects: [],
  };
  expect(
    signals([row], [], Date.parse(today)).some((s) => s.kind === "remind"),
  ).toBe(false);
  expect(
    proactiveIdeas(
      [
        {
          workspace_id: "w",
          user_id: "u",
          task_id: "a",
          task_updated_at: "2026-11-01",
          kind: "waiting",
        },
      ],
      [row],
      [],
      "w",
      "u",
      true,
      Date.parse(today),
    ),
  ).toEqual([]);
});
