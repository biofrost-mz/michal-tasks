import { describe, expect, it } from "vitest";
import {
  assigneeProgress, attentionGroups, daysAgo, dayKey, dueLabel, overdueDays, projectProgress,
  rankProjects, scopeAttachments, scopeTasks, stateGroups, toCsv, trendSeries,
} from "./adminStats.js";

const NOW = new Date(2026, 11, 18, 10, 0).getTime(); // 18. 12. 2026 10:00 místně
const at = (daysBack, h = 9) => new Date(2026, 11, 18 - daysBack, h, 0).getTime();
const due = (daysBack) => dayKey(at(daysBack));

const tasks = [
  { id: "a", projectId: "p1", status: "done", createdAt: at(0), completedAt: at(0) },
  { id: "b", projectId: "p1", status: "todo", createdAt: at(1), dueDate: due(3), priority: "high" },
  { id: "c", projectId: "p2", status: "waiting", createdAt: at(13), dueDate: due(0) },
  { id: "d", projectId: "p2", status: "done", createdAt: at(20), completedAt: at(14) },
  { id: "e", projectId: null, status: "doing", createdAt: at(15, 23), dueDate: due(-1), assigneeUserId: "u1" },
  { id: "f", projectId: "p1", status: "deleted", createdAt: at(0) },
  { id: "g", projectId: "p3", status: "done", createdAt: at(2), completedAt: null },
];
const projects = [
  { id: "p1", name: "Alfa", status: "active" },
  { id: "p2", name: "Beta", status: "active" },
  { id: "p3", name: "Archiv", status: "archived" },
];

describe("dny a termíny", () => {
  it("počítá kalendářní dny, ne 24h okna", () => {
    expect(daysAgo(dayKey(new Date(2026, 11, 17, 23, 59)), NOW)).toBe(1);
    expect(daysAgo("2026-12-19", NOW)).toBe(-1);
    expect(overdueDays({ dueDate: "2026-12-15" }, NOW)).toBe(3);
    expect(overdueDays({}, NOW)).toBeNull();
    expect(dueLabel({ dueDate: "2026-12-18" }, NOW)).toBe("Dnes");
    expect(dueLabel({ dueDate: "2026-12-19" }, NOW)).toBe("Zítra");
  });
  it("přechod na zimní čas nerozbije počet dnů", () => {
    expect(daysAgo("2026-10-24", new Date(2026, 9, 26, 12).getTime())).toBe(2);
  });
});

describe("rozsah a stavy", () => {
  it("vynechá smazané a filtruje projekt", () => {
    expect(scopeTasks(tasks).map((t) => t.id)).not.toContain("f");
    expect(scopeTasks(tasks, "p1").map((t) => t.id)).toEqual(["a", "b"]);
  });
  it("skupiny stavů dávají dohromady všechny úkoly", () => {
    const live = scopeTasks(tasks);
    const g = stateGroups(live);
    expect(g.done.length + g.doing.length + g.waiting.length + g.todo.length).toBe(live.length);
    expect(g.done.map((t) => t.id)).toEqual(["a", "d", "g"]);
  });
});

describe("vývoj úkolů", () => {
  it("součty sloupců odpovídají seznamům a předchozímu období", () => {
    const s = trendSeries(scopeTasks(tasks), 14, NOW);
    expect(s.days).toHaveLength(14);
    expect(s.days.at(-1).key).toBe("2026-12-18");
    expect(s.from).toBe("2026-12-05");
    expect(s.totals.created).toBe(s.days.reduce((n, d) => n + d.created.length, 0));
    expect(s.totals.created).toBe(4); // a, b, c, g
    expect(s.totals.done).toBe(1); // a; g nemá datum dokončení
    expect(s.previous).toEqual({ created: 2, done: 1 }); // vytvořeno d (20 dní), e (15); dokončeno d (14)
    expect(s.days.at(-1).done.map((t) => t.id)).toEqual(["a"]);
    expect(s.max).toBe(4);
  });
  it("7denní okno", () => {
    const s = trendSeries(scopeTasks(tasks), 7, NOW);
    expect(s.totals).toEqual({ created: 3, done: 1 });
    expect(s.prevFrom).toBe("2026-12-05");
    expect(s.prevTo).toBe("2026-12-11");
  });
});

describe("k řešení a porovnání", () => {
  it("sjednocení skupin bez dvojího počítání", () => {
    const a = attentionGroups(scopeTasks(tasks), NOW);
    expect(a.late.map((t) => t.id)).toEqual(["b"]);
    expect(a.soon.map((t) => t.id)).toEqual(["c", "e"]);
    expect(a.waiting.map((t) => t.id)).toEqual(["c"]);
    expect(a.total).toBe(3);
  });
  it("porovnání jen aktivních projektů", () => {
    const late = rankProjects(scopeTasks(tasks), projects, "late", 14, NOW);
    expect(late.map((r) => [r.project.id, r.count])).toEqual([["p1", 1], ["p2", 0]]);
    const done = rankProjects(scopeTasks(tasks), projects, "done", 14, NOW);
    expect(done.map((r) => r.count)).toEqual([1, 0]);
  });
  it("průběh projektů a řešitelů", () => {
    const p = projectProgress(scopeTasks(tasks), projects);
    expect(p.map((r) => [r.project.id, r.done, r.total, r.percent])).toEqual([["p1", 1, 2, 50], ["p2", 1, 2, 50]]);
    const r = assigneeProgress(scopeTasks(tasks), [{ userId: "u1", displayName: "Eva" }]);
    expect(r[0]).toMatchObject({ name: "Eva", total: 1, done: 0 });
    expect(r.at(-1).name).toBe("Nepřiřazeno");
  });
});

describe("přílohy a CSV", () => {
  it("projekt přílohy přes úkol i poznámku", () => {
    const atts = [
      { id: 1, taskId: "a", size: 5 },
      { id: 2, noteId: "n1", size: 9 },
      { id: 3, projectId: "p2", size: 1 },
    ];
    const notes = [{ id: "n1", primaryProjectId: "p1" }];
    expect(scopeAttachments(atts, { projectId: "p1", tasks, notes }).map((a) => a.id)).toEqual([2, 1]);
    expect(scopeAttachments(atts).map((a) => a.id)).toEqual([2, 1, 3]);
  });
  it("CSV escapuje uvozovky a vzorce", () => {
    const csv = toCsv([["Název", "Stav"], ['Řekl "ano"', "=1+1"]]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"Řekl ""ano"""');
    expect(csv).toContain(`"'=1+1"`);
    expect(csv.split("\r\n")).toHaveLength(2);
  });
});
