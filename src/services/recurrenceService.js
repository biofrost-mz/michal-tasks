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

function addMonthsClamped(date, months, originalDay = date.getDate()) {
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

function step(recurrence, base, times, day) {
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
    nextDate = addMonthsClamped(nextDate, times, day);
  }
  return formatLocalDateKey(nextDate);
}

const lastDayOfMonth = (date) => new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();

/** Den, na který měsíční opakování míří. Zapamatovaný platí, jen dokud termín nikdo ručně neposunul. */
function monthlyDay(base, remembered) {
  const day = base.getDate();
  return remembered > day && day === lastDayOfMonth(base) ? remembered : day;
}

/**
 * Další výskyt opakovaného úkolu: termín a den, který si má pamatovat (jen když ho kratší měsíc zkrátil).
 * S `after` (RRRR-MM-DD) přeskočí termíny, které už minuly.
 */
export function nextOccurrence({ recurrence, dueDate, recurrenceDay = null }, after = null, fallbackDate = new Date()) {
  const next = getNextRecurrenceDueDate(recurrence, dueDate, fallbackDate, after, recurrenceDay);
  if (!next) return null;
  const day = recurrence === "monthly" ? monthlyDay(getBaseDate(dueDate, fallbackDate), recurrenceDay) : null;
  return { dueDate: next, recurrenceDay: day > Number(next.slice(8)) ? day : null };
}

/** Další termín. S `after` (RRRR-MM-DD) přeskočí termíny, které už minuly, a vrátí první po něm. */
export function getNextRecurrenceDueDate(recurrence, dueDate, fallbackDate = new Date(), after = null, remembered = null) {
  if (!VALID_RECURRENCES.has(recurrence)) return null;
  const base = getBaseDate(dueDate, fallbackDate);
  const day = monthlyDay(base, remembered);
  let next = step(recurrence, base, 1, day);
  for (let times = 2; after && next <= after && times < 5000; times += 1) next = step(recurrence, base, times, day);
  return next;
}

export const localToday = (now = new Date()) => formatLocalDateKey(now);
