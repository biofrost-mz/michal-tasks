import { beforeEach, describe, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({ row: null, writes: 0 }));

// Malá náhrada databáze: jeden řádek, podmíněný zápis a čas poslední změny.
vi.mock("../supabase.js", () => ({
  supabase: {
    from: () => {
      const filters = [];
      let patch = null;
      const run = () => {
        const match = server.row && filters.every(([k, v]) => server.row[k] === v);
        if (!match) return [];
        if (patch) { Object.assign(server.row, patch); server.writes += 1; }
        return [{ ...server.row }];
      };
      const chain = {
        update: (p) => { patch = p; return chain; },
        select: () => chain,
        eq: (k, v) => { filters.push([k, v]); return chain; },
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        then: (ok, fail) => Promise.resolve({ data: run(), error: null }).then(ok, fail),
      };
      return chain;
    },
  },
}));

import { normalizeNote, saveNoteDB } from "./noteService.js";

const remote = (patch) => Object.assign(server.row, patch);

describe("saveNoteDB: souběh dvou zařízení", () => {
  let base;
  beforeEach(() => {
    server.row = { id: "n", title: "Nápady", content: "<p>Kniha</p>", updated_at: "r1", pinned: false };
    server.writes = 0;
    base = normalizeNote(server.row).server;
  });

  it("bez cizí změny uloží přímo", async () => {
    const result = await saveNoteDB("n", { content: "<p>Kniha, hrnek</p>", updated_at: "r2" }, base);
    expect(server.row.content).toBe("<p>Kniha, hrnek</p>");
    expect(result.server).toEqual({ revision: "r2", title: "Nápady", content: "<p>Kniha, hrnek</p>" });
  });

  it("nepřepíše novější text z druhého zařízení a vrátí ho", async () => {
    remote({ content: "<p>Z telefonu</p>", updated_at: "r-telefon" });
    await expect(saveNoteDB("n", { title: "Nápady", content: "<p>Z Macu</p>", updated_at: "r2" }, base))
      .rejects.toMatchObject({ code: "NOTE_CONFLICT", server: { content: "<p>Z telefonu</p>", revision: "r-telefon" } });
    expect(server.row.content).toBe("<p>Z telefonu</p>");
    expect(server.writes).toBe(0);
  });

  it("sloučí název z jednoho a text z druhého zařízení", async () => {
    remote({ title: "Dárky", updated_at: "r-telefon" });
    await saveNoteDB("n", { title: "Nápady", content: "<p>Z Macu</p>", updated_at: "r2" }, base);
    expect(server.row).toMatchObject({ title: "Dárky", content: "<p>Z Macu</p>" });
  });

  it("připnutí nebo štítek z druhého zařízení není střet", async () => {
    remote({ pinned: true, updated_at: "r-telefon" });
    await saveNoteDB("n", { content: "<p>Z Macu</p>", updated_at: "r2" }, base);
    expect(server.row).toMatchObject({ pinned: true, content: "<p>Z Macu</p>" });
  });

  it("připnutí zastaralé poznámky neotevře cestu k pozdějšímu přepsání textu", async () => {
    remote({ content: "<p>Z telefonu</p>", updated_at: "r-telefon" });
    const pinned = await saveNoteDB("n", { pinned: true, updated_at: "r2" }, base);
    expect(server.row).toMatchObject({ pinned: true, content: "<p>Z telefonu</p>" });
    await expect(saveNoteDB("n", { content: "<p>Z Macu</p>", updated_at: "r3" }, pinned.base))
      .rejects.toMatchObject({ code: "NOTE_CONFLICT" });
  });

  it("navazující uložení po sloučení nevrátí starý název ani nehlásí falešný střet", async () => {
    remote({ title: "Dárky", updated_at: "r-telefon" });
    const first = await saveNoteDB("n", { title: "Nápady", content: "<p>A</p>", updated_at: "r2" }, base);
    await saveNoteDB("n", { title: "Nápady", content: "<p>AB</p>", updated_at: "r3" }, first.base);
    expect(server.row).toMatchObject({ title: "Dárky", content: "<p>AB</p>" });
  });

  it("opakování zápisu, který se povedl a ztratila se odpověď, není střet", async () => {
    remote({ content: "<p>Z Macu</p>", updated_at: "r2" });
    await saveNoteDB("n", { content: "<p>Z Macu</p>", updated_at: "r3" }, base);
    expect(server.row.content).toBe("<p>Z Macu</p>");
  });

  it("smazaný nebo nepřístupný řádek hlásí neuložení", async () => {
    server.row = null;
    await expect(saveNoteDB("n", { content: "x" }, base)).rejects.toMatchObject({ code: "NOTE_NOT_UPDATED" });
  });
});
