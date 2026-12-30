import { it, expect } from "vitest";
import { proactiveIdeas } from "./proactive.js";
const date = "2026-12-01T10:00:00Z";
const signal = {
  workspace_id: "w",
  user_id: "u",
  kind: "waiting",
  task_updated_at: date,
};
const signals = ["a", "b"].map((task_id) => ({ ...signal, task_id }));
const tasks = ["a", "b"].map((id) => ({
  id,
  key: "task/" + id,
  type: "task",
  projects: [],
  updated: Date.parse(date),
  status: "waiting",
}));
const entry = { workspace_id: "w", id: "c", tasks: ["a", "b"] };
const rows = [...tasks, { type: "contact", key: "contact/c", title: "Studio" }];
const ideas = (items = signals, people = [entry], follow = true) =>
  proactiveIdeas(items, rows, people, "w", "u", follow);
it("spojuje jen jednoznačné kontakty", () => {
  expect(ideas()[0].tasks).toHaveLength(2);
  expect(
    ideas(signals, [entry, { ...entry, id: "d", tasks: ["a"] }]),
  ).toHaveLength(2);
  expect(ideas(signals, [], false)).toEqual([]);
});
it("vynechá odložené, zastaralé a cizí podněty", () => {
  for (const patch of [
    { workspace_id: "x" },
    { user_id: "x" },
    { muted_until: "infinity" },
    { muted_until: "2999-01-01" },
    { task_updated_at: "2025-01-01" },
    { task_id: "other" },
  ]) {
    expect(ideas([{ ...signals[0], ...patch }])).toEqual([]);
  }
});
