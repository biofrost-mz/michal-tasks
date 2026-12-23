import { describe, expect, it } from "vitest";
import {
  applyNotificationState, dateKey, deriveNotifications, filterNotifications, notifKey,
  mergeNotifState, readMuteUntil, readNotifState, restoreNotifState, snoozeUntil, writeMuteUntil, writeNotifState,
} from "./notifications.js";

const now = new Date(2026, 11, 18, 10, 0).getTime();
const me = "u1";
const tasks = [
  { id: "late", title: "Po termínu", status: "todo", dueDate: "2026-12-16", projectId: "p1" },
  { id: "today", title: "Dnes", status: "doing", dueDate: "2026-12-18" },
  { id: "tom", title: "Zítra", status: "todo", dueDate: "2026-12-19" },
  { id: "later", title: "Později", status: "todo", dueDate: "2026-12-30" },
  { id: "done", title: "Hotovo", status: "done", dueDate: "2026-12-10" },
  { id: "gone", title: "Koš", status: "deleted", dueDate: "2026-12-10" },
  { id: "rem", title: "Připomeň", status: "todo", remindAt: "2026-12-18T08:00:00Z" },
  { id: "remLater", title: "Připomeň později", status: "todo", remindAt: "2026-12-19T08:00:00Z" },
  { id: "asg", title: "Od Petry", status: "todo", assigneeUserId: me, createdBy: "u2" },
  { id: "self", title: "Sám sobě", status: "todo", assigneeUserId: me, createdBy: me },
];
const quickTodos = [
  { id: "q1", text: "A", done: false, createdAt: now - 2 * 86400000 },
  { id: "q2", text: "B", done: false, createdAt: now - 3600000 },
  { id: "q3", text: "C", done: true, createdAt: now },
];
const projects = [{ id: "p1", name: "Web" }];
const list = deriveNotifications({ tasks, quickTodos, projects, userId: me, now });
const ids = list.map((n) => n.id);

describe("deriveNotifications", () => {
  it("vytvoří termíny, připomínky, přiřazení a Rychlý seznam", () => {
    expect(ids).toEqual(expect.arrayContaining([
      "due:late:2026-12-16", "due:today:2026-12-18", "due:tom:2026-12-19",
      "remind:rem:2026-12-18T08:00:00+00:00", "assigned:asg:u1", "quick:2026-12-18",
    ]));
  });

  it("vynechá hotové, smazané, vzdálené termíny, budoucí připomínky a přiřazení sobě", () => {
    for (const bad of ["later", "done", "gone", "remLater", "self"]) expect(ids.join(" ")).not.toContain(`:${bad}:`);
  });

  it("řadí podle závažnosti a popisuje projekt i Rychlý seznam", () => {
    expect(list[0].severity).toBe("high");
    expect(list.find((n) => n.id.startsWith("due:late")).meta).toBe("Web");
    const q = list.find((n) => n.kind === "quick");
    expect(q.title).toBe("2 položky k roztřídění");
    expect(q.meta).toBe("1 čeká déle než den");
  });

  it("bez účtu nevznikne přiřazení", () => {
    expect(deriveNotifications({ tasks, now }).some((n) => n.kind === "assigned")).toBe(false);
  });
});

