// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import {
  forest,
  SETTINGS_KEY as key,
  resolveSettings,
  persistSettings,
} from "./appearance.js";

import {
  visualSettings,
  preset,
  surfaceDefaults,
  validateName,
  actionColor,
  normalizeSurfaces,
} from "../design/themeOptions.js";
const read = () => JSON.parse(localStorage.getItem(key));
const setup = (raw) => localStorage.setItem(key, JSON.stringify(raw));
const save = (patch, expected, pilot = true) =>
  persistSettings({ key, userId: "a", pilot, patch, expected });
afterEach(() => {
  vi.restoreAllMocks();
  delete window.storage;
  localStorage.removeItem(key);
});

it("uses Forest only for new signed-in profiles in the pilot", () => {
  expect(resolveSettings(null, "a", true)).toMatchObject(forest);
  expect(resolveSettings(null, null, true).accent).toBe("amber");
  expect(resolveSettings(null, "a", false).accent).toBe("amber");
  expect(
    resolveSettings({ dk: false, accent: "amber" }, "a", true),
  ).toMatchObject({ themeMode: "light", accent: "amber", font: "original" });
  expect(
    resolveSettings(
      { accent: "constructor", themeMode: "invalid", density: "bad" },
      "a",
      true,
    ),
  ).toMatchObject({
    themeMode: "dark",
    accent: "amber",
    density: "comfortable",
  });
});

it("persists an atomic backward-compatible profile, retaining unrelated preferences", async () => {
  const existing = {
    dk: true,
    defaultPage: "notes",
    another: 42,
    "zentero.ui.v1": { b: { font: "outfit" } },
  };
  setup(existing);
  const updated = {
    ...forest,
    font: "inter",
    accent: "yellow",
    reducedTransparency: true,
  };
  const result = await save(updated, resolveSettings(existing, "a", true));
  expect(result.ok).toBe(true);
  expect(read()).toMatchObject({ ...existing, accent: "amber" });
  expect(resolveSettings(read(), "a", true)).toMatchObject(updated);
  expect(resolveSettings(read(), "a", false)).toMatchObject({
    font: "original",
    accent: "amber",
  });
  expect(resolveSettings(read(), "b", true)).toMatchObject({
    font: "outfit",
    accent: "amber",
    reducedTransparency: false,
  });
  expect(resolveSettings(read(), null, true)).toMatchObject({
    font: "original",
    accent: "amber",
  });
  await save({ defaultPage: "timeline" }, undefined, false);
  expect(resolveSettings(read(), "a", true)).toMatchObject({
    ...updated,
    defaultPage: "timeline",
  });
  await save({ accent: "sky" }, undefined, false);
  expect(resolveSettings(read(), "a", true)).toMatchObject({
    font: "inter",
    accent: "sky",
  });
});

it("keeps the mobile bar counters on unless this account turns them off", async () => {
  expect(resolveSettings(null, "a", true).navBadges).toBe(true);
  expect(resolveSettings({ accent: "rose" }, "a", false).navBadges).toBe(true);
  setup({ accent: "rose", "zentero.ui.v1": { b: { navBadges: "nesmysl" } } });
  await save({ navBadges: false });
  expect(resolveSettings(read(), "a", true).navBadges).toBe(false);
  expect(resolveSettings(read(), "b", true).navBadges).toBe(true);
  await save({ navBadges: true });
  expect(resolveSettings(read(), "a", true).navBadges).toBe(true);
});

it("retains Forest when the first change affects only the start page", async () => {
  await save({ defaultPage: "projects" });
  expect(resolveSettings(read(), "a", true)).toMatchObject({
    ...forest,
    defaultPage: "projects",
  });
});

it("does not overwrite damaged JSON, an incompatible extension or an unreadable host", async () => {
  for (const raw of ["{", "[]", '{"zentero.ui.v1":false}']) {
    localStorage.setItem(key, raw);
    expect(await save(forest)).toMatchObject({ ok: false, reason: "read" });
    expect(localStorage.getItem(key)).toBe(raw);
  }
  window.storage = {
    get: vi.fn().mockRejectedValue(new Error()),
    set: vi.fn(),
  };
  expect(await save(forest)).toMatchObject({ ok: false, reason: "read" });
  expect(window.storage.set).not.toHaveBeenCalled();
});

it("recovers from a rejected write without changing the saved settings", async () => {
  setup({ accent: "rose" });
  vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
    throw Error("quota");
  });
  expect(await save(forest)).toMatchObject({ ok: false, reason: "write" });
  expect(read()).toEqual({ accent: "rose" });
  expect((await save(forest)).ok).toBe(true);
  expect(resolveSettings(read(), "a", true)).toMatchObject(forest);
});

