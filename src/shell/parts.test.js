import { describe, expect, it } from "vitest";
import { initials, spaceColor } from "./parts.jsx";

describe("initials", () => {
  it("vynechá pomlčky a symboly", () => {
    expect(initials("Zentero – test RLS")).toBe("ZT");
    expect(initials("Studio Forma")).toBe("SF");
    expect(initials("ščk")).toBe("Š");
    expect(initials("— ")).toBe("?");
    expect(initials("")).toBe("?");
  });
  it("barva dlaždice je stabilní", () => {
    expect(spaceColor("ws-a")).toBe(spaceColor("ws-a"));
  });
});
