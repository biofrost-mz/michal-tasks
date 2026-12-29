import { expect, it } from "vitest";
import { defaults, validSettings } from "../../context/workspacePreferences.js";
import { entryIndex, suggest, withExamples } from "./suggestions.js";

const projects = [
  { id: "p", name: "Dílna", status: "active" },
  { id: "q", name: "Web", status: "active" },
];
const tags = [
  { id: "t", name: "Grafika" },
  { id: "old", name: "Logo", archived: true },
];
const example = {
  title: "Připravit příspěvek",
  status: "done",
  workspaceId: "s",
  createdBy: "me",
  projectId: "p",
  tagIds: ["t", "old"],
  subtasks: [{ text: "Upravit obrázek" }],
  description: "Soukromá poznámka",
};
const index = (rows) =>
  entryIndex(
    rows.map((row, id) => ({ ...example, id, ...row })),
    projects,
    tags,
    "me",
    "s",
  );
const form = { title: "Připravit příspěvek na zítra" };
const rule = {
  id: "x",
  words: ["příspěvek", "sociální sítě"],
  projectId: "q",
  tagIds: ["t"],
};

it("matches names without accents, skips archived tags and respects disabled suggestions", () => {
  const idx = index([]);
  expect(suggest(idx, defaults, { title: "Dilna grafika logo" })).toMatchObject(
    { project: projects[0], tags: [{ id: "t" }] },
  );
  expect(suggest(idx, { ...defaults, suggestions: false }, form)).toBeNull();
});
it("doporučí prioritu jen při opakované osobní shodě", () => {
  const high = { priority: "high" };
  expect(suggest(index([high, high]), defaults, form).priority).toBe("high");
  expect(suggest(index([high, {...high, createdBy:"other"}]), defaults, form).priority).toBeNull();
  expect(suggest(index([high, high, {}, {}]), defaults, form).priority).toBeNull();
});

it("needs repeated personal evidence, ignores foreign and deleted examples", () => {
  const rows = [
    {},
    { createdBy: "other" },
    { workspaceId: "x" },
    { status: "deleted" },
  ];
  expect(suggest(index(rows), defaults, form)).toMatchObject({
    project: undefined,
    steps: [],
    tags: [],
  });
  const result = suggest(index([...rows, {}]), defaults, form);
  expect(result).toMatchObject({
    keyword: "příspěvek",
    project: projects[0],
    tags: [{ id: "t" }],
    steps: ["Upravit obrázek"],
    count: 2,
  });
  expect(result.template).toBeTruthy();
});
it("recognizes duplicates but distinguishes numbers, completed tasks and other projects", () => {
  const idx = index([
    { status: "doing", title: "Odeslat fakturu 12" },
    { title: "Odeslat fakturu 13" },
  ]);
  expect(
    suggest(idx, defaults, { title: "Odeslat fakturu 12!" }).duplicate.id,
  ).toBe(0);
  expect(
    suggest(idx, defaults, { title: "Odeslat fakturu 13" }).duplicate,
  ).toBeUndefined();
  expect(
    suggest(idx, defaults, { title: "Odeslat fakturu 12", projectId: "q" })
      .duplicate,
  ).toBeUndefined();
});
it("prioritizes manual project over rules and rules over historical matches", () => {
  const space = { ...defaults, entryRules: [rule] };
  expect(validSettings(space)).toBe(true);
  expect(validSettings({ ...space, entryRules: [{ ...rule, words: 7 }] })).toBe(
    false,
  );
  expect(suggest(index([{}, {}]), space, form).project.id).toBe("q");
  expect(suggest(index([]), space, { title: "Socialni site" }).project.id).toBe(
    "q",
  );
  expect(suggest(index([]), space, { ...form, projectId: "p" })).toMatchObject({
    project: projects[0],
    tags: [],
  });
});
it("limits opt-in AI examples to three own completed items in an allowed project, without notes", () => {
  const idx = index([
    {},
    {},
    {},
    {},
    ...[
      { projectId: "q" },
      { workspaceId: "w" },
      { createdBy: "other" },
      { status: "todo" },
    ].map((row) => ({ ...row, title: "Příspěvek cizí" })),
  ]);
  const ai = { ...defaults.ai, entryHistory: true };
  const text = (a, input = "Dotaz") =>
    withExamples(input, form.title, idx, { ...defaults, ai: a }, "draft", "p");
  expect(text(defaults.ai)).toBe("Dotaz");
  expect(text({ ...ai, excluded: ["p"] })).toBe("Dotaz");
  expect(text({ ...ai, draft: false })).toBe("Dotaz");
  expect(text(ai)).not.toMatch(/cizí|Soukromá|Logo/);
  expect(text(ai).match(/Upravit obrázek/g)).toHaveLength(3);
  expect(text(ai, "a".repeat(5999))).toHaveLength(5999);
});

it("suggests existing related destinations even in an empty workspace history", () => {
  const idx = entryIndex(
    [],
    [{ id: "p", name: "Finance", status: "active" }],
    [{ id: "t", name: "Účetnictví" }],
    "me",
    "s",
  );
  expect(suggest(idx, defaults, { title: "Vyřídit fakturu" })).toMatchObject({
    project: { id: "p" },
    tags: [{ id: "t" }],
  });
});

it("finds Czech title variants across open and completed tasks with repeated project evidence", () => {
  const idx = index([
    { title: "Odeslat banner klientovi", status: "doing" },
    { title: "Zkontrolovat banner" },
    { title: "Exportovat banner" },
    { title: "Zkontrolovat bannery", workspaceId: "other", projectId: "q" },
  ]);
  const result = suggest(idx, defaults, { title: "Připravit bannery" });
  expect(result.project?.id).toBe("p");
  expect(result.tags).toEqual([]);
  expect(result.duplicate).toBeUndefined();
});

it("uses a recurring inflected phrase to recover a project, tag and step", () => {
  const idx = index([
    { title: "Zpracovat produktové bannery", status: "doing" },
    { title: "Zdroj produktových bannerů" },
  ]);
  const result = suggest(idx, defaults, {
    title: "Návrh produktového banneru",
  });
  expect(result.project?.id).toBe("p");
  expect(result.tags.map((tag) => tag.id)).toEqual(["t"]);
  expect(result.steps).toEqual(["Upravit obrázek"]);
});

it("keeps conflicting project evidence and isolated word variants from creating a suggestion", () => {
  const idx = index([
    { title: "Odeslat banner", status: "doing" },
    { title: "Zkontrolovat banner", projectId: "q" },
    { title: "Exportovat banner", projectId: "q", createdBy: "other" },
  ]);
  expect(
    suggest(idx, defaults, { title: "Připravit bannery" }).project,
  ).toBeUndefined();
});
