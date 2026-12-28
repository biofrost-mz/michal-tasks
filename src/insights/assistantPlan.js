import { normalize } from "../components/quickadd/suggestions.js";
import { getPragueDateKey } from "../services/taskStatsService.js";

export function planTargets(question, today = getPragueDateKey(Date.now())) {
  const q = normalize(question);
  if (!/\b(presun|naplanuj|zaplanuj|rozloz|rozdel|preplanuj|vrat)\b/.test(q))
    return null;
  const date = new Date(today + "T12:00Z");
  const plus = (n) => new Date(+date + n * 86400000).toISOString().slice(0, 10);
  const monday = 8 - (date.getUTCDay() || 7);
  const destinations = [];
  if (/zasobnik/.test(q)) destinations.push([null]);
  if (/\bdnes(ek)?\b/.test(q)) destinations.push([today]);
  if (/\bzitra|\bzitre(k|jsi)\b/.test(q)) destinations.push([plus(1)]);
  if (/pristi tyden/.test(q))
    destinations.push(Array.from({ length: 5 }, (_, i) => plus(monday + i)));
  [
    "pondeli",
    "utery",
    "stredu",
    "ctvrtek",
    "patek",
    "sobotu",
    "nedeli",
  ].forEach((day, i) => {
    if (q.split(" ").includes(day))
      destinations.push([
        plus(q.includes("pristi") ? monday + i : ((monday + i - 1) % 7) + 1),
      ]);
  });
  return destinations.length === 1 ? destinations[0] : [];
}

export function previewPlan(rows, plan, targets) {
  let index = 0;
  return rows
    .filter((r) => r.type === "task")
    .map((r) => {
      const before = plan.dates[r.id];
      const reason =
        r.status === "done"
          ? "Hotovo"
          : before?.locked
            ? "Uzamčeno"
            : r.blocked && targets[0] !== null
              ? "Blokováno"
              : "";
      const date = reason ? null : targets[index++ % targets.length];
      return { ...r, before, reason, date };
    });
}
