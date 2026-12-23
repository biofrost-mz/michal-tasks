import { describe, expect, it } from "vitest";
import { getNextRecurrenceDueDate, nextOccurrence, shouldCreateRecurringTask } from "./recurrenceService.js";

describe("getNextRecurrenceDueDate", () => {
  it("spočítá další den pro denní opakování", () => {
    expect(getNextRecurrenceDueDate("daily", "2026-07-02")).toBe("2026-07-03");
  });

  it("u pracovních dnů přeskočí víkend (pátek → pondělí, sobota → pondělí)", () => {
    // 2026-07-03 je pátek
    expect(getNextRecurrenceDueDate("weekdays", "2026-07-03")).toBe("2026-07-06");
    // 2026-07-04 je sobota
    expect(getNextRecurrenceDueDate("weekdays", "2026-07-04")).toBe("2026-07-06");
    // 2026-07-02 je čtvrtek → pátek
    expect(getNextRecurrenceDueDate("weekdays", "2026-07-02")).toBe("2026-07-03");
  });

  it("spočítá další týden a dva týdny", () => {
    expect(getNextRecurrenceDueDate("weekly", "2026-07-02")).toBe("2026-07-09");
    expect(getNextRecurrenceDueDate("biweekly", "2026-07-02")).toBe("2026-07-16");
  });

  it("u měsíčního opakování drží lokální YYYY-MM-DD formát a nepřeteče konec měsíce", () => {
    expect(getNextRecurrenceDueDate("monthly", "2026-07-02")).toBe("2026-08-02");
    expect(getNextRecurrenceDueDate("monthly", "2026-01-31")).toBe("2026-02-28");
    expect(getNextRecurrenceDueDate("monthly", "2026-03-31")).toBe("2026-04-30");
  });

  it("po opožděném dokončení vybere nejbližší termín po dnešku", () => {
    expect(getNextRecurrenceDueDate("daily", "2026-07-02", undefined, "2026-07-10")).toBe("2026-07-11");
    expect(getNextRecurrenceDueDate("weekdays", "2026-07-02", undefined, "2026-07-10")).toBe("2026-07-13");
    expect(getNextRecurrenceDueDate("weekly", "2026-07-02", undefined, "2026-07-16")).toBe("2026-07-23");
    expect(getNextRecurrenceDueDate("biweekly", "2026-07-02", undefined, "2026-07-17")).toBe("2026-07-30");
  });

  it("předčasné dokončení nic nepřeskočí", () => {
    expect(getNextRecurrenceDueDate("weekly", "2026-07-20", undefined, "2026-07-16")).toBe("2026-07-27");
  });

  it("při dohánění více měsíců drží původní den, i když mezi nimi byl únor", () => {
    expect(getNextRecurrenceDueDate("monthly", "2026-01-31", undefined, "2026-03-05")).toBe("2026-03-31");
  });

  it("použije fallback datum, pokud úkol nemá termín", () => {
    expect(getNextRecurrenceDueDate("daily", null, new Date(2026, 6, 2))).toBe("2026-07-03");
  });

  it("ignoruje neznámé opakování", () => {
    expect(getNextRecurrenceDueDate("yearly", "2026-07-02")).toBeNull();
  });
});

describe("nextOccurrence", () => {
  const chain = (start, count, recurrence = "monthly") => {
    let now = { dueDate: start, recurrenceDay: null };
    return Array.from({ length: count }, () => (now = nextOccurrence({ recurrence, ...now })).dueDate);
  };

  it("měsíční z 31. se po krátkém měsíci vrátí na 31.", () => {
    expect(chain("2027-01-31", 4)).toEqual(["2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31"]);
    expect(chain("2027-01-30", 2)).toEqual(["2027-02-28", "2027-03-30"]);
  });

  it("den si pamatuje, jen když ho měsíc zkrátil", () => {
    expect(nextOccurrence({ recurrence: "monthly", dueDate: "2027-01-31" })).toEqual({ dueDate: "2027-02-28", recurrenceDay: 31 });
    expect(nextOccurrence({ recurrence: "monthly", dueDate: "2027-02-28", recurrenceDay: 31 })).toEqual({ dueDate: "2027-03-31", recurrenceDay: null });
    expect(nextOccurrence({ recurrence: "monthly", dueDate: "2027-02-28" })).toEqual({ dueDate: "2027-03-28", recurrenceDay: null });
  });

  it("ručně změněný termín má přednost před zapamatovaným dnem", () => {
    expect(nextOccurrence({ recurrence: "monthly", dueDate: "2027-02-15", recurrenceDay: 31 }).dueDate).toBe("2027-03-15");
  });

  it("dohání zmeškané měsíce i se zapamatovaným dnem", () => {
    expect(nextOccurrence({ recurrence: "monthly", dueDate: "2027-02-28", recurrenceDay: 31 }, "2027-04-10")).toEqual({ dueDate: "2027-04-30", recurrenceDay: 31 });
  });

  it("ostatní opakování den neukládají", () => {
    expect(nextOccurrence({ recurrence: "weekly", dueDate: "2027-01-31", recurrenceDay: 31 })).toEqual({ dueDate: "2027-02-07", recurrenceDay: null });
    expect(nextOccurrence({ recurrence: "yearly", dueDate: "2027-01-31" })).toBeNull();
  });
});

describe("shouldCreateRecurringTask", () => {
  it("vytvoří kopii jen při prvním přechodu do hotovo", () => {
    const recurringTask = { status: "todo", recurrence: "weekly" };

    expect(shouldCreateRecurringTask({ status: "todo" }, recurringTask, { status: "done" })).toBe(true);
    expect(shouldCreateRecurringTask({ status: "done" }, recurringTask, { status: "done" })).toBe(false);
  });

  it("podporuje opakování v pracovní dny", () => {
    expect(shouldCreateRecurringTask(
      { status: "todo" },
      { status: "done", recurrence: "weekdays" },
      { status: "done" },
    )).toBe(true);
  });

  it("nevytvoří kopii bez platného opakování", () => {
    expect(shouldCreateRecurringTask(
      { status: "todo" },
      { status: "done", recurrence: null },
      { status: "done" },
    )).toBe(false);
  });
});
