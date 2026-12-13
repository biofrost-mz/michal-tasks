// @vitest-environment jsdom
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { mockDbOps } = vi.hoisted(() => ({
  mockDbOps: {
    insert: vi.fn(),
    upsert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock("../../supabase.js", () => ({
  supabase: {
    from: vi.fn(() => ({
      insert: (payload) => ({
        select: async () => mockDbOps.insert(payload),
      }),
      upsert: (payload, opts) => ({
        select: async () => mockDbOps.upsert(payload, opts),
      }),
      update: (payload) => ({
        eq: (_col, id) => ({
          select: async () => mockDbOps.update(id, payload),
        }),
      }),
      delete: () => ({
        eq: async (_col, id) => mockDbOps.delete(id),
      }),
    })),
  },
}));

import { useNoteMutations } from "./useNoteMutations.js";
import { loadNoteDraft, saveNoteDraft, listNoteDrafts } from "../../utils/noteDraftStorage.js";

describe("useNoteMutations reliability (Sprint 02B.1 / Z03 / P0-8)", () => {
  let container;
  let root;
  let latest;
  let reportErrorSpy;
  let guardSpy;

  function Harness({ initialNotes = [], userId = "user-1", workspaceId = "ws-1" }) {
    const [notes, setNotes] = useState(initialNotes);
    const [deletedNotes, setDeletedNotes] = useState([]);
    const api = useNoteMutations({
      notes,
      deletedNotes,
      setNotes,
      setDeletedNotes,
      userId,
      activeWorkspaceId: workspaceId,
      reportError: reportErrorSpy,
      guardContentEdit: guardSpy,
    });
    React.useEffect(() => {
      latest = { notes, deletedNotes, ...api };
    });
    return null;
  }

  beforeEach(() => {
    localStorage.clear();
    mockDbOps.insert.mockReset();
    mockDbOps.upsert.mockReset();
    mockDbOps.update.mockReset();
    mockDbOps.delete.mockReset();
    reportErrorSpy = vi.fn();
    guardSpy = vi.fn(() => true);

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it("nová poznámka se uloží se správným workspace, přečká reload (DB) a smaže dočasný koncept", async () => {
    const dbNotes = [];
    mockDbOps.insert.mockImplementation(async (row) => {
      dbNotes.push(row);
      return { data: [{ id: row.id }], error: null };
    });

    await act(async () => {
      root.render(<Harness />);
    });

    let created;
    let insertResult;
    await act(async () => {
      created = latest.addNote({ title: "Zkušební", content: "<p>Věta</p>" });
      insertResult = await created.persistPromise;
    });

    expect(insertResult.ok).toBe(true);
    expect(dbNotes).toHaveLength(1);
    expect(dbNotes[0]).toMatchObject({
      id: created.id,
      workspace_id: "ws-1",
      title: "Zkušební",
      content: "<p>Věta</p>",
    });
    expect(latest.notes[0].persisted).toBe(true);
    expect(latest.notes[0].saveError).toBeNull();
    expect(loadNoteDraft("user-1", "ws-1", created.id)).toBeNull();
  });

  it("neúspěšný insert nebo 0 řádků neoznámí úspěch, zachová obsah a retry použije upsert bez duplicity", async () => {
    mockDbOps.insert.mockResolvedValueOnce({ data: [], error: null });

    await act(async () => {
      root.render(<Harness />);
    });

    let created;
    let insertResult;
    await act(async () => {
      created = latest.addNote({ title: "Důležitá", content: "<p>Obsah nesmí zmizet</p>" });
      insertResult = await created.persistPromise;
    });

    expect(insertResult.ok).toBe(false);
    expect(reportErrorSpy).toHaveBeenCalledTimes(1);
    expect(latest.notes).toHaveLength(1);
    expect(latest.notes[0].persisted).toBe(false);
    expect(latest.notes[0].saveError).toBeTruthy();
    expect(loadNoteDraft("user-1", "ws-1", created.id)).toMatchObject({
      title: "Důležitá",
      content: "<p>Obsah nesmí zmizet</p>",
    });

    // Opakování uložení po úpravě obsahu jde přes upsert se stejným ID (bez duplicity)
    const upsertedRows = [];
    mockDbOps.upsert.mockImplementationOnce(async (row) => {
      upsertedRows.push(row);
      return { data: [{ id: row.id }], error: null };
    });

    let retryRes;
    await act(async () => {
      retryRes = await latest.updateNote(created.id, { content: "<p>Doplněný text</p>" });
    });

    expect(retryRes.ok).toBe(true);
    expect(mockDbOps.insert).toHaveBeenCalledTimes(1);
    expect(upsertedRows).toHaveLength(1);
    expect(upsertedRows[0].id).toBe(created.id);
    expect(upsertedRows[0].title).toBe("Důležitá");
    expect(upsertedRows[0].content).toBe("<p>Doplněný text</p>");
    expect(latest.notes).toHaveLength(1);
    expect(latest.notes[0].persisted).toBe(true);
    expect(loadNoteDraft("user-1", "ws-1", created.id)).toBeNull();
  });

  it("souběžné změny názvu a obsahu jedné poznámky běží sériově a navzájem se nepřepíší", async () => {
    const dbRow = { id: "note-1", title: "Původní", content: "<p>Start</p>" };
    mockDbOps.update.mockImplementation(async (id, payload) => {
      await new Promise((r) => setTimeout(r, 15));
      Object.assign(dbRow, payload);
      return { data: [{ id }], error: null };
    });

    await act(async () => {
      root.render(<Harness initialNotes={[{ id: "note-1", title: "Původní", content: "<p>Start</p>", persisted: true }]} />);
    });

    let pTitle;
    let pContent;
    await act(async () => {
      pTitle = latest.updateNote("note-1", { title: "Nový název" });
      pContent = latest.updateNote("note-1", { content: "<p>Nový obsah</p>" });
      await Promise.all([pTitle, pContent]);
    });

    expect(dbRow.title).toBe("Nový název");
    expect(dbRow.content).toBe("<p>Nový obsah</p>");
    expect(latest.notes[0].title).toBe("Nový název");
    expect(latest.notes[0].content).toBe("<p>Nový obsah</p>");
  });

  it("respektuje oprávnění viewer a izoluje koncepty podle uživatele a workspace", async () => {
    guardSpy = vi.fn(() => false);
    await act(async () => {
      root.render(<Harness />);
    });

    expect(latest.addNote({ title: "Viewer" })).toBeNull();
    await expect(latest.updateNote("n1", { title: "X" })).resolves.toEqual({ ok: false, reason: "forbidden" });
    expect(mockDbOps.insert).not.toHaveBeenCalled();

    // Uživatel/workspace A má koncept; workspace B jej nesmí vidět
    guardSpy = vi.fn(() => true);
    mockDbOps.insert.mockResolvedValueOnce({ data: null, error: { message: "Offline" } });
    await act(async () => {
      root.render(<Harness userId="user-1" workspaceId="ws-a" />);
    });
    let created;
    await act(async () => {
      created = latest.addNote({ title: "Tajná A", content: "<p>Obsah A</p>" });
      await created.persistPromise;
    });

    expect(loadNoteDraft("user-1", "ws-a", created.id)?.title).toBe("Tajná A");
    expect(loadNoteDraft("user-1", "ws-b", created.id)).toBeNull();
    expect(loadNoteDraft("user-2", "ws-a", created.id)).toBeNull();
  });

  it("N02: dílčí mutace (pinned/icon) po selhání uložení obsahu neodstraní neuložený koncept ani nezakryje neuložený stav", async () => {
    mockDbOps.update
      .mockResolvedValueOnce({ data: null, error: { message: "Timeout obsahu" } })
      .mockResolvedValueOnce({ data: [{ id: "note-1" }], error: null });

    await act(async () => {
      root.render(
        <Harness
          initialNotes={[
            { id: "note-1", title: "Start", content: "<p>Init</p>", pinned: false, icon: "📝", persisted: true },
          ]}
        />,
      );
    });

    let contentRes;
    let pinRes;
    await act(async () => {
      contentRes = await latest.updateNote("note-1", { content: "<p>Důležitý neuložený text</p>" });
      pinRes = await latest.updateNote("note-1", { pinned: true });
    });

    expect(contentRes.ok).toBe(false);
    expect(pinRes.ok).toBe(true);
    expect(loadNoteDraft("user-1", "ws-1", "note-1")).toMatchObject({
      content: "<p>Důležitý neuložený text</p>",
    });
    expect(latest.notes[0].hasUnsavedContent).toBe(true);
    expect(latest.notes[0].saveError).toBeTruthy();
  });

  it("N02: starší dokončený zápis neodstraní novější koncept a smazání během probíhajícího insertu poznámku neobnoví", async () => {
    let resolveSlowSave;
    mockDbOps.update.mockImplementationOnce(
      () => new Promise((resolve) => {
        resolveSlowSave = () => resolve({ data: [{ id: "note-1" }], error: null });
      }),
    );

    await act(async () => {
      root.render(
        <Harness
          initialNotes={[
            { id: "note-1", title: "Poznámka", content: "<p>Původní</p>", persisted: true },
          ]}
        />,
      );
    });

    let slowPromise;
    let failedSecondPromise;
    await act(async () => {
      slowPromise = latest.updateNote("note-1", { content: "<p>Verze 1</p>" });
      await Promise.resolve();
      mockDbOps.update.mockResolvedValueOnce({ data: null, error: { message: "Výpadek pro V2" } });
      failedSecondPromise = latest.updateNote("note-1", { content: "<p>Verze 2 novější</p>" });
      resolveSlowSave();
      await Promise.all([slowPromise, failedSecondPromise]);
    });

    expect(loadNoteDraft("user-1", "ws-1", "note-1")?.content).toBe("<p>Verze 2 novější</p>");

    // Smazání poznámky během probíhajícího prvotního insertu
    let resolveDelayedInsert;
    mockDbOps.insert.mockImplementationOnce(
      (row) => new Promise((resolve) => {
        resolveDelayedInsert = () => resolve({ data: [{ id: row.id }], error: null });
      }),
    );
    mockDbOps.update.mockResolvedValueOnce({ data: [{ id: "deleted" }], error: null });

    let created;
    let deleteRes;
    await act(async () => {
      created = latest.addNote({ title: "Krátká", content: "<p>Smazat hned</p>" });
      await Promise.resolve();
      deleteRes = latest.deleteNote(created.id);
      resolveDelayedInsert();
      await Promise.all([created.persistPromise, deleteRes]);
    });

    expect(mockDbOps.update).toHaveBeenCalledWith(
      created.id,
      expect.objectContaining({ status: "deleted" }),
    );
    expect(latest.notes.some((n) => n.id === created.id)).toBe(false);
    expect(latest.deletedNotes.some((n) => n.id === created.id)).toBe(true);
    expect(loadNoteDraft("user-1", "ws-1", created.id)).toBeNull();
  });

  it("N01: osiřelý koncept po selhaném insertu zůstane po reloadu nalezitelný pro obnovení bez duplicity a hlásí chybu localStorage", async () => {
    saveNoteDraft("user-1", "ws-1", "orphan-note-1", {
      title: "Ztracená poznámka",
      content: "<p>Zachráněný obsah</p>",
      status: "draft",
      icon: "📌",
      updatedAt: 9000,
    });

    const drafts = listNoteDrafts("user-1", "ws-1");
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      id: "orphan-note-1",
      title: "Ztracená poznámka",
      content: "<p>Zachráněný obsah</p>",
      icon: "📌",
    });

    await act(async () => {
      root.render(<Harness initialNotes={[]} userId="user-1" workspaceId="ws-1" />);
    });

    // Obnovení nesmí hned tiše zapisovat do DB (čeká na explicitní uložení uživatelem nebo retry)
    let restored;
    await act(async () => {
      restored = latest.restoreOrphanNoteDraft(drafts[0]);
    });

    expect(restored?.id).toBe("orphan-note-1");
    expect(mockDbOps.insert).not.toHaveBeenCalled();
    expect(latest.notes).toHaveLength(1);
    expect(latest.notes[0]).toMatchObject({
      id: "orphan-note-1",
      title: "Ztracená poznámka",
      content: "<p>Zachráněný obsah</p>",
      persisted: false,
    });

    // Opětovné kliknutí nezaloží duplicitu
    await act(async () => {
      latest.restoreOrphanNoteDraft(drafts[0]);
    });
    expect(latest.notes).toHaveLength(1);

    // Při selhání localStorage nesmí tvrdit, že lokální záloha byla uložena
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    let updateRes;
    mockDbOps.update.mockResolvedValueOnce({ data: null, error: { message: "Offline" } });
    await act(async () => {
      updateRes = await latest.updateNote("orphan-note-1", { content: "<p>Změna bez LS</p>" });
    });
    setItemSpy.mockRestore();

    expect(updateRes.ok).toBe(false);
    expect(latest.notes[0].localDraftSaved).toBe(false);
  });

  it("A1: selhání obsahu a následné uložení samotného názvu nesmaže recovery koncept ani neoznačí obsah za uložený", async () => {
    mockDbOps.update
      .mockResolvedValueOnce({ data: null, error: { message: "Chyba zápisu obsahu" } })
      .mockResolvedValueOnce({ data: [{ id: "note-1" }], error: null });

    await act(async () => {
      root.render(
        <Harness
          initialNotes={[
            { id: "note-1", title: "Původní název", content: "<p>Init</p>", persisted: true },
          ]}
        />,
      );
    });

    let bodyFail;
    let titleOk;
    await act(async () => {
      bodyFail = await latest.updateNote("note-1", { content: "<p>Neuložený obsah</p>" });
      titleOk = await latest.updateNote("note-1", { title: "Nový název" });
    });

    expect(bodyFail.ok).toBe(false);
    expect(titleOk).toMatchObject({ ok: true, contentDirty: true });
    expect(loadNoteDraft("user-1", "ws-1", "note-1")).toMatchObject({
      title: "Nový název",
      content: "<p>Neuložený obsah</p>",
    });
    expect(latest.notes[0].hasUnsavedContent).toBe(true);
    expect(latest.notes[0].saveError).toBeTruthy();
    expect(latest.notes[0].lastSavedAt).toBeFalsy();
  });
});
