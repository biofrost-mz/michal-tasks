import { describe, it, expect } from "vitest";
import { normalizePlan } from "../plan/model.js";
import {
  boardColumns, cardContext, dayBoard, dropOn, groupBy, inTab, levelDay, nowOrder, place, planChoices, spreadOut, whenLabel,
} from "./board.js";

const today = "2026-12-23"; // středa
const task = (id, more = {}) => ({
  id, title: "Úkol " + id, status: "todo", priority: null, projectId: null, dueDate: null, estimateMinutes: null,
  position: 0, subtasks: [], description: "", waitingFor: "", completedAt: null, ...more,
});
const plan = (dates = {}, more = {}) => normalizePlan({ dates, ...more });
const ids = (list) => list.map((t) => t.id);
const names = (groups) => groups.map((g) => g.key);

describe("kam úkol v čase patří", () => {
  const where = (t, dates) => place(t, plan(dates), today);
  it("den práce z Plánu má přednost před termínem", () => {
    expect(where(task("a", { dueDate: "2026-12-30" }), { a: { date: today, at: 600 } })).toMatchObject({ kind: "today", date: today, at: 600, planned: true });
    expect(where(task("a", { dueDate: "2026-12-20" }), { a: { date: "2026-12-24" } })).toMatchObject({ kind: "tomorrow", overdue: true });
  });
  it("bez dne práce rozhoduje termín", () => {
    expect(where(task("a", { dueDate: today })).kind).toBe("today");
    expect(where(task("a", { dueDate: "2026-12-24" })).kind).toBe("tomorrow");
    expect(where(task("a", { dueDate: "2026-12-28" }))).toMatchObject({ kind: "next", planned: false });
    expect(where(task("a", { dueDate: "2026-12-22" }))).toMatchObject({ kind: "late", overdue: true });
    expect(where(task("a")).kind).toBe("none");
  });
  it("nedokončené z minulého dne práce nezmizí", () => {
    expect(where(task("a"), { a: { date: "2026-12-21" } })).toMatchObject({ kind: "late", overdue: false, carried: true });
  });
  it("čekání a hotovo mají přednost před datem", () => {
    expect(where(task("a", { status: "waiting", dueDate: "2026-12-01" })).kind).toBe("wait");
    expect(where(task("a", { status: "done", dueDate: today })).kind).toBe("done");
  });
  it("záložka Dnes ukáže i to, co mělo být hotové dřív", () => {
    const at = (t) => where(t);
    const late = task("a", { dueDate: "2026-12-01" });
    expect(inTab(late, "today", at(late))).toBe(true);
    expect(inTab(late, "active", at(late))).toBe(true);
    const free = task("b");
    expect(inTab(free, "today", at(free))).toBe(false);
    const done = task("c", { status: "done" });
    expect(inTab(done, "active", at(done))).toBe(false);
    expect(inTab(done, "done", at(done))).toBe(true);
    expect(inTab(done, "all", at(done))).toBe(true);
  });
});

describe("řazení co teď", () => {
  it("nahoře je rozdělané, potom vysoká priorita a nejbližší termín", () => {
    const list = [
      task("bez"), task("termin", { dueDate: "2026-12-24", priority: "low" }), task("pozdeji", { dueDate: "2026-12-29", priority: "medium" }),
      task("vysoka", { priority: "high" }), task("vysoka-termin", { priority: "high", dueDate: "2026-12-30" }), task("delam", { status: "doing", priority: "low" }),
    ];
    expect(ids([...list].sort(nowOrder))).toEqual(["delam", "vysoka-termin", "vysoka", "termin", "pozdeji", "bez"]);
  });
});

describe("řazení mimo skupiny podle dne", () => {
  it("nedokončené z minula jde před pozdější termín", () => {
    const list = [task("pozdeji", { priority: "high", dueDate: "2026-12-28" }), task("vcera", { priority: "high" })];
    const p = plan({ vcera: { date: "2026-12-22" }, pozdeji: { date: "2026-12-28" } });
    expect(ids(groupBy(list, "state", { plan: p, today })[0].items)).toEqual(["vcera", "pozdeji"]);
  });
});

