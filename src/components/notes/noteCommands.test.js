import { describe, expect, it } from "vitest";
import { findCommands, slashQuery } from "./noteCommands.js";

describe("nabídka „/“", () => {
  it("otevře se na začátku i za mezerou, ne uvnitř adresy", () => {
    expect(slashQuery("/")).toBe("");
    expect(slashQuery("text /nad")).toBe("nad");
    expect(slashQuery("a/b")).toBe(null);
    expect(slashQuery("https://x")).toBe(null);
    expect(slashQuery("/ něco")).toBe(null);
  });
  it("hledá bez háčků a podle dalších slov", () => {
    expect(findCommands("ukol").map((x) => x.id)).toEqual(["todo"]);
    expect(findCommands("tab").map((x) => x.id)).toEqual(["table"]);
    expect(findCommands("nadpis 2").map((x) => x.id)).toEqual(["h2"]);
    expect(findCommands("fotka").map((x) => x.id)).toEqual(["image"]);
    expect(findCommands("zzz")).toEqual([]);
  });
});
