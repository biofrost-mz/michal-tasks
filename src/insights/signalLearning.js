import {
  getPragueDateKey,
  shiftDateKey,
} from "../services/taskStatsService.js";

export const signalNames = {
  waiting: "Čekání na odpověď",
  ready: "Odblokované úkoly",
  next: "Další krok projektu",
};

// A group is a single decision. Do not retain prompts, titles or contact details.
export function receipt(group) {
  return {
    kind: group.signals[0].kind,
    ids: group.tasks.map((t) => t.id).sort(),
    versions: group.tasks.map((t) => t.updated),
    keys: group.tasks.map((t) => t.key),
  };
}

export function unchanged(choice, chosen) {
  return (
    !!choice &&
    choice.keys.every((key, i) =>
      chosen.some((r) => r.key === key && r.updated === choice.versions[i]),
    )
  );
}

export function recentChoices(raw, today = getPragueDateKey(Date.now())) {
  const from = shiftDateKey(today, -59);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (c) =>
        c &&
        Object.hasOwn(signalNames, c.kind) &&
        typeof c.accepted === "boolean" &&
        /^\d{4}-\d{2}-\d{2}$/.test(c.day) &&
        c.day >= from &&
        c.day <= today &&
        Array.isArray(c.ids) &&
        c.ids.length >= 1 &&
        c.ids.length <= 3 &&
        c.ids.every((id) => typeof id === "string"),
    )
    .slice(0, 100);
}

export function learnChoice(
  raw,
  choice,
  accepted,
  today = getPragueDateKey(Date.now()),
) {
  const { kind, ids } = choice;
  const others = recentChoices(raw, today).filter(
    (c) => c.kind !== kind || !c.ids.some((id) => ids.includes(id)),
  );
  return [{ kind, ids, accepted, day: today }, ...others].slice(0, 100);
}

export function signalProfile(raw, rows, today = getPragueDateKey(Date.now())) {
  const visible = new Set(
    rows.filter((r) => r.type === "task").map((r) => r.id),
  );
  const choices = recentChoices(raw, today).filter((c) =>
    c.ids.every((id) => visible.has(id)),
  );
  return Object.entries(signalNames).map(([kind, label]) => {
    const samples = choices.filter((c) => c.kind === kind);
    const yes = samples.filter((c) => c.accepted).length;
    const no = samples.length - yes;
    const enough =
      samples.length >= 3 && new Set(samples.map((c) => c.day)).size >= 2;
    const score =
      enough && Math.abs(yes - no) >= 2 ? (yes - no) / (samples.length + 4) : 0;
    return { kind, label, yes, no, score };
  });
}

export function rankSignals(groups, profile) {
  const scores = new Map(profile.map((p) => [p.kind, p.score]));
  return groups
    .map((g) => ({ ...g, score: scores.get(g.signals[0].kind) || 0 }))
    .sort((a, b) => b.score - a.score);
}
