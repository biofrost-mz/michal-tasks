import { describe, expect, it } from "vitest";
import { startFromDraft } from "./draftBase.js";

const server = { revision: "r2", title: "Nápady", content: "<p>Server</p>" };
const note = { title: "Nápady", content: "<p>Server</p>", updatedAt: 200, server };
const draft = { title: "Nápady", content: "<p>Moje</p>", updatedAt: 100, baseRevision: "r2" };

describe("koncept po znovuotevření poznámky", () => {
  it("koncept ze stejné verze se obnoví a uloží bez střetu", () => {
    expect(startFromDraft(draft, note)).toEqual({ draft, base: server, stale: false });
  });
  it("koncept ze starší verze se nezahodí, ale vyvolá rozhodnutí", () => {
    const old = { ...draft, baseRevision: "r1" };
    const result = startFromDraft(old, note);
    expect(result).toMatchObject({ draft: old, stale: true, base: { revision: "r1" } });
  });
  it("koncept shodný se serverem už není potřeba", () => {
    expect(startFromDraft({ ...draft, baseRevision: "r1", content: "<p>Server</p>" }, note)).toEqual({ draft: null, base: server, stale: false });
  });
  it("starší koncept bez údaje o verzi se řídí časem jako dosud", () => {
    const { baseRevision: _drop, ...legacy } = draft;
    expect(startFromDraft(legacy, note).draft).toBeNull();
    expect(startFromDraft({ ...legacy, updatedAt: 300 }, note).draft).not.toBeNull();
  });
  it("nová neuložená poznámka se obnoví vždy", () => {
    expect(startFromDraft({ ...draft, baseRevision: undefined }, { ...note, persisted: false, server: undefined })).toMatchObject({ stale: false, base: null, draft: { content: "<p>Moje</p>" } });
  });
});
