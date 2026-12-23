import { parseYMD } from "../utils.js";

export const RECURRENCE_OPTIONS = ["daily", "weekdays", "weekly", "biweekly", "monthly"];
export const VALID_RECURRENCES = new Set(RECURRENCE_OPTIONS);

export const RECURRENCE_LABELS = {
  daily: "Každý den",
  weekdays: "Pracovní dny (Po–Pá)",
  weekly: "Každý týden",
  biweekly: "Každé 2 týdny",
  monthly: "Každý měsíc",
};

function formatLocalDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function getBaseDate(dueDate, fallbackDate) {
  if (dueDate) {
    const parsed = parseYMD(dueDate);
    if (parsed && !Number.isNaN(parsed.getTime())) return new Date(parsed);
  }
  return new Date(fallbackDate);
}

function addMonthsClamped(date, months) {
  const originalDay = date.getDate();
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const lastDayOfTargetMonth = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(originalDay, lastDayOfTargetMonth));
  return target;
}

export function shouldCreateRecurringTask(prevTask, nextTask, update) {
  return update?.status === "done"
    && prevTask?.status !== "done"
    && VALID_RECURRENCES.has(nextTask?.recurrence);
}

function step(recurrence, base, times) {
  let nextDate = new Date(base);
  if (recurrence === "daily") {
    nextDate.setDate(nextDate.getDate() + times);
  } else if (recurrence === "weekdays") {
    nextDate.setDate(nextDate.getDate() + times);
    while (nextDate.getDay() === 0 || nextDate.getDay() === 6) {
      nextDate.setDate(nextDate.getDate() + 1);
    }
  } else if (recurrence === "weekly") {
    nextDate.setDate(nextDate.getDate() + 7 * times);
  } else if (recurrence === "biweekly") {
    nextDate.setDate(nextDate.getDate() + 14 * times);
  } else if (recurrence === "monthly") {
    nextDate = addMonthsClamped(nextDate, times);
  }
  return formatLocalDateKey(nextDate);
}

/** Další termín. S `after` (RRRR-MM-DD) přeskočí termíny, které už minuly, a vrátí první po něm. */
export function getNextRecurrenceDueDate(recurrence, dueDate, fallbackDate = new Date(), after = null) {
  if (!VALID_RECURRENCES.has(recurrence)) return null;
  const base = getBaseDate(dueDate, fallbackDate);
  let next = step(recurrence, base, 1);
  for (let times = 2; after && next <= after && times < 5000; times += 1) next = step(recurrence, base, times);
  return next;
}

export const localToday = (now = new Date()) => formatLocalDateKey(now);
