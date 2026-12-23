import { describe, expect, it } from "vitest";
import { digestDue, pragueNow, reminderSince, reminderUntil } from "./schedule.ts";

describe("čas připomínek a souhrnu", () => {
  it("dohání připomínky 12 hodin zpět", () => {
    expect(reminderSince(new Date("2026-12-23T12:00:00Z"))).toBe("2026-12-23T00:00:00.000Z");
  });
  it("připomínka nepřijde dřív než v nastavený čas, jen srovná rozběh plánovače", () => {
    expect(reminderUntil(new Date("2026-12-23T12:00:00Z"))).toBe("2026-12-23T12:00:30.000Z");
  });
  it("počítá v Praze, v zimě i v létě, a půlnoc je 0", () => {
    expect(pragueNow(new Date("2026-12-23T07:00:00Z"))).toEqual({ date: "2026-12-23", hour: 8 });
    expect(pragueNow(new Date("2026-07-01T06:00:00Z"))).toEqual({ date: "2026-07-01", hour: 8 });
    expect(pragueNow(new Date("2026-12-22T23:10:00Z"))).toEqual({ date: "2026-12-23", hour: 0 });
  });
  it("souhrn jde ve zvolenou hodinu, jednou denně a po výpadku se dožene", () => {
    const at = (h: number) => new Date(Date.UTC(2026, 11, 23, h - 1));
    const pref = { digest_hour: 9 };
    expect(digestDue(pref, null, at(8))).toBe(false);
    expect(digestDue(pref, "2026-12-22", at(9))).toBe(true);
    expect(digestDue(pref, "2026-12-23", at(10))).toBe(false);
    expect(digestDue(pref, null, at(12))).toBe(true);
    expect(digestDue(pref, null, at(13))).toBe(false);
    expect(digestDue(undefined, null, at(8))).toBe(true);
  });
});
