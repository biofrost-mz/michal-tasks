// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildSnapshot, isRetryableAuthError, settleSession, storedSession, usableSnapshot } from "./offlineStart.js";

const session = { access_token: "a", refresh_token: "r", user: { id: "u-1" } };
const auth = (over) => ({ storageKey: "sb-test-auth-token", getSession: async () => ({ data: { session }, error: null }), ...over });
beforeEach(() => localStorage.clear());

describe("uložené přihlášení", () => {
  it("přečte ho z úložiště Supabase, poškozené nebo chybějící ignoruje", () => {
    expect(storedSession(auth())).toBeNull();
    localStorage.setItem("sb-test-auth-token", "{");
    expect(storedSession(auth())).toBeNull();
    localStorage.setItem("sb-test-auth-token", JSON.stringify(session));
    expect(storedSession(auth()).user.id).toBe("u-1");
    expect(storedSession({})).toBeNull();
  });
  it("výpadek sítě při obnově klíče neznamená odhlášení", async () => {
    localStorage.setItem("sb-test-auth-token", JSON.stringify(session));
    const offline = auth({ getSession: async () => ({ data: { session: null }, error: { name: "AuthRetryableFetchError", message: "Failed to fetch" } }) });
    expect((await settleSession(offline)).session.user.id).toBe("u-1");
    const thrown = auth({ getSession: async () => { throw new TypeError("Load failed"); } });
    expect((await settleSession(thrown)).session.user.id).toBe("u-1");
  });
  it("neplatné přihlášení i odhlášený stav vrátí null", async () => {
    localStorage.setItem("sb-test-auth-token", JSON.stringify(session));
    const invalid = auth({ getSession: async () => ({ data: { session: null }, error: { name: "AuthApiError", status: 400, message: "Invalid Refresh Token" } }) });
    expect(await settleSession(invalid)).toMatchObject({ session: null, invalid: true });
    expect(await settleSession(auth({ getSession: async () => ({ data: { session: null }, error: null }) }))).toEqual({ session: null, invalid: false });
    expect(isRetryableAuthError({ status: 503, name: "AuthRetryableFetchError" })).toBe(true);
  });
});

describe("poslední stav v zařízení", () => {
  const state = {
    userId: "u-1", workspaceId: "ws-1", savedAt: 1000, onboardedAt: "2026-01-01", workspaces: [{ id: "ws-1" }], members: [{ userId: "u-1", role: "owner" }],
    projects: [{ id: "p" }], deletedProjects: [{ id: "pd" }], tasks: [{ id: "t" }], deletedTasks: [], tags: [], attachments: [], quickTodos: [],
    notes: [{ id: "n1", persisted: true, hasUnsavedContent: true, saveError: "x" }, { id: "n2", persisted: false }], deletedNotes: [],
  };
  it("spojí koš s ostatním a nové neuložené poznámky vynechá", () => {
    const snap = buildSnapshot(state);
    expect(snap.data.projects.map((p) => p.id)).toEqual(["p", "pd"]);
    expect(snap.data.notes).toEqual([{ id: "n1", persisted: true }]);
    expect(snap.members).toHaveLength(1);
  });
  it("použije ho jen pro stejný účet a naposledy otevřený prostor", () => {
    const snap = buildSnapshot(state);
    expect(usableSnapshot(snap, "u-1", null)).toBe(snap);
    expect(usableSnapshot(snap, "u-1", "ws-1")).toBe(snap);
    expect(usableSnapshot(snap, "u-1", "ws-2")).toBeNull();
    expect(usableSnapshot(snap, "u-2", null)).toBeNull();
    expect(usableSnapshot({ ...snap, version: 0 }, "u-1", null)).toBeNull();
    expect(usableSnapshot(undefined, "u-1", null)).toBeNull();
  });
  it("bez IndexedDB se nic nestane", async () => {
    vi.stubGlobal("indexedDB", undefined);
    const { clearSnapshots, readSnapshot, writeSnapshot } = await import("./offlineStart.js");
    expect(await readSnapshot("u-1")).toBeNull();
    await expect(writeSnapshot(buildSnapshot(state))).resolves.toBe(false);
    await expect(clearSnapshots()).resolves.toBe(false);
    vi.unstubAllGlobals();
  });
});
