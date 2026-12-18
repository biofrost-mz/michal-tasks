// @vitest-environment jsdom
import { it, expect, afterEach, vi } from "vitest";
import {
  defaults,
  initials,
  keyFor,
  expiry,
  effective,
  preferences,
  validHours,
  readLocal,
  saveLocal,
} from "./profilePreferences.js";

const key = keyFor("a", "studio");
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

it("uses the first and last initials, including Czech letters", () => {
  expect(initials("  eva Marie  šímová  ")).toBe("EŠ");
  expect(initials("   ")).toBe("?");
});
it("expires the message and availability together without affecting identity", () => {
  const now = new Date(2026, 11, 18, 23, 50).getTime();
  const until = expiry("day", now);
  expect(until).toBe(new Date(2026, 11, 19, 0, 0).getTime());
  expect(expiry("30", now)).toBe(now + 1800000);
  expect(expiry("none", now)).toBeNull();
  const p = {
    ...defaults,
    status: 2,
    note: "Schůzka",
    until,
    title: "Designér",
  };
  expect(effective(p, until - 1)).toEqual(p);
  expect(effective(p, until)).toEqual({ ...defaults, title: "Designér" });
});
it("only accepts a valid working week and same-day interval", () => {
  expect(validHours(defaults)).toBe(true);
  for (const patch of [
    { days: [] },
    { days: [1, 1] },
    { days: [-1] },
    { from: "17:00" },
    { to: "25:00" },
    { from: "19:00" },
    { to: "12:65" },
  ]) {
    expect(validHours({ ...defaults, ...patch })).toBe(false);
  }
});
it("rejects malformed, oversized or unknown choices", () => {
  for (const patch of [
    { theme: 6 },
    { art: 8 },
    { status: "0" },
    { note: "x".repeat(121) },
    { shareMail: "yes" },
    { until: -1 },
    { title: null },
  ]) {
    expect(preferences({ ...defaults, ...patch })).toBeNull();
  }
});
it("does not copy account fields into local preferences or mix workspaces", async () => {
  const p = { ...defaults, title: "  Grafička ", art: 2 };
  expect(
    await saveLocal(key, defaults, {
      ...p,
      name: "Eva",
      email: "eva@example.invalid",
      role: "owner",
    }),
  ).toBe("ok");
  expect(JSON.parse(localStorage.getItem(key))).toEqual({
    ...p,
    title: "Grafička",
  });
  expect(await readLocal(keyFor("b", "studio"))).toEqual(defaults);
  expect(await readLocal(keyFor("a", "home"))).toEqual(defaults);
});
it("prevents stale local saves and accepts a retry of the same changes", async () => {
  const p = { ...defaults, theme: 1 };
  expect(await saveLocal(key, defaults, p)).toBe("ok");
  expect(await saveLocal(key, defaults, p)).toBe("ok");
  expect(await saveLocal(key, defaults, { ...p, theme: 2 })).toBe("conflict");
  expect(await readLocal(key)).toEqual(p);
});
it("preserves unreadable data and handles refused writes", async () => {
  localStorage.setItem(key, "{");
  expect(await readLocal(key)).toBeNull();
  expect(await saveLocal(key, defaults, defaults)).toBe("error");
  expect(localStorage.getItem(key)).toBe("{");
  localStorage.removeItem(key);
  vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
    throw Error("quota");
  });
  expect(await saveLocal(key, defaults, { ...defaults, theme: 4 })).toBe(
    "error",
  );
  expect(localStorage.getItem(key)).toBeNull();
});
