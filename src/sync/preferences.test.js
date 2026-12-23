import { beforeEach, describe, expect, it, vi } from "vitest";
import { entriesFor, syncPreferences } from "./preferences.js";

const U = "u1", W = "w1";
let store, server;
const storage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
};
// Náhrada databáze: zápis projde jen se správnou revizí.
const api = {
  fetchAll: vi.fn(async () => [...server].map(([key, row]) => ({ key, ...structuredClone(row) }))),
  save: vi.fn(async (_u, row, previous) => {
    if ((server.get(row.key)?.revision ?? null) !== previous) return null;
    const revision = "r" + Math.random();
    server.set(row.key, { value: structuredClone(row.value), revision });
    return revision;
  }),
};
const entry = (name) => entriesFor(U, W).find((e) => e.key.startsWith(name));
const put = (name, value) => store.set(entry(name).storageKey, JSON.stringify(value));
const read = (name) => JSON.parse(store.get(entry(name).storageKey));
const run = () => syncPreferences({ userId: U, workspaceId: W, api, storage });

beforeEach(() => { store = new Map(); server = new Map(); vi.clearAllMocks(); });

describe("syncPreferences", () => {
  it("první zařízení nastavení odešle, druhé ho dostane", async () => {
    put("quick", { favorites: [{ text: "Mléko" }], rightSwipe: "menu" });
    await run();
    const phone = store; store = new Map();
    const { applied } = await run();
    expect(read("quick").rightSwipe).toBe("menu");
    expect(applied).toEqual([entry("quick").storageKey]);
    store = phone;
    expect((await run()).applied).toEqual([]);
  });
  it("upozornění vyřízené na telefonu zmizí i na počítači, i když ho počítač mezitím přečetl", async () => {
    const t = Date.now();
    put("notifications", { a: { read: true, t: t - 9000 } });
    await run();
    const mac = store; store = new Map(mac);
    put("notifications", { a: { read: true, resolved: true, t } });
    await run();
    store = mac;
    put("notifications", { a: { read: false, t: t - 5000 }, b: { read: true, t } });
    const { applied } = await run();
    expect(read("notifications")).toEqual({ a: { read: true, resolved: true, t }, b: { read: true, t } });
    expect(server.get(entry("notifications").key).value).toEqual(read("notifications"));
    expect(applied).toEqual([entry("notifications").storageKey]);
  });
  it("beze změny nic nezapisuje", async () => {
    put("tasks", { order: ["name"] });
    await run(); api.save.mockClear();
    await run();
    expect(api.save).not.toHaveBeenCalled();
  });
  it("souběžné změny různých položek na dvou zařízeních přežijí", async () => {
    put("quick", { favorites: [], packs: [], rightSwipe: "off" });
    await run();
    const phone = store; store = new Map(phone);
    put("quick", { favorites: [], packs: [], rightSwipe: "menu" });
    await run();
    store = phone;
    put("quick", { favorites: [{ text: "Chleba" }], packs: [], rightSwipe: "off" });
    await run();
    expect(read("quick")).toEqual({ favorites: [{ text: "Chleba" }], packs: [], rightSwipe: "menu" });
    expect(server.get(entry("quick").key).value).toEqual(read("quick"));
  });
  it("historie verzí poznámek a naposledy otevřené zařízení neopustí a nepřepíšou se", async () => {
    put("notes", { layout: "grid", versions: { n1: ["tajné"] }, recent: ["n1"] });
    await run();
    expect(JSON.stringify([...server])).not.toContain("tajné");
    server.set(entry("notes").key, { value: { titlePosition: "below" }, revision: "jiná" });
    await run();
    expect(read("notes")).toEqual({ titlePosition: "below", layout: "grid", versions: { n1: ["tajné"] }, recent: ["n1"] });
  });
  it("rozvržení Úkolů zůstane na každém zařízení, uložené pohledy se přenesou", async () => {
    put("tasks", { view: "table", mobile: "cards", saved: [{ id: "v1", title: "Práce" }] });
    await run();
    expect(server.get(entry("tasks").key).value).toEqual({ saved: [{ id: "v1", title: "Práce" }] });
    store = new Map([[entry("tasks").storageKey, JSON.stringify({ view: "cards" })]]);
    await run();
    expect(read("tasks")).toEqual({ view: "cards", saved: [{ id: "v1", title: "Práce" }] });
  });
  it("oblíbené projekty (prostý seznam) se sloučí po jednom", async () => {
    put("projects", ["p1", "p2"]);
    await run();
    const phone = store; store = new Map(phone);
    put("projects", ["p1"]);
    await run();
    store = phone;
    put("projects", ["p1", "p2", "p3"]);
    await run();
    expect(read("projects").sort()).toEqual(["p1", "p3"]);
  });
  it("vzhled: odešle jen vlastní účet a cizí v zařízení nechá", async () => {
    put("ui", { themeMode: "dark", "zentero.ui.v1": { u1: { font: "inter" }, cizi: { font: "space" } } });
    await run();
    expect(JSON.stringify([...server])).not.toContain("cizi");
    server.set("ui", { value: { themeMode: "light", own: { font: "space" } }, revision: "x" });
    await run();
    expect(read("ui")).toEqual({ themeMode: "light", "zentero.ui.v1": { u1: { font: "space" }, cizi: { font: "space" } } });
  });
  it("změna během stahování se neztratí", async () => {
    put("tasks", { density: "a", sort: "due" });
    await run();
    server.set(entry("tasks").key, { value: { density: "b", sort: "due" }, revision: "x" });
    api.fetchAll.mockImplementationOnce(async () => {
      put("tasks", { density: "a", sort: "name" });
      return [...server].map(([key, row]) => ({ key, ...row }));
    });
    await run();
    expect(read("tasks")).toEqual({ density: "b", sort: "name" });
  });
  it("odmítnutý zápis se zkusí příště a nic nepřepíše", async () => {
    put("tasks", { order: ["name"] });
    api.save.mockResolvedValueOnce(null);
    await run();
    expect(server.size).toBe(0);
    await run();
    expect(server.get(entry("tasks").key).value).toEqual({ order: ["name"] });
  });
  it("poškozené místní nastavení neodešle a cizí tvar z databáze nepřevezme", async () => {
    store.set(entry("quick").storageKey, "{rozbité");
    server.set(entry("tasks").key, { value: ["seznam"], revision: "x" });
    await run();
    expect(server.has(entry("quick").key)).toBe(false);
    expect(store.has(entry("tasks").storageKey)).toBe(false);
  });
  it("chybějící tabulka synchronizaci tiše vypne", async () => {
    api.fetchAll.mockRejectedValueOnce({ code: "PGRST205" });
    expect(await run()).toEqual({ applied: [], unavailable: true });
  });
});