describe("dnešní den", () => {
  const tasks = [
    task("maly", { estimateMinutes: 30 }), task("velky", { estimateMinutes: 60 }), task("delam", { status: "doing", estimateMinutes: 45 }),
    task("pevny", { estimateMinutes: 60 }), task("hotovy", { status: "done", completedAt: new Date(2026, 11, 23, 9).getTime() }),
    task("vcera", { status: "done", completedAt: new Date(2026, 11, 22, 9).getTime() }),
  ];
  const dates = { maly: { date: today }, velky: { date: today }, delam: { date: today }, pevny: { date: today, at: 780 } };
  it("na řadě je rozdělaný úkol a časy odpovídají Plánu", () => {
    const day = dayBoard(tasks, plan(dates), today, 620);
    expect(day.next).toBe("delam");
    expect(day.starts.delam).toBe(620);
    expect(day.starts.pevny).toBe(780);
    expect(day).toMatchObject({ done: 1, total: 5, minutes: 195, over: 0 });
  });
  it("termín na dnešek bez dne práce se řadí za naplánované", () => {
    const day = dayBoard([...tasks, task("jen-termin", { dueDate: today, priority: "high", estimateMinutes: 15 })], plan(dates), today, 620);
    expect(day.order.indexOf("jen-termin")).toBeGreaterThan(day.order.indexOf("maly"));
  });
  it("přeplněný den přesune nejmenší dostačující úkol na další pracovní den", () => {
    const full = plan(dates, { capacity: 180 });
    expect(dayBoard(tasks, full, today, 620).over).toBe(15);
    expect(levelDay(tasks, full, today, 620)).toEqual([expect.objectContaining({ id: "maly", date: "2026-12-24" })]);
  });
  it("vyrovnání nechá pevné, rozdělané, zamčené i to, co má termín dnes", () => {
    const list = tasks.map((t) => (t.id === "maly" ? { ...t, dueDate: today } : t));
    const full = plan({ ...dates, velky: { date: today, locked: true } }, { capacity: 180 });
    expect(levelDay(list, full, today, 620)).toEqual([]);
  });
  it("volný den nehlásí přeplnění", () => {
    expect(dayBoard(tasks, plan(dates, { weekdays: [1] }), today, 620).over).toBe(0);
  });
});

describe("rozplánování", () => {
  it("doplní dny práce jen úkolům bez dne, také bez odhadu", () => {
    const list = [task("a", { estimateMinutes: 60 }), task("b"), task("c", { status: "waiting" }), task("d", { dueDate: "2026-12-28" }), task("e", { status: "doing", estimateMinutes: 60 })];
    const changes = spreadOut(list, plan({}, { capacity: 60 }), today);
    expect(ids(changes).sort()).toEqual(["a", "b", "e"]);
    expect(changes.every((t) => t.date >= today)).toBe(true);
    expect(new Set(changes.map((t) => t.date)).size).toBeGreaterThan(1);
  });
});

describe("skupiny", () => {
  const list = [
    task("late", { dueDate: "2026-12-01" }), task("today", { dueDate: today, projectId: "p", priority: "high" }), task("tomorrow", { dueDate: "2026-12-24" }),
    task("next", { dueDate: "2026-12-29", projectId: "p" }), task("wait", { status: "waiting" }), task("none"), task("done", { status: "done" }),
  ];
  const ctx = { plan: plan(), today, now: 620, projects: [{ id: "p", name: "Web" }, { id: "q", name: "Prázdný" }] };
  it("podle času jde od zpožděných k hotovým a prázdné vynechá", () => {
    expect(names(groupBy(list, "when", ctx))).toEqual(["late", "today", "tomorrow", "next", "wait", "none", "done"]);
    expect(names(groupBy([list[5]], "when", ctx))).toEqual(["none"]);
  });
  it("nedokončené bez prošlého termínu neoznačí jako po termínu", () => {
    expect(groupBy([list[0]], "when", ctx)[0].label).toBe("Po termínu");
    expect(groupBy([task("x")], "when", { ...ctx, plan: plan({ x: { date: "2026-12-20" } }) })[0].label).toBe("Nedokončené");
  });
  it("další dny řadí podle data", () => {
    const later = [task("b", { dueDate: "2026-12-30", priority: "high" }), task("a", { dueDate: "2026-12-26" })];
    expect(ids(groupBy(later, "when", ctx)[0].items)).toEqual(["a", "b"]);
  });
  it("umí stav, projekt, prioritu i jeden celek", () => {
    expect(names(groupBy(list, "state", ctx))).toEqual(["todo", "waiting", "done"]);
    expect(groupBy(list, "project", ctx).map((g) => g.label)).toEqual(["Web", "Bez projektu"]);
    expect(names(groupBy(list, "priority", ctx))).toEqual(["high", "none"]);
    expect(names(groupBy(list, "none", ctx))).toEqual(["all"]);
  });
  it("nástěnka podle stavu má vždy čtyři sloupce", () => {
    expect(names(boardColumns([], "state", ctx))).toEqual(["todo", "doing", "waiting", "done"]);
    expect(names(boardColumns(list, "when", ctx))).toEqual(["late", "today", "tomorrow", "next", "wait", "none", "done"]);
    expect(names(boardColumns([], "when", ctx))).toEqual(["today", "tomorrow", "next", "wait", "none", "done"]);
  });
  it("vlastní řazení sloupce přebije řazení co teď", () => {
    const rows = [task("b", { title: "Beta", estimateMinutes: 10 }), task("a", { title: "Alfa", estimateMinutes: 50 })];
    expect(ids(groupBy(rows, "none", { ...ctx, sort: "title" })[0].items)).toEqual(["a", "b"]);
    expect(ids(groupBy(rows, "none", { ...ctx, sort: "-estimate" })[0].items)).toEqual(["a", "b"]);
  });
});