describe("stav upozornění", () => {
  const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

  it("přečtení, odložení a vyřízení", () => {
    const s = store();
    const a = list[0].id;
    const b = list[1].id;
    const c = list[2].id;
    writeNotifState(me, "ws", [a], { read: true }, { storage: s, now });
    writeNotifState(me, "ws", [b], { snoozedUntil: snoozeUntil("3h", now), read: false }, { storage: s, now });
    writeNotifState(me, "ws", [c], { resolved: true }, { storage: s, now });
    const st = readNotifState(me, "ws", s);
    const r = applyNotificationState(list, st, now);
    expect(r.visible.find((n) => n.id === a).read).toBe(true);
    expect(r.visible.some((n) => n.id === b)).toBe(false);
    expect(r.visible.some((n) => n.id === c)).toBe(false);
    expect(r.unread).toBe(list.length - 3);
    const later = applyNotificationState(list, st, now + 4 * 3600000);
    expect(later.visible.find((n) => n.id === b).read).toBe(false);
  });

  it("stav nepatří jinému prostoru ani účtu a staré záznamy mizí", () => {
    const s = store();
    writeNotifState(me, "ws-a", ["x"], { read: true }, { storage: s, now });
    expect(readNotifState(me, "ws-b", s)).toEqual({});
    expect(readNotifState("u2", "ws-a", s)).toEqual({});
    expect(notifKey(null, "ws")).toBeNull();
    const next = writeNotifState(me, "ws-a", ["y"], { read: true }, { storage: s, now: now + 31 * 86400000 });
    expect(Object.keys(next)).toEqual(["y"]);
  });

  it("na dvou zařízeních platí u každého upozornění poslední akce", () => {
    const phone = { a: { resolved: true, read: true, t: now }, b: { read: true, t: now - 5000 } };
    const mac = { a: { read: true, t: now - 5000 }, b: { read: false, t: now }, c: { read: true, t: now }, old: { read: true, t: now - 31 * 86400000 } };
    const both = { a: phone.a, b: mac.b, c: mac.c };
    expect(mergeNotifState(phone, mac, now)).toEqual(both);
    expect(mergeNotifState(mac, phone, now)).toEqual(both);
    expect(mergeNotifState({ a: null, b: "x" }, { a: mac.a }, now)).toEqual({ a: mac.a });
  });

  it("vrácení obnoví původní stav a je novější než akce", () => {
    const s = store();
    writeNotifState(me, "ws", ["a"], { read: true }, { storage: s, now });
    const before = readNotifState(me, "ws", s);
    writeNotifState(me, "ws", ["a", "b"], { resolved: true, read: true }, { storage: s, now: now + 10 });
    restoreNotifState(me, "ws", ["a", "b"], before, { storage: s, now: now + 20 });
    const st = readNotifState(me, "ws", s);
    expect(st.a).toEqual({ read: true, resolved: false, snoozedUntil: 0, t: now + 20 });
    expect(st.b).toEqual({ read: false, resolved: false, snoozedUntil: 0, t: now + 20 });
  });

  it("ztlumení je součást společného stavu a převezme i dřívější záznam", () => {
    const s = { ...store(), removeItem: () => {} };
    s.setItem("zentero-notifications-v1:mute:u1:ws", String(now + 5));
    expect(readMuteUntil("u1", "ws", s)).toBe(now + 5);
    writeMuteUntil("u1", "ws", now + 9, s);
    expect(readMuteUntil("u1", "ws", s)).toBe(now + 9);
    writeMuteUntil("u1", "ws", 0, s);
    expect(readMuteUntil("u1", "ws", s)).toBe(0);
  });

  it("připomínka má stejné id v zápisu z aplikace i z databáze", () => {
    const id = (remindAt) => deriveNotifications({ tasks: [{ id: "t", title: "x", status: "todo", remindAt }], now: Date.parse("2026-12-24T00:00:00Z") })[0].id;
    expect(id("2026-12-23T08:00:00.000Z")).toBe(id("2026-12-23T08:00:00+00:00"));
    expect(id("2026-12-23T08:00:00+00:00")).toBe("remind:t:2026-12-23T08:00:00+00:00");
  });

  it("filtry a pomocné funkce", () => {
    const r = applyNotificationState(list, {}, now).visible;
    expect(filterNotifications(r, "quick")).toHaveLength(1);
    expect(filterNotifications(r, "assigned").map((n) => n.taskId)).toEqual(["asg"]);
    expect(filterNotifications(r, "unread")).toHaveLength(r.length);
    expect(dateKey(now)).toBe("2026-12-18");
    expect(new Date(snoozeUntil("tomorrow", now)).getHours()).toBe(8);
  });
});
