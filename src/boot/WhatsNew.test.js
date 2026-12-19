import { describe, expect, it, vi } from "vitest";

vi.mock("../context/AppContext.jsx", () => ({ useApp: () => ({}) }));
import { shouldShowWhatsNew } from "./WhatsNew.jsx";
import { APP_VERSION } from "../appMeta.js";
import { RELEASES } from "../releaseNotes.js";
import pkg from "../../package.json";

describe("Co je nového", () => {
  it("aktuální verze má záznam v novinkách a sedí s package.json", () => {
    expect(RELEASES[0].version).toBe(APP_VERSION);
    expect(pkg.version).toBe(APP_VERSION);
    expect(RELEASES[0].items.length).toBeGreaterThan(0);
  });
  it("ukáže se po aktualizaci a jen jednou", () => {
    expect(shouldShowWhatsNew(null, "2.2.0", [{ version: "2.2.0" }])).toBe(true);
    expect(shouldShowWhatsNew("2.1.8", "2.2.0", [{ version: "2.2.0" }])).toBe(true);
    expect(shouldShowWhatsNew("2.2.0", "2.2.0", [{ version: "2.2.0" }])).toBe(false);
    expect(shouldShowWhatsNew("2.1.8", "2.2.1", [{ version: "2.2.0" }])).toBe(false);
  });
});
