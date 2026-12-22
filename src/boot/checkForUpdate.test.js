import { describe, expect, it } from "vitest";
import { checkForUpdate } from "./checkForUpdate.js";

const nav = (registration) => ({ serviceWorker: { getRegistration: async () => registration } });

describe("ruční kontrola nové verze", () => {
  it("bez service workeru se verze bere rovnou ze serveru", async () => {
    expect(await checkForUpdate({})).toBe("unsupported");
    expect(await checkForUpdate(nav(undefined))).toBe("unsupported");
  });
  it("pozná aktuální verzi, připravenou verzi i výpadek", async () => {
    expect(await checkForUpdate(nav({ update: async () => {} }))).toBe("current");
    const found = { update: async () => { found.installing = {}; } };
    expect(await checkForUpdate(nav(found))).toBe("ready");
    expect(await checkForUpdate(nav({ update: async () => {}, waiting: {} }))).toBe("ready");
    expect(await checkForUpdate(nav({ update: async () => { throw new Error("offline"); } }))).toBe("failed");
  });
});