it("preserves newer edits from another tab, but merges unrelated changes", async () => {
  const expected = resolveSettings(null, "a", true);
  await save({ defaultPage: "notes" });
  expect((await save({ ...forest, font: "outfit" }, expected)).ok).toBe(true);
  expect(await save(forest, expected)).toMatchObject({
    ok: false,
    reason: "conflict",
  });
  expect(resolveSettings(read(), "a", true)).toMatchObject({
    font: "outfit",
    defaultPage: "notes",
  });
});

it("serializes delayed writes before reading for the next update", async () => {
  let value = null;
  window.storage = {
    get: async () => ({ value }),
    set: async (_key, next) => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      value = next;
    },
  };
  await Promise.all([
    save({ density: "compact" }),
    save({ defaultPage: "tasks" }),
    save({ themeMode: "light" }),
  ]);
  expect(JSON.parse(value)).toMatchObject({
    density: "compact",
    defaultPage: "tasks",
    themeMode: "light",
  });
});

const night = {
  id: "test",
  name: "Noc",
  values: visualSettings({
    ...forest,
    ...preset("Midnight"),
    reducedMotion: true,
  }),
};

it("keeps the library per account and separate from the active appearance", async () => {
  expect(night.values).not.toHaveProperty("reducedMotion");
  expect(night.values).not.toHaveProperty("reducedTransparency");
  const expected = resolveSettings(null, "a", true);
  await save({ themes: [night] }, { themes: [] });
  expect(resolveSettings(read(), "b", true).themes).toEqual([]);
  expect(resolveSettings(read(), "a", false).themes).toEqual([]);
  expect(resolveSettings(read(), "a", true)).toMatchObject({
    ...forest,
    themes: [night],
  });
  expect((await save({ ...forest, ...preset("Paper") }, expected)).ok).toBe(
    true,
  );
  expect(resolveSettings(read(), "a", true)).toMatchObject({
    ...preset("Paper"),
    themes: [night],
  });
  expect((await save({ themes: [] }, { themes: [night] })).ok).toBe(true);
  expect(resolveSettings(read(), "a", true)).toMatchObject({
    ...preset("Paper"),
    themes: [],
  });
});
it("does not undo a later gallery edit from a second tab", async () => {
  await save({ themes: [night] }, { themes: [] });
  await save({ themes: [{ ...night, name: "Později" }] }, { themes: [night] });
  const current = read();
  expect(await save({ themes: [] }, { themes: [night] })).toMatchObject({
    ok: false,
    reason: "conflict",
  });
  expect(read()).toEqual(current);
});
it("preserves the custom accent across pilot rollback and reset leaves the library intact", async () => {
  await save({
    ...forest,
    accent: "custom",
    customHex: "#abc123",
    themes: [night],
  });
  expect(resolveSettings(read(), "a", false).accent).toBe("emerald");
  expect(resolveSettings(read(), "a", true)).toMatchObject({
    accent: "custom",
    customHex: "#abc123",
  });
  await save(forest);
  expect(resolveSettings(read(), "a", true)).toMatchObject({
    ...forest,
    themes: [night],
  });
});
it("rejects malformed entries and bounds settings from storage", () => {
  expect(
    normalizeSurfaces({
      customHex: "red",
      intensity: -1,
      size: 222,
      material: "constructor",
      pattern: "url()",
      background: "",
    }),
  ).toEqual(surfaceDefaults);
  const raw = {
    "zentero.ui.v1": {
      a: { themes: [null, night, night, { name: " ", id: "11", values: {} }] },
    },
  };
  expect(resolveSettings(raw, "a", true).themes).toEqual([night]);
});
it("keeps theme names distinct after trimming and Unicode normalization", () => {
  const existing = [{ id: "1", name: "Žlutá" }];
  expect(validateName("  žlutá ".normalize("NFD"), existing)).toBeTruthy();
  expect(validateName("  ", existing)).toBeTruthy();
  expect(validateName(" Forest ", existing)).toBeTruthy();
  expect(validateName("les", existing)).toBeTruthy();
  expect(validateName("Žlutá", existing, "1")).toBe("");
});
it("adapts custom colors for both light and dark surfaces", () => {
  expect(actionColor("custom", "#ffffff", false)).not.toBe("#ffffff");
  expect(actionColor("custom", "#000000", true)).not.toBe("#000000");
  expect(actionColor("custom", "#000000", false)).toBe("#000000");
  expect(actionColor("custom", "#ffffff", true)).toBe("#ffffff");
  expect(actionColor("custom", "var(--invalid)", true)).toBeUndefined();
});
