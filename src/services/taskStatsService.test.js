import { describe, expect, it } from "vitest";
import {
  computeCompletionStats,
  getPragueDateKey,
  getTaskCompletionTimestamp,
  shiftDateKey,
} from "./taskStatsService.js";

describe("taskStatsService (Sprint 02C / Z08)", () => {
  it("úkol dokončený dnes se započítá jednou a úprava staršího hotového úkolu nezvýší dnešní statistiku", () => {
    const now = Date.parse("2026-12-13T18:00:00+01:00");
    const tasks = [
      {
        id: "done-today",
        status: "done",
        completedAt: Date.parse("2026-12-13T09:15:00+01:00"),
        updatedAt: Date.parse("2026-12-13T09:15:00+01:00"),
        createdAt: Date.parse("2026-12-13T08:00:00+01:00"),
      },
      {
        id: "old-done-edited-today",
        status: "done",
        completedAt: Date.parse("2026-11-10T10:00:00+01:00"),
        updatedAt: Date.parse("2026-12-13T17:00:00+01:00"),
        createdAt: Date.parse("2026-11-01T10:00:00+01:00"),
      },
    ];

    const stats = computeCompletionStats(tasks, now);
    expect(stats.doneTodayCount).toBe(1);
    expect(stats.doneLast7Days).toBe(1);
    expect(stats.addedTodayCount).toBe(1);
    expect(stats.streak.current).toBe(1);
    expect(stats.streak.best).toBe(1);
  });

  it("znovuotevření úkolu jej vyřadí ze statistik a opětovné dokončení použije nové completedAt", () => {
    const now = Date.parse("2026-12-13T18:00:00+01:00");
    const reopened = {
      id: "reopened",
      status: "todo",
      completedAt: null,
      updatedAt: Date.parse("2026-12-13T17:00:00+01:00"),
    };
    const reopenedWithStaleTs = {
      id: "reopened-stale",
      status: "doing",
      completedAt: Date.parse("2026-12-13T11:00:00+01:00"),
      updatedAt: Date.parse("2026-12-13T17:00:00+01:00"),
    };
    const reCompleted = {
      id: "recompleted",
      status: "done",
      completedAt: Date.parse("2026-12-13T16:30:00+01:00"),
      updatedAt: Date.parse("2026-12-13T16:30:00+01:00"),
    };

    expect(getTaskCompletionTimestamp(reopened)).toBeNull();
    expect(getTaskCompletionTimestamp(reopenedWithStaleTs)).toBeNull();
    expect(getTaskCompletionTimestamp(reCompleted)).toBe(Date.parse("2026-12-13T16:30:00+01:00"));

    const stats = computeCompletionStats([reopened, reopenedWithStaleTs, reCompleted], now);
    expect(stats.doneTodayCount).toBe(1);
    expect(stats.doneLast7Days).toBe(1);
  });

  it("ošetří historické hotové úkoly bez completedAt fallbackem na updatedAt a ignoruje smazané", () => {
    const now = Date.parse("2026-12-13T18:00:00+01:00");
    const legacyDone = {
      id: "legacy-1",
      status: "done",
      completedAt: null,
      updatedAt: Date.parse("2026-12-11T12:00:00+01:00"),
    };
    const deletedDone = {
      id: "deleted-1",
      status: "deleted",
      completedAt: Date.parse("2026-12-13T12:00:00+01:00"),
      updatedAt: Date.parse("2026-12-13T12:00:00+01:00"),
    };

    const stats = computeCompletionStats([legacyDone, deletedDone], now);
    expect(stats.doneTodayCount).toBe(0);
    expect(stats.doneLast7Days).toBe(1);
  });

  it("rozlišuje posledních 7 kalendářních dní a 4 předchozí týdenní okna v Europe/Prague vč. DST přechodů", () => {
    // 2026-03-29 byl v Europe/Prague 23hodinový den přechodu na letní čas (SELČ / CEST)
    // 2026-10-25 byl v Europe/Prague 25hodinový den přechodu na zimní čas (SEČ / CET)
    expect(shiftDateKey("2026-03-30", -1)).toBe("2026-03-29");
    expect(shiftDateKey("2026-10-26", -1)).toBe("2026-10-25");

    // Půlnoc v Europe/Prague (+01:00): 2026-12-12 23:30 UTC už je 2026-12-13 00:30 v Praze
    expect(getPragueDateKey("2026-12-12T23:30:00Z")).toBe("2026-12-13");
    expect(getPragueDateKey("2026-12-12T22:59:59Z")).toBe("2026-12-12");

    // Přes letní změnu času (2026-04-01 = středa po přechodu 29. 3.)
    const dstNow = Date.parse("2026-04-01T15:00:00+02:00");
    const dstTasks = [
      { id: "d1", status: "done", completedAt: Date.parse("2026-04-01T10:00:00+02:00") },
      { id: "d2", status: "done", completedAt: Date.parse("2026-03-31T23:30:00+02:00") },
      { id: "d3", status: "done", completedAt: Date.parse("2026-03-30T12:00:00+02:00") },
      { id: "d4", status: "done", completedAt: Date.parse("2026-03-29T01:30:00+01:00") }, // před přepnutím ve 2:00
      { id: "d5", status: "done", completedAt: Date.parse("2026-03-26T00:05:00+01:00") }, // před 6 dny (v okně 7 dní)
      { id: "d6-outside", status: "done", completedAt: Date.parse("2026-03-25T23:55:00+01:00") }, // před 7 dny -> předchozí okno
    ];

    const stats = computeCompletionStats(dstTasks, dstNow);
    expect(stats.doneTodayCount).toBe(1);
    expect(stats.doneLast7Days).toBe(5); // d1..d5 v oknech 2026-03-26..2026-04-01
    expect(stats.doneWeekAvg).toBe(0.25); // d6-outside v 1 ze 4 předchozích 7denních oken
    expect(stats.streak.current).toBe(4); // 1.4., 31.3., 30.3., 29.3. nepřetržitě přes DST den
  });
});
