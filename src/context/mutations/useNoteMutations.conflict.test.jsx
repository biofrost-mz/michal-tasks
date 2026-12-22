// @vitest-environment jsdom
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const server = vi.hoisted(() => ({ rows: new Map(), writes: 0, gate: null }));

vi.mock("../../supabase.js", () => ({
  supabase: {
    from: () => {
      const filters = [];
      let patch = null, insert = null;
      const run = async () => {
        if (server.gate) await server.gate;
        if (insert) {
          const row = { updated_at: `ins-${insert.id}`, ...insert };
          server.rows.set(row.id, row);
          return [{ ...row }];
        }
        const rows = [...server.rows.values()].filter((r) => filters.every(([k, v]) => r[k] === v));
        if (patch) rows.forEach((r) => { server.writes += 1; Object.assign(r, patch, { updated_at: `w${server.writes}` }); });
        return rows.map((r) => ({ ...r }));
      };
      const chain = {
        insert: (row) => { insert = row; return chain; },
        upsert: (row) => { insert = row; return chain; },
        update: (p) => { patch = p; return chain; },
        select: () => chain,
        eq: (k, v) => { filters.push([k, v]); return chain; },
        maybeSingle: async () => ({ data: (await run())[0] ?? null, error: null }),
        then: (ok, fail) => run().then((data) => ({ data, error: null })).then(ok, fail),
      };
      return chain;
    },
  },
}));

import { useNoteMutations } from "./useNoteMutations.js";
import { normalizeNote } from "../../services/noteService.js";
import { loadNoteDraft } from "../../utils/noteDraftStorage.js";

const mine = { title: "Nápady", content: "<p>Z Macu</p>" };

describe("poznámka upravená na dvou zařízeních", () => {
  let root, latest, reportError;

  function Harness({ initial }) {
    const [notes, setNotes] = useState(initial);
    const [deletedNotes, setDeletedNotes] = useState([]);
    const api = useNoteMutations({ notes, deletedNotes, setNotes, setDeletedNotes, userId: "u", activeWorkspaceId: "ws", reportError });
    React.useEffect(() => { latest = { notes, ...api }; });
    return null;
  }
  const row = () => server.rows.get("n");
  const note = () => latest.notes.find((n) => n.id === "n");
  const phoneWrites = (patch) => Object.assign(row(), patch, { updated_at: "telefon" });
  const conflicted = async () => {
    phoneWrites({ content: "<p>Z telefonu</p>" });
    let result;
    await act(async () => { result = await latest.updateNote("n", mine); });
    return result;
  };

  beforeEach(async () => {
    localStorage.clear();
    server.rows.clear();
    server.writes = 0;
    server.gate = null;
    reportError = vi.fn();
    server.rows.set("n", { id: "n", title: "Nápady", content: "<p>Kniha</p>", status: "draft", updated_at: "r1" });
    root = createRoot(document.createElement("div"));
    await act(async () => { root.render(<Harness initial={[normalizeNote(row())]} />); });
  });
  afterEach(async () => { await act(async () => { root.unmount(); }); });

  it("střet nic nepřepíše, moje verze zůstane na obrazovce i v zařízení", async () => {
    const result = await conflicted();
    expect(result).toMatchObject({ ok: false, reason: "conflict" });
    expect(row().content).toBe("<p>Z telefonu</p>");
    expect(note()).toMatchObject({ content: "<p>Z Macu</p>", hasUnsavedContent: true, conflict: { content: "<p>Z telefonu</p>" } });
    expect(loadNoteDraft("u", "ws", "n")).toMatchObject({ content: "<p>Z Macu</p>", baseRevision: "r1" });
    expect(reportError).toHaveBeenCalledTimes(1);
  });

  it("další psaní během střetu se ukládá jen do zařízení a neopakuje hlášku", async () => {
    await conflicted();
    await act(async () => { await latest.updateNote("n", { ...mine, content: "<p>Z Macu dál</p>" }); });
    expect(row().content).toBe("<p>Z telefonu</p>");
    expect(loadNoteDraft("u", "ws", "n").content).toBe("<p>Z Macu dál</p>");
    expect(reportError).toHaveBeenCalledTimes(1);
  });

  it("ponechat obě: novější zůstane a moje se uloží jako nová poznámka", async () => {
    await conflicted();
    await act(async () => { await latest.resolveNoteConflict("n", "both", mine); });
    expect(row().content).toBe("<p>Z telefonu</p>");
    expect(note()).toMatchObject({ content: "<p>Z telefonu</p>", hasUnsavedContent: false, conflict: null });
    expect([...server.rows.values()].find((r) => r.id !== "n")).toMatchObject({ title: "Nápady (moje verze)", content: "<p>Z Macu</p>" });
    expect(loadNoteDraft("u", "ws", "n")).toBeNull();
  });

  it("použít moji: vědomě přepíše novější verzi", async () => {
    await conflicted();
    await act(async () => { await latest.resolveNoteConflict("n", "mine", mine); });
    expect(row().content).toBe("<p>Z Macu</p>");
    expect(note()).toMatchObject({ hasUnsavedContent: false, conflict: null, saveError: null });
  });

  it("použít novější: převezme ji a další úprava se už uloží", async () => {
    await conflicted();
    await act(async () => { await latest.resolveNoteConflict("n", "theirs", mine); });
    expect(note()).toMatchObject({ content: "<p>Z telefonu</p>", hasUnsavedContent: false, conflict: null });
    await act(async () => { await latest.updateNote("n", { content: "<p>Z telefonu a Macu</p>" }); });
    expect(row().content).toBe("<p>Z telefonu a Macu</p>");
  });

  it("rychlé psaní: na sebe navazující uložení ze stejného editoru nejsou střet", async () => {
    const base = note().server;
    await act(async () => {
      await Promise.all(["a", "ab", "abc"].map((content) => latest.updateNote("n", { title: "Nápady", content }, { base })));
    });
    expect(row().content).toBe("abc");
    expect(note()).toMatchObject({ content: "abc", hasUnsavedContent: false });
    expect(note().conflict ?? null).toBeNull();
  });

  it("změna názvu na telefonu se po uložení textu na Macu objeví i tady", async () => {
    phoneWrites({ title: "Dárky" });
    await act(async () => { await latest.updateNote("n", mine); });
    expect(row()).toMatchObject({ title: "Dárky", content: "<p>Z Macu</p>" });
    expect(note()).toMatchObject({ title: "Dárky", content: "<p>Z Macu</p>" });
  });

  it("psaní do právě založené poznámky navazuje na její první uložení", async () => {
    let created;
    await act(async () => {
      created = latest.addNote({ id: "x", title: "", content: "" });
      await Promise.all([created.persistPromise, latest.updateNote("x", { title: "A", content: "1" })]);
    });
    await act(async () => { await latest.updateNote("x", { title: "A", content: "12" }); });
    expect(server.rows.get("x").content).toBe("12");
    expect(latest.notes.find((n) => n.id === "x").server.content).toBe("12");
  });
});
