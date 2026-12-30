import { it, expect } from "vitest";
import {
  mergeRows,
  results,
  patterns,
  trends,
  summary,
  DAY,
} from "./recommendations.js";
const now = Date.parse("2026-12-30T12:00Z");
const seen = (days, id = "x", extra = {}) => ({
  id,
  at: now - days * DAY,
  kind: "todo",
  source: "dashboard",
  project: "p",
  ...extra,
});
const tasks = [{ id: "x" }, { id: "y" }];
it("merges views across surfaces, keeps first attribution and records actions only once", () => {
  const row = seen(1.5);
  const rows = mergeRows(
    [row],
    [
      seen(1, "x", { action: "open", source: "daily" }),
      seen(1, "x", { action: "hide" }),
      seen(0.25),
    ],
    now,
  );
  expect(rows).toEqual([seen(0.25), { ...row, open: true, hide: true }]);
  expect(mergeRows(rows, [seen(0.2)], now)).toEqual(rows);
  expect(
    mergeRows([null, seen(61), seen(1, "id", { kind: "unknown" })], [], now),
  ).toEqual([]);
});
it("counts only actions in the 24h window and leaves new and hidden tips out of ignores", () => {
  const list = [
    seen(0.5),
    seen(2),
    seen(4),
    seen(6, "x", { hide: true }),
    seen(8),
    seen(10, "x", { open: true }),
    seen(12, "other"),
  ];
  const rows = results(
    list,
    [{ id: "x", status: "done", completedAt: now - 1.2 * DAY }],
    [
      {
        field: "dates",
        item: "x",
        old_value: { date: "2026-12-25" },
        new_value: { date: "2026-12-27" },
        occurred_at: now - 3.5 * DAY,
      },
      {
        field: "dates",
        item: "x",
        old_value: { date: "2026-12-27" },
        new_value: { date: "2026-12-26" },
        occurred_at: now - 7.9 * DAY,
      },
    ],
    now,
  );
  expect(summary(rows)).toMatchObject({
    total: 6,
    done: 1,
    later: 1,
    hidden: 1,
    ignored: 1,
    opened: 1,
    reacted: 2,
  });
  expect(rows[0].closed).toBe(false);
  expect(
    results(
      [seen(2, "x", { kind: "next" })],
      [{ id: "x", status: "done", completedAt: now - 1.5 * DAY }],
      [],
      now,
    )[0].done,
  ).toBe(false);
});
it("reduces weight after two unanswered views, then restores it after action or time", () => {
  const list = [seen(1), seen(2)];
  const rows = results(list, tasks, [], now);
  expect(patterns(rows, now).score("x", "p", "todo").value).toBeLessThan(0);
  expect(patterns(rows, now + 3 * DAY).cooled.size).toBe(0);
  expect(
    patterns(
      results([seen(0.1, "x", { open: true }), ...list], tasks, [], now),
      now,
    ).cooled.size,
  ).toBe(0);
  expect(
    patterns(
      results([seen(1, "x", { later: true }), seen(2)], tasks, [], now),
      now,
    ).cooled.size,
  ).toBe(0);
});
it("requires several days and distinct tasks before learning about projects or types", () => {
  const rows = results(
    [1, 2, 3, 4].map((i) => seen(i, i % 2 ? "x" : "y", { open: i !== 3 })),
    tasks,
    [],
    now,
  );
  const p = patterns(rows, now);
  expect(p.projects.get("p").value).toBe(1);
  expect(p.score("x", "p", "todo").value).toBeGreaterThan(
    p.score("x", "q", "todo").value,
  );
  expect(patterns(rows.slice(1), now).types.size).toBe(0);
  expect(
    patterns(
      rows.map((r) => ({ ...r, id: "x" })),
      now,
    ).projects.size,
  ).toBe(0);
});
it("compares adjacent mature windows, counts a task opened and completed just once", () => {
  const rows = results(
    [0.1, 1, 14.9, 15, 28.9, 29].map((n) => seen(n, "x", { open: n === 1 })),
    [{ id: "x", status: "done", completedAt: now - 1 }],
    [],
    now,
  );
  const [a, b] = trends(rows, now);
  expect([a.total, b.total, a.reacted, b.reacted]).toEqual([2, 2, 1, 0]);
});