describe("přetažení a plánování", () => {
  it("řekne, co se má uložit", () => {
    expect(dropOn("state", "doing", task("a"), today)).toEqual({ patch: { status: "doing" } });
    expect(dropOn("project", "none", task("a", { projectId: "p" }), today)).toEqual({ patch: { projectId: null } });
    expect(dropOn("priority", "high", task("a"), today)).toEqual({ patch: { priority: "high" } });
    expect(dropOn("when", "tomorrow", task("a"), today)).toEqual({ date: "2026-12-24" });
    expect(dropOn("when", "today", task("a", { status: "waiting" }), today)).toEqual({ date: today, patch: { status: "todo" } });
    expect(dropOn("when", "wait", task("a"), today)).toEqual({ patch: { status: "waiting" } });
    expect(dropOn("when", "none", task("a"), today)).toEqual({ date: null });
    expect(dropOn("when", "next", task("a"), today)).toEqual({ ask: true });
    expect(dropOn("when", "late", task("a"), today)).toBe(null);
    expect(dropOn("state", "todo", task("a"), today)).toBe(null);
  });
  it("nabídne dnešek, zítřek a nejbližší dny", () => {
    expect(planChoices(today).map((d) => d.label).slice(0, 3)).toEqual(["Dnes", "Zítra", "pátek 25. 12."]);
    expect(planChoices(today)).toHaveLength(6);
  });
});

describe("souvislost na kartě", () => {
  it("ukáže na co čekám, jinak další krok, jinak popis", () => {
    const steps = [{ id: "1", text: "Hotový", done: true }, { id: "2", text: "Další", done: false }];
    expect(cardContext(task("a", { status: "waiting", waitingFor: "Podklady", subtasks: steps }))).toEqual({ kind: "wait", text: "Podklady" });
    expect(cardContext(task("a", { subtasks: steps, description: "Popis" }))).toEqual({ kind: "step", text: "Další" });
    expect(cardContext(task("a", { description: "**Popis**\n- bod" }))).toEqual({ kind: "text", text: "Popis bod" });
    expect(cardContext(task("a"))).toBe(null);
    expect(cardContext(task("a", { status: "done", description: "Popis" }))).toBe(null);
  });
});

describe("údaj kdy", () => {
  const label = (t, dates, start) => { const p = plan(dates); return whenLabel(t, place(t, p, today), today, start); };
  it("dnes ukáže čas, jinak den a u čekání dobu", () => {
    expect(label(task("a"), { a: { date: today, at: 780 } }, 620)).toBe("13:00");
    expect(label(task("a"), { a: { date: today } }, 620)).toBe("10:20");
    expect(label(task("a"), { a: { date: today } })).toBe("Dnes");
    expect(label(task("a"), { a: { date: "2026-12-24", at: 540 } })).toBe("Zítra 9:00");
    expect(label(task("a", { dueDate: "2026-12-20" }))).toBe("20. 12.");
    expect(label(task("a", { status: "waiting", updatedAt: Date.now() - 3 * 86400000 }))).toBe("3 dny");
    expect(label(task("a"))).toBe("");
  });
});
