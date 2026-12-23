import { describe, expect, it, vi } from "vitest";
import { activityMark, isQuietSince, markDataChange, reuseUnchanged, trackWrites } from "./dataActivity.js";

describe("dataActivity", () => {
  it("běžící zápis brání obnově a dokončený zápis zneplatní dřív stažená data", async () => {
    let release;
    const tracked = trackWrites(vi.fn(() => new Promise((r) => { release = r; })));
    const before = activityMark();
    const write = tracked("https://x.test/rest/v1/tasks", { method: "PATCH" });
    expect(isQuietSince(before)).toBe(false);
    release("ok");
    expect(await write).toBe("ok");
    expect(isQuietSince(before)).toBe(false);
    expect(isQuietSince(activityMark())).toBe(true);
  });

  it("čtení ani neúspěšný zápis obnovu nezablokují natrvalo", async () => {
    const mark = activityMark();
    await trackWrites(async () => "ok")("https://x.test/rest/v1/tasks", { method: "GET" });
    expect(isQuietSince(mark)).toBe(true);
    await expect(trackWrites(async () => { throw new Error("offline"); })("https://x.test/rest/v1/tasks", { method: "POST" })).rejects.toThrow();
    expect(isQuietSince(activityMark())).toBe(true);
  });

  it("změna z druhého zařízení zneplatní rozběhnuté čtení", () => {
    const mark = activityMark();
    markDataChange();
    expect(isQuietSince(mark)).toBe(false);
  });

  it("nezměněným položkám ponechá stejný objekt", () => {
    const a = { id: "a", v: 1 }, b = { id: "b", v: 1 };
    const next = reuseUnchanged([a, b], [{ id: "a", v: 1 }, { id: "b", v: 2 }]);
    expect(next[0]).toBe(a);
    expect(next[1]).toEqual({ id: "b", v: 2 });
  });

  it("odeslání osobního nastavení nezahodí právě stahované úkoly", async () => {
    const mark = activityMark();
    await trackWrites(async () => "ok")("https://x.test/rest/v1/user_preferences?select=revision", { method: "POST" });
    expect(isQuietSince(mark)).toBe(true);
  });
});
