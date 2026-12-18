import { test } from "vitest";
import assert from "node:assert/strict";
import {
  quietAt,
  sampleSchedule,
  nextDelivery,
  localDate,
} from "./deliveryPreview.js";
const defaults = { ...sampleSchedule, digest_hour: 8 };
const work = { ...defaults, days: [0, 1, 2, 3, 4], quiet: true };
const delivery = (prefs, now, ch = "push", type = "daily_digest") =>
  nextDelivery(prefs, ch, type, Date.parse(now));
test("Pátek po souhrnu přejde na pondělí v Praze", () => {
  assert.equal(
    delivery(work, "2026-12-18T07:01Z").at,
    Date.parse("2026-12-21T07:00Z"),
  );
  assert.equal(
    delivery(work, "2026-07-17T06:01Z").at,
    Date.parse("2026-07-20T06:00Z"),
  );
});
test("Klid přes půlnoc posune pouze push, včetně posledního večera", () => {
  const p = { ...work, digest_hour: 23 };
  const push = delivery(p, "2026-12-19T02:05Z");
  assert(push.deferred);
  assert.equal(push.at, Date.parse("2026-12-19T06:00Z"));
  assert.equal(
    delivery(p, "2026-12-18T12:00Z", "email").at,
    Date.parse("2026-12-18T22:00Z"),
  );
  assert(quietAt(p, 22) && quietAt(p, 6) && !quietAt(p, 7) && !quietAt(p, 12));
});
test("Klid během dne ovlivní příklad připomínky", () => {
  const p = { ...work, from: 13, to: 16 };
  assert.equal(
    localDate(delivery(p, "2026-12-16T12:00Z", "push", "task_reminders").at)
      .time,
    "16:00",
  );
  assert.equal(
    localDate(delivery(p, "2026-12-16T12:00Z", "email", "task_reminders").at)
      .time,
    "14:30",
  );
});
test("Jarní a podzimní přechod ve dvě ráno", () => {
  const p = { ...defaults, digest_hour: 2 };
  assert.equal(
    delivery(p, "2026-03-28T22:00Z").at,
    Date.parse("2026-03-29T01:00Z"),
  );
  assert.equal(
    delivery(p, "2026-10-24T22:00Z").at,
    Date.parse("2026-10-25T00:00Z"),
  );
  assert.equal(
    delivery(p, "2026-10-25T00:10Z").at,
    Date.parse("2026-10-26T01:00Z"),
  );
});
