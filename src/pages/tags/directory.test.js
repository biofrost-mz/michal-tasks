import { it, expect } from "vitest";
import { fromTag, connections, agenda } from "./directory.js";

it("připraví dodavatele přes více IT projektů a oddělí zmínky od potvrzených vazeb", () => {
  const tasks = ["a", "b", "c"].map((id, i) => ({
    id,
    tagIds: ["it", "vendor"],
    projectId: i ? "p" : "q",
    title: "Zakázka " + id,
    status: i ? "done" : "waiting",
    waitingFor: "Dodat podklady",
  }));
  const tag = { id: "vendor", name: "Ukázka", tasks };
  const tags = [tag, { id: "it", name: "IT" }];
  const entry = fromTag(tag, tasks, tags);
  const ctx = connections(entry, {
    tags,
    projects: [{ id: "p" }, { id: "q" }],
    tasks: [
      ...tasks,
      { id: "d", title: "Předat požadavek u Ukázky" },
      { id: "e", title: "Ukázka", status: "deleted" },
      { id: "f", title: "Ukázka", workspaceId: "foreign" },
    ],
    activeWorkspaceId: "local",
    notes: [
      { id: "n", primaryTaskId: "a", title: "Zápis" },
      { id: "m", title: "Projekt Ukázka" },
    ],
  });
  expect(entry.kind).toBe("company");
  expect(ctx.projects).toHaveLength(2);
  expect(ctx.mentions.map((t) => t.id)).toEqual(["d"]);
  expect(ctx.noteHints.map((n) => n.id)).toEqual(["m"]);
  expect(ctx.done).toHaveLength(2);
  const summary = agenda(entry, ctx, []);
  expect(summary).toContain("Dodat podklady");
  expect(summary).toContain("Zápis");
  expect(summary).not.toMatch(/Zakázka b|Projekt Ukázka|Předat požadavek/);
});
