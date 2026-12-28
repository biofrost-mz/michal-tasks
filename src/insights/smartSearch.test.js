import { it, expect, vi } from "vitest";
import { webcrypto } from "node:crypto";
import { cachedVectors } from "./embeddingCache.js";
import { entryIndex, suggest } from "../components/quickadd/suggestions.js";
import { rememberCorrection, readChoices } from "./learning.js";
import { contactHints } from "../pages/tags/relationships.js";
import { defaults } from "../context/workspacePreferences.js";
import { nearest, vectorIndex, nearWord } from "./vectorIndex.js";
import { hybrid } from "./semantic.js";
import { additionalMatches } from "./useWorkspaceSearch.js";

const projects = ["p", "q"].map((id) => ({
  id,
  name: "Projekt " + id,
  status: "active",
}));
const tags = [{ id: "a", name: "Studio" }];
const rows = ["Očkování jaro", "Očkování podzim"].map((title, i) => ({
  id: "r" + i,
  title,
  projectId: "p",
  createdBy: "me",
  status: i ? "done" : "todo",
  tagIds: ["a"],
  subtasks: [{ text: "Zkontrolovat rozsah" }],
}));
const index = (tasks) => entryIndex(tasks, projects, tags, "me", "test323");
it("nabídne čtyři druhy návrhů z opakované významové shody", () => {
  const form = { title: "Vakcinace" };
  const data = index(rows);
  expect(suggest(data, defaults, form)).toMatchObject({
    project: projects[0],
    steps: ["Zkontrolovat rozsah"],
    tags: [{ id: "a" }],
    semantic: true,
  });
  expect(
    contactHints(
      [{ id: "c", name: "Dílna", aliases: [], tasks: ["r0", "r1"] }],
      data,
      form,
    )[0].semantic,
  ).toBeTruthy();
  expect(
    suggest(index(rows.slice(0, 1)), defaults, form).project,
  ).toBeUndefined();
});
it("po dvou uložených opravách mění cíl a potlačí odebraný štítek", () => {
  const data = new Map();
  vi.stubGlobal("localStorage", {
    setItem: (k, v) => data.set(k, v),
    getItem: (k) => data.get(k),
  });
  const history = Array.from({ length: 6 }, (_, i) => ({
    ...rows[0],
    id: "t" + i,
    title: "Tisk katalogu",
    projectId: i < 2 ? "q" : "p",
    tagIds: i < 2 ? [] : ["a"],
  }));
  const patch = { projectId: "q", tagIds: [] };
  const update = (t, r) =>
    rememberCorrection(
      "me",
      "test323",
      { ...t, projectId: "p", tagIds: ["a"] },
      patch,
      r,
    );
  update(history[0], { ok: false });
  update(history[1], { ok: true, data: { queued: true } });
  expect(readChoices("me", "test323")).toEqual([]);
  history.slice(0, 2).forEach((t) => update(t, { ok: true }));
  expect(
    suggest(index(history), defaults, { title: "Tisk katalogu" }).project.id,
  ).toBe("q");
  expect(
    suggest(index(history.map((t) => ({ ...t, projectId: "q" }))), defaults, {
      title: "Tisk katalogu",
    }).tags,
  ).toEqual([]);
  expect(readChoices("me", "other")).toEqual([]);
  vi.unstubAllGlobals();
});
it("zvládne dvě transpozice a nezaměňuje číselné kódy", () => {
  const items = [
    { key: "task/a", type: "task", title: "Připravit nabídku", text: "" },
  ];
  const hits = nearest(vectorIndex(items), "pirpravit nbaidku");
  expect(hits[0]?.reason).toBe("Možný překlep");
  expect(nearWord("abcd1", "abcd2")).toBe(false);
  expect(
    hybrid(
      [...items, { key: "task/b", type: "task" }],
      [
        [0, 1],
        [1, 0],
      ],
      [1, 0],
      hits,
      "all",
      "pirpravit nbaidku",
    )[0].key,
  ).toBe("task/a");
});
it("hlavní hledání neduplikuje viditelnou položku ani nevymýšlí chybějící", () => {
  const items = [
    { kind: "task", id: "a" },
    { kind: "note", id: "b" },
  ];
  const hits = ["task/a", "note/b", "task/c"].map((key) => ({
    key,
    reason: "Podobnost",
  }));
  expect(
    additionalMatches({ rows: [], hits }, items, {
      groups: [{ items: items.slice(0, 1) }],
    }),
  ).toEqual([{ ...items[1], meta: "Podobnost" }]);
});
it("opakovaně počítá jen změněné položky a odděluje účty a prostory", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const store = new Map();
  const response = (result) => {
    const r = { result };
    queueMicrotask(() => r.onsuccess());
    return r;
  };
  const db = {
    close() {},
    transaction: () => ({
      objectStore: () => ({
        get: (k) => response(store.get(k)),
        put: (v, k) => response(store.set(k, v)),
      }),
    }),
  };
  const encode = vi.fn(async () => new Float32Array(384));
  const run = (texts, scope) =>
    cachedVectors(
      texts,
      scope,
      encode,
      () => {},
      async () => db,
    );
  try {
    await run(["one", "two"], "a/1");
    await run(["one", "changed"], "a/1");
    expect(encode).toHaveBeenCalledTimes(3);
    await run(["one"], "a/2");
    await run(["one"], "b/1");
    expect(encode).toHaveBeenCalledTimes(5);
    expect([...store.values()][0].size).toBe(2);
  } finally {
    vi.unstubAllGlobals();
  }
});
it("nevytáhne vyřazený projekt ze slovní podobnosti", () => {
  const data = entryIndex(rows, projects, tags, "me", "test323", ["p"]);
  expect(
    suggest(data, defaults, { title: "Vakcinace" }).project,
  ).toBeUndefined();
  expect(
    contactHints(
      [{ id: "c", name: "Dílna", aliases: [], tasks: ["r0", "r1"] }],
      data,
      { title: "Vakcinace" },
    ),
  ).toEqual([]);
});
it("při nedostupném úložišti zůstane model funkční", async () => {
  const v = new Float32Array(384);
  expect(
    await cachedVectors(
      ["a"],
      "scope",
      async () => v,
      () => {},
      async () => {
        throw Error("blocked");
      },
    ),
  ).toEqual([v]);
});
it("skryté přímé shody se nepřipočítají dvakrát", () => {
  const items = [{ kind: "task", title: "Předat faktury", id: "a" }];
  expect(
    additionalMatches({ rows: [], hits: [{ key: "task/a" }] }, items, {
      q: "faktury",
      groups: [],
    }),
  ).toEqual([]);
});
