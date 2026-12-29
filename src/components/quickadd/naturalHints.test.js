import { expect, it } from "vitest";
import { naturalHints } from "./naturalHints.js";

it("respektuje ruční volby, zápory i nejednoznačné časy", () => {
  const form = { dueDate: "2030-01-03" };
  expect(naturalHints("Urgentně ráno", {...form, priority:"low"}, "existing", 0)).toEqual({});
  expect(naturalHints("Není urgentní, ne ráno", form, null, 0)).toEqual({});
  expect(naturalHints("Nespěchá", form, null, 0, "high")).toEqual({});
  expect(naturalHints("Ráno nebo večer", form, null, 0)).toEqual({});
  expect(naturalHints("Zavolat dopoledne", form, null, new Date("2030-01-03T11:00").getTime())).toEqual({});
});
