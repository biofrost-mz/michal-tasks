import { expect, it } from "vitest";
import { dayKey, dueText, reminderPresets } from "./dates.js";

it("počítá dny přes konec měsíce i změnu času", () => {
  expect(dayKey(1, new Date(2026, 11, 31, 23, 50))).toBe("2027-01-01");
  expect(dayKey(1, new Date(2026, 9, 24, 23, 50))).toBe("2026-10-25");
});
it("pojmenuje dnešek a zítřek", () => {
  const now = new Date(2026, 11, 22, 10);
  expect([dueText("2026-12-22", now), dueText("2026-12-23", now), dueText("", now)]).toEqual(["Dnes", "Zítra", ""]);
});
it("nabídne večer jen dokud má smysl a ráno vždy na další den", () => {
  const morning = reminderPresets(new Date(2026, 11, 22, 10));
  expect(morning.map((p) => p.id)).toEqual(["hour", "evening", "morning"]);
  expect(morning[2].at).toEqual(new Date(2026, 11, 23, 8));
  expect(reminderPresets(new Date(2026, 11, 22, 18, 45)).map((p) => p.id)).toEqual(["hour", "morning"]);
});
