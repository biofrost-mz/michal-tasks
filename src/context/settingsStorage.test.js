// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { readSettings, writeSettings } from "./settingsStorage.js";

const key = "mt3:settings";
afterEach(() => {
  vi.restoreAllMocks();
  delete window.storage;
  localStorage.removeItem(key);
});

it("distinguishes a new profile from an unreadable one", async () => {
  expect(await readSettings(key)).toEqual({ ok: true, value: null });
  localStorage.setItem(key, "{");
  expect(await readSettings(key)).toMatchObject({ ok: false });
  expect(localStorage.getItem(key)).toBe("{");
});

it("round-trips an older profile without changing its schema", async () => {
  const profile = { dk: true, accent: "amber", defaultPage: "tasks" };
  expect(await writeSettings(key, profile)).toEqual({ ok: true });
  expect(localStorage.getItem(key)).toBe(JSON.stringify(profile));
  expect(await readSettings(key)).toEqual({ ok: true, value: profile });
});

it("reports a rejected local write and allows a retry", async () => {
  const error = new DOMException("Full", "QuotaExceededError");
  vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
    throw error;
  });
  const profile = { density: "compact" };
  expect(await writeSettings(key, profile)).toEqual({ ok: false, error });
  expect(await writeSettings(key, profile)).toEqual({ ok: true });
});

it("keeps the async host adapter authoritative even if it rejects a write", async () => {
  const error = new Error("storage unavailable");
  window.storage = {
    get: vi.fn().mockResolvedValue({ value: '{"dk":true}' }),
    set: vi.fn().mockRejectedValue(error),
  };
  expect(await readSettings(key)).toEqual({ ok: true, value: { dk: true } });
  expect(await writeSettings(key, { dk: false })).toEqual({ ok: false, error });
  expect(window.storage.set).toHaveBeenCalledWith(key, '{"dk":false}');
  expect(localStorage.getItem(key)).toBeNull();
});
