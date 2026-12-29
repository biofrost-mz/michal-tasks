// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushOutbox, listOps, mergeOps, saveOrQueue, waitingOps, withPending } from "./outbox.js";

const scope = { userId: "u", workspaceId: "w" };
const net = () => Promise.reject(new TypeError("Failed to fetch"));
const quick = (type, id, payload, view = payload) => ({ table: "quick_todos", type, id, payload, view });
beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

describe("fronta změn v zařízení", () => {
  it("online změnu odešle a nic po ní nezůstane", async () => {
    expect(await saveOrQueue(scope, quick("update", "a", { done: true }), async () => "ok")).toBe("ok");
    expect(listOps(scope)).toEqual([]);
  });
  it("změna je v zařízení už během odesílání, ale nehlásí se jako čekající", async () => {
    let release;
    const run = saveOrQueue(scope, quick("update", "a", { done: true }), () => new Promise((r) => { release = r; }));
    expect(listOps(scope)).toHaveLength(1);
    expect(waitingOps(scope)).toHaveLength(0);
    release(); await run;
    expect(listOps(scope)).toHaveLength(0);
  });
  it("při výpadku sítě zůstane a další změna téže položky se jen připojí", async () => {
    expect(await saveOrQueue(scope, quick("update", "a", { done: true }), net)).toEqual({ queued: true });
    const run = vi.fn();
    await saveOrQueue(scope, quick("update", "a", { text: "B" }), run);
    expect(run).not.toHaveBeenCalled();
    expect(waitingOps(scope)).toMatchObject([{ type: "update", payload: { done: true, text: "B" } }]);
  });
  it("změna za právě odesílanou počká na výsledek a její odmítnutí se ohlásí", async () => {
    let release;
    const first = saveOrQueue(scope, quick("update", "a", { text: "1" }), () => new Promise((r) => { release = r; }));
    const run = vi.fn(() => Promise.reject({ code: "42501" }));
    const second = saveOrQueue(scope, quick("update", "a", { text: "2" }), run);
    await Promise.resolve();
    expect(run).not.toHaveBeenCalled();
    expect(listOps(scope)).toHaveLength(2);
    release("ok");
    expect(await first).toBe("ok");
    await expect(second).rejects.toEqual({ code: "42501" });
    expect(listOps(scope)).toEqual([]);
  });
  it("když předchozí změna kvůli výpadku zůstane, další se připojí za ni", async () => {
    let fail;
    const first = saveOrQueue(scope, quick("update", "a", { text: "1" }), () => new Promise((_, r) => { fail = r; }));
    const run = vi.fn();
    const second = saveOrQueue(scope, quick("update", "a", { text: "2" }), run);
    fail(new TypeError("Failed to fetch"));
    expect(await Promise.all([first, second])).toEqual([{ queued: true }, { queued: true }]);
    expect(run).not.toHaveBeenCalled();
    expect(waitingOps(scope)).toMatchObject([{ payload: { text: "2" } }]);
  });
  it("jinou chybu předá dál a změnu si nenechá", async () => {
    await expect(saveOrQueue(scope, quick("update", "a", {}), () => Promise.reject({ code: "42501" }))).rejects.toEqual({ code: "42501" });
    expect(listOps(scope)).toEqual([]);
  });
  it("slučuje změny: nová + úprava, nová + smazání, úprava + smazání", () => {
    const add = { key: "1", ...quick("insert", "a", { text: "A" }) };
    expect(mergeOps([add], { key: "2", ...quick("update", "a", { text: "B" }) })).toMatchObject([{ key: "1", type: "insert", payload: { text: "B" }, view: { text: "B" } }]);
    expect(mergeOps([add], { key: "2", ...quick("delete", "a", {}) })).toEqual([]);
    const upd = { key: "3", ...quick("update", "b", { text: "x" }) };
    expect(mergeOps([add, upd], { key: "4", ...quick("delete", "b", {}) })).toMatchObject([{ id: "a" }, { id: "b", type: "delete" }]);
  });
  it("rozpracované odesílání nesloučí, nová změna čeká za ním", () => {
    const upd = { key: "3", ...quick("update", "b", { text: "x" }) };
    expect(mergeOps([upd], { key: "4", ...quick("update", "b", { text: "y" }) }, new Set(["3"]))).toHaveLength(2);
  });
  it("štítky úkolu se nepletou s jeho ostatními poli", async () => {
    await saveOrQueue(scope, { table: "tasks", type: "update", id: "t", payload: { title: "N" }, view: { title: "N" } }, net);
    await saveOrQueue(scope, { table: "tasks", type: "tags", id: "t", payload: { prev: ["a"], next: ["b"] }, view: { tagIds: ["b"] } }, net);
    await saveOrQueue(scope, { table: "tasks", type: "tags", id: "t", payload: { prev: ["b"], next: ["c"] }, view: { tagIds: ["c"] } }, net);
    expect(waitingOps(scope).map((o) => [o.type, o.payload])).toEqual([["update", { title: "N" }], ["tags", { prev: ["a"], next: ["c"] }]]);
  });
});

