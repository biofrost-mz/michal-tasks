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

export function getNextRecurrenceDueDate(recurrence, dueDate, fallbackDate = new Date()) {
  if (!VALID_RECURRENCES.has(recurrence)) return null;

  let nextDate = getBaseDate(dueDate, fallbackDate);
  if (recurrence === "daily") {
    nextDate.setDate(nextDate.getDate() + 1);
  } else if (recurrence === "weekdays") {
    nextDate.setDate(nextDate.getDate() + 1);
    while (nextDate.getDay() === 0 || nextDate.getDay() === 6) {
      nextDate.setDate(nextDate.getDate() + 1);
    }
  } else if (recurrence === "weekly") {
    nextDate.setDate(nextDate.getDate() + 7);
  } else if (recurrence === "biweekly") {
    nextDate.setDate(nextDate.getDate() + 14);
  } else if (recurrence === "monthly") {
    nextDate = addMonthsClamped(nextDate, 1);
  }

  return formatLocalDateKey(nextDate);
}
