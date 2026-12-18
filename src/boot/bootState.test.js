import { describe, expect, it } from "vitest";
import { bootView, SHOW_STATUS_MS, SLOW_MS, STUCK_MS } from "./bootState.js";

describe("bootView", () => {
  it("rychlý start: jen logo, bez textu", () => {
    const v = bootView({ phase: "auth", elapsed: 100 });
    expect(v).toMatchObject({ kind: "loading", showStatus: false, slow: false, text: null, action: null });
  });

  it("odliší ověření přihlášení od načítání dat", () => {
    expect(bootView({ phase: "auth", elapsed: SHOW_STATUS_MS }).label).toBe("Ověřuji přihlášení…");
    expect(bootView({ phase: "data", elapsed: SHOW_STATUS_MS }).label).toBe("Načítám tvůj prostor…");
    expect(bootView({ phase: "auth", elapsed: SLOW_MS }).text).toMatch(/přihlášení trvá déle/);
    expect(bootView({ phase: "data", elapsed: SLOW_MS }).text).toMatch(/dat trvá déle/);
  });

  it("dlouhé čekání nabídne nové načtení", () => {
    expect(bootView({ phase: "data", elapsed: STUCK_MS - 1 }).action).toBeNull();
    expect(bootView({ phase: "data", elapsed: STUCK_MS }).action).toBe("reload");
  });

  it("chyba načtení neukáže prázdný prostor, nabídne opakování", () => {
    const v = bootView({ phase: "done", loadError: "fetch failed", hasWorkspace: false, online: true });
    expect(v).toMatchObject({ kind: "error", action: "retry", detail: "fetch failed" });
  });

  it("offline bez dat se liší od chyby; offline s daty je připraveno", () => {
    expect(bootView({ phase: "done", loadError: "x", hasWorkspace: false, online: false }).kind).toBe("offline");
    expect(bootView({ phase: "done", loadError: "x", hasWorkspace: true, online: false }).kind).toBe("ready");
    expect(bootView({ phase: "data", online: false, elapsed: 0 })).toMatchObject({ showStatus: true, text: expect.stringMatching(/Bez připojení/) });
  });
});
