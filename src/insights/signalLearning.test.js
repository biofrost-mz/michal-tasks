import { it, expect } from "vitest";
import {
  receipt,
  unchanged,
  learnChoice,
  recentChoices,
  rankSignals,
  signalProfile,
} from "./signalLearning.js";
const today = "2026-12-30";
const rows = ["a", "b", "c", "d"].map((id) => ({
  id,
  key: "task/" + id,
  type: "task",
  updated: 123,
  title: "Tajné",
}));
const group = { tasks: rows.slice(0, 2), signals: [{ kind: "waiting" }] };
const decisions = rows
  .slice(0, 3)
  .map(({ id }, index) => ({
    kind: "waiting",
    ids: [id],
    accepted: true,
    day: index ? today : "2026-12-29",
  }));
it("skupina má jeden hlas bez názvů, nové rozhodnutí nahrazuje staré", () => {
  const choice = receipt(group);
  const yes = learnChoice([], choice, true, today);
  expect(yes).toEqual([
    { kind: "waiting", ids: ["a", "b"], accepted: true, day: today },
  ]);
  expect(learnChoice(yes, choice, false, today)).toEqual([
    { ...yes[0], accepted: false },
  ]);
  expect(unchanged(choice, rows)).toBe(true);
  expect(unchanged(choice, rows.slice(1))).toBe(false);
  expect(
    unchanged(
      choice,
      rows.map((r) => ({ ...r, updated: 124 })),
    ),
  ).toBe(false);
});
it("nezmění pořadí při malé historii, nejasné převaze nebo vyloučení podkladů", () => {
  for (const data of [
    decisions.slice(0, 2),
    decisions.map((x) => ({ ...x, day: today })),
    decisions.map((x, i) => ({ ...x, accepted: i !== 0 })),
  ]) {
    expect(signalProfile(data, rows, today)[0].score).toBe(0);
  }
  expect(signalProfile(decisions, rows.slice(1), today)[0].score).toBe(0);
});
it("přijetí posune typ výš a odmítnutí níže, ostatní položky zůstanou dostupné", () => {
  const other = { signals: [{ kind: "ready" }] };
  for (const accepted of [true, false]) {
    const stats = signalProfile(
      decisions.map((x) => ({ ...x, accepted })),
      rows,
      today,
    );
    const result = rankSignals(
      accepted ? [other, group] : [group, other],
      stats,
    );
    expect(result.map((g) => g.signals[0].kind)).toEqual(
      accepted ? ["waiting", "ready"] : ["ready", "waiting"],
    );
  }
});
it("omezuje historii na 60 dní a 100 záznamů", () => {
  const item = decisions[0];
  expect(
    recentChoices(
      [
        null,
        { ...item, day: "2026-10-31" },
        { ...item, day: "2027-01-01" },
        item,
      ],
      today,
    ),
  ).toEqual([item]);
  expect(recentChoices(Array(121).fill(item), today)).toHaveLength(100);
});
