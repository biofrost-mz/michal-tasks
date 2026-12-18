// @vitest-environment jsdom
import { it, expect, afterEach } from "vitest";
import {
  defaults,
  decode,
  keyFor,
  writeSpace,
  quickPreset,
  taskPreset,
  allowed,
} from "./workspacePreferences.js";
import {
  nextDay,
  localDay,
  reminderAt,
  validCalendar,
} from "./workCalendar.js";
import { spaceExport } from "../services/spaceExport.js";

const c = defaults.calendar;
const now = Date.parse("2026-12-18T10:00:00Z");
const config = {
  ...defaults,
  task: {
    priority: "high",
    projectId: "active",
    assignee: "me",
    days: "1",
    reminder: "60",
  },
};
const ctx = {
  userId: "me-id",
  projects: [{ id: "active", status: "active" }],
  members: [{ userId: "me-id" }],
};
afterEach(() => localStorage.clear());

it("leaves all fields blank before configuration", () => {
  expect(quickPreset(defaults, ctx, {}, {}, null, now)).toEqual({
    projectId: null,
    priority: null,
    assigneeUserId: null,
    dueDate: null,
    remindAt: null,
  });
});
it("resolves active project and membership and ignores stale references", () => {
  expect(taskPreset(config, ctx, config.task, now)).toEqual({
    projectId: "active",
    priority: "high",
    assigneeUserId: "me-id",
    dueDate: "2026-12-21",
    remindAt: "2026-12-21T15:00:00.000Z",
  });
  expect(
    taskPreset(config, {
      ...ctx,
      projects: [{ id: "active", status: "archived" }],
      members: [],
    }),
  ).toMatchObject({ projectId: null, assigneeUserId: null });
});
it("honors quick input, contextual project and removed tokens", () => {
  const parsed = {
    priority: "low",
    projectId: "other",
    dueDate: "2026-12-19",
    remindAt: "2026-12-19T13:00:00.000Z",
  };
  expect(quickPreset(config, ctx, parsed, {}, "current", now)).toMatchObject(
    parsed,
  );
  expect(quickPreset(config, ctx, {}, {}, "current", now).projectId).toBe(
    "current",
  );
  expect(
    quickPreset(
      config,
      ctx,
      {},
      { project: true, priority: true, dueDate: true },
      null,
      now,
    ),
  ).toMatchObject({
    projectId: null,
    priority: null,
    dueDate: null,
    remindAt: null,
  });
  expect(
    quickPreset(
      config,
      ctx,
      { dueDate: "2026-12-22" },
      { remindAt: true },
      null,
      now,
    ).remindAt,
  ).toBeNull();
});
it("counts working days across holidays and absences", () => {
  expect(nextDay("2026-12-23", c, 1)).toBe("2026-12-28");
  expect(
    nextDay(
      "2026-12-23",
      { ...c, away: true, from: "2026-12-25", to: "2026-12-28" },
      1,
    ),
  ).toBe("2026-12-29");
  expect(nextDay("2026-04-02", c, 1)).toBe("2026-04-07");
  expect(nextDay("2026-04-02", { ...c, holidays: false }, 1)).toBe(
    "2026-04-03",
  );
  expect(nextDay("2026-12-19", { ...c, move: false })).toBe("2026-12-19");
  expect(nextDay("2026-12-19", c)).toBe("2026-12-21");
});
it("rejects impossible dates, empty weeks and excessive capacity", () => {
  expect(nextDay("2026-02-31", c)).toBe("");
  for (const change of [
    { days: [] },
    { end: "08:00" },
    { capacity: 9 },
    { away: true, from: "2026-12-31", to: "2026-12-20" },
    { zone: "missing" },
  ]) {
    expect(validCalendar({ ...c, ...change })).toBeFalsy();
  }
});
it("uses the chosen zone including daylight saving and skips past reminders", () => {
  expect(localDay(Date.parse("2026-12-20T23:15Z"), c.zone)).toBe("2026-12-21");
  expect(reminderAt("2026-06-22", c, "60", 0)).toBe("2026-06-22T14:00:00.000Z");
  expect(
    reminderAt("2026-06-22", { ...c, zone: "America/New_York" }, "60", 0),
  ).toBe("2026-06-22T20:00:00.000Z");
  expect(reminderAt("2026-06-22", c, "60", now)).toBeNull();
  expect(
    reminderAt(
      "2026-03-29",
      { ...c, start: "00:00", end: "02:30", capacity: 2 },
      "30",
      0,
    ),
  ).toBeNull();
});
it("limits selected AI actions and respects excluded projects", () => {
  const s = {
    ...config,
    ai: { ...config.ai, excluded: ["private"], mail: false },
  };
  expect(allowed(s, "draft", "private")).toBe(false);
  expect(allowed(s, "mail", "active")).toBe(false);
  expect(allowed(s, "draft", "active")).toBe(true);
  expect(
    allowed(
      { ...s, features: { ...s.features, ai: false } },
      "draft",
      "active",
    ),
  ).toBe(false);
});
it("isolates users and spaces and rejects stale writes", async () => {
  const key = keyFor("a", "b:c");
  expect(key).not.toBe(keyFor("a:b", "c"));
  expect(keyFor(null, "b")).toBeNull();
  const next = {
    ...config,
    templates: [
      { ...config.task, id: "1", title: "Schůzka", steps: ["Zápis"] },
    ],
  };
  expect(await writeSpace(key, defaults, next)).toBe("ok");
  expect(await writeSpace(key, defaults, config)).toBe("conflict");
  expect(decode(localStorage.getItem(key))).toEqual(next);
  expect(decode(localStorage.getItem(keyFor("a", "b")))).toEqual(defaults);
  expect(decode(localStorage.getItem(keyFor("x", "b:c")))).toEqual(defaults);
});
it("never overwrites unreadable data", async () => {
  const key = keyFor("a", "b");
  localStorage.setItem(key, "{");
  expect(await writeSpace(key, defaults, config)).toBe("error");
  expect(localStorage.getItem(key)).toBe("{");
  expect(
    decode(
      JSON.stringify({
        ...config,
        templates: [{ ...config.task, id: "x", title: "X", steps: true }],
      }),
    ),
  ).toBeNull();
});
it("only exports the requested project and related content", () => {
  const app = {
    projects: [
      { id: "one", name: "Web" },
      { id: "two", name: "other" },
    ],
    tasks: [
      { projectId: "one", title: "Design" },
      { projectId: "one", title: "other", status: "deleted" },
      { projectId: "two", title: "other" },
    ],
    notes: [
      { primaryProjectId: "one", title: "Cíl" },
      { primaryProjectId: "two", title: "other" },
    ],
    tags: ["other"],
    quickTodos: ["other"],
  };
  const space = { id: "ws", name: "Studio" };
  for (const f of ["json", "markdown"]) {
    const file = spaceExport(app, space, f, "one");
    expect(file.counts).toEqual({ Projekty: 1, Úkoly: 1, Poznámky: 1 });
    expect(file.content).toContain("Design");
    expect(file.content).toContain("Cíl");
    expect(file.content).not.toContain("other");
  }
  expect(
    JSON.parse(spaceExport(app, space, "json").content).quickTodos,
  ).toEqual(["other"]);
});