describe("odeslání po připojení", () => {
  it("posílá popořadě, při výpadku skončí a zbytek nechá", async () => {
    await saveOrQueue(scope, quick("insert", "a", { text: "A" }), net);
    await saveOrQueue(scope, quick("update", "b", { done: true }), net);
    const sent = [];
    const send = async (op) => { if (op.id === "b") throw new TypeError("Load failed"); sent.push(op.id); };
    expect(await flushOutbox(scope, send)).toEqual({ saved: 1, dropped: [], left: 1 });
    expect(sent).toEqual(["a"]);
    expect(waitingOps(scope).map((o) => o.id)).toEqual(["b"]);
  });
  it("trvale odmítnutou změnu zahodí a ohlásí, dočasnou chybu serveru ne", async () => {
    await saveOrQueue(scope, quick("update", "a", { done: true }), net);
    await saveOrQueue(scope, quick("update", "b", { done: true }), net);
    const result = await flushOutbox(scope, async (op) => { throw op.id === "a" ? { code: "QUICK_TODO_NOT_UPDATED" } : { status: 503, message: "busy" }; });
    expect(result.dropped.map((d) => d.op.id)).toEqual(["a"]);
    expect(waitingOps(scope).map((o) => o.id)).toEqual(["b"]);
  });
  it("vložení, které server už má, je v pořádku", async () => {
    await saveOrQueue(scope, quick("insert", "a", { text: "A" }), net);
    expect(await flushOutbox(scope, async () => { throw { code: "23505" }; })).toEqual({ saved: 1, dropped: [], left: 0 });
  });
  it("změna přidaná během odesílání se neztratí", async () => {
    await saveOrQueue(scope, quick("update", "a", { text: "1" }), net);
    let later;
    await flushOutbox(scope, async (op) => { if (op.payload.text === "1") later = saveOrQueue(scope, quick("update", "a", { text: "2" }), net); });
    expect(await later).toEqual({ queued: true });
    expect(waitingOps(scope)).toMatchObject([{ payload: { text: "2" } }]);
  });
});

describe("čekající změny nad staženými daty", () => {
  it("doplní nové, upraví změněné a skryje smazané", async () => {
    await saveOrQueue(scope, quick("insert", "new", { text: "Nová" }, { id: "new", text: "Nová" }), net);
    await saveOrQueue(scope, quick("update", "a", { done: true }), net);
    await saveOrQueue(scope, quick("delete", "b", {}), net);
    await saveOrQueue(scope, { table: "tasks", type: "update", id: "t", payload: {}, view: { status: "deleted" } }, net);
    localStorage.setItem("zentero:unsaved-tasks:u:w", JSON.stringify([{ id: "x", title: "Z vlaku" }, { id: "t", title: "Už tam je" }]));
    const out = withPending(scope, { quickTodos: [{ id: "a", done: false }, { id: "b" }], tasks: [{ id: "t", status: "todo" }] });
    expect(out.quickTodos).toEqual([{ id: "new", text: "Nová" }, { id: "a", done: true }]);
    expect(out.tasks).toEqual([{ id: "t", status: "deleted" }, { id: "x", title: "Z vlaku" }]);
  });
  it("bez čekajících změn vrátí stejná data", () => {
    const data = { quickTodos: [], tasks: [] };
    expect(withPending(scope, data)).toBe(data);
  });
});

it("přehraje po 503 obě změny v pořadí a neukládá text do diagnostiky", async () => {
  const { readSyncLog } = await import("./syncLog.js");
  const change = (a,b) => ({ table: "tasks", type: "update", id: "t", before: { title: a }, payload: { title: b } });
  const fail = async () => { throw { status: 503, message: "Tajný název" }; };
  await saveOrQueue(scope, change("A","Tajný název"), fail);
  await saveOrQueue(scope, change("Tajný název","C"), fail);
  const seen = [];
  const result = await flushOutbox(scope, async op => { seen.push(op.before.title); });
  expect(seen).toEqual(["A","Tajný název"]);
  expect(result.saved).toBe(2);
  expect(readSyncLog(scope)[0].waiting).toBe(true);
  expect(JSON.stringify(readSyncLog(scope))).not.toContain("Tajný");
  expect(readSyncLog({ ...scope, workspaceId: "other" })).toEqual([]);
});

it("střet při přehrání neopakuje a pokračuje další položkou", async () => {
  await saveOrQueue(scope, quick("update","a",{}), net);
  await saveOrQueue(scope, quick("update","b",{}), net);
  const result = await flushOutbox(scope, async op => { if (op.id === "a") throw { code: "PT409" }; });
  expect(result).toMatchObject({ saved: 1, left: 0, dropped: [{ error: { code: "PT409" } }] });
});
