// Sdílené výpočty statistik dokončení úkolů v zóně Europe/Prague.
//
// Datový význam dokončení:
// - Všechny metriky dokončení vycházejí z `completedAt` (okamžik dokončení úkolu).
// - Pouze pro historické úkoly se `status === "done"`, které ještě nemají `completedAt`,
//   používáme transparentní fallback na `updatedAt`.
// - Smazané (`status === "deleted"`) ani znovuotevřené úkoly (`status !== "done"`)
//   se do statistik dokončení nikdy nepočítají.

export const PRAGUE_TIME_ZONE = "Europe/Prague";

const pragueDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: PRAGUE_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function toEpochMs(value) {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.getTime();
  if (typeof value === "string" && value.trim()) {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return null;
}

/**
 * Převede timestamp / Date / ISO řetězec na kalendářní den `"YYYY-MM-DD"` v `Europe/Prague`.
 */
export function getPragueDateKey(value) {
  const ms = toEpochMs(value);
  if (ms === null) return null;
  return pragueDateFormatter.format(new Date(ms));
}

/**
 * Posune kalendářní klíč `"YYYY-MM-DD"` o `deltaDays` dní pomocí čisté UTC kalendářní aritmetiky
 * (odolné vůči 23h a 25h přechodům letního/zimního času).
 */
export function shiftDateKey(dateKey, deltaDays) {
  if (!dateKey || typeof dateKey !== "string") return null;
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays, 12, 0, 0));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function dateKeyToStableDate(dateKey) {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
}

function getMondayIndexFromKey(dateKey) {
  const dt = dateKeyToStableDate(dateKey);
  return (dt.getUTCDay() + 6) % 7; // 0 = pondělí ... 6 = neděle
}

/**
 * Vrátí autoritativní timestamp dokončení úkolu (`completedAt`), případně fallback
 * na `updatedAt` pro historické úkoly bez `completedAt`. Pro nehotové úkoly vrací `null`.
 */
export function getTaskCompletionTimestamp(task) {
  if (!task || task.status !== "done") return null;
  const completedMs = toEpochMs(task.completedAt);
  if (completedMs !== null) return completedMs;
  return toEpochMs(task.updatedAt);
}

/**
 * Spočítá konzistentní statistiky dokončení a přidání úkolů pro Dashboard:
 * - `doneTodayCount`: dnešní dokončení (kalendářní den v `Europe/Prague`)
 * - `doneLast7Days`: posledních 7 kalendářních dnů včetně dneška (`Europe/Prague`)
 * - `doneWeekAvg`: průměr předchozích čtyř 7denních oken (`Europe/Prague`)
 * - `addedTodayCount`: dnes založené aktivní/hotové úkoly (`Europe/Prague`)
 * - `streak`: `{ current, best, weeks }` pro 12 Po–Ne týdnů (`Europe/Prague`)
 */
export function computeCompletionStats(tasks = [], now = Date.now()) {
  const safeTasks = Array.isArray(tasks) ? tasks : [];
  const todayKey = getPragueDateKey(now) || getPragueDateKey(Date.now());
  const last7StartKey = shiftDateKey(todayKey, -6);

  const dayMap = new Map();
  const prevWindowCounts = [0, 0, 0, 0];
  const prevWindows = [1, 2, 3, 4].map((w) => ({
    start: shiftDateKey(todayKey, -w * 7 - 6),
    end: shiftDateKey(todayKey, -w * 7),
  }));

  let doneTodayCount = 0;
  let doneLast7Days = 0;
  let addedTodayCount = 0;

  for (const task of safeTasks) {
    if (!task || task.status === "deleted") continue;

    const createdKey = getPragueDateKey(task.createdAt);
    if (createdKey === todayKey) {
      addedTodayCount += 1;
    }

    const doneMs = getTaskCompletionTimestamp(task);
    if (doneMs === null) continue;

    const doneKey = getPragueDateKey(doneMs);
    if (!doneKey) continue;

    dayMap.set(doneKey, (dayMap.get(doneKey) || 0) + 1);

    if (doneKey === todayKey) {
      doneTodayCount += 1;
    }
    if (doneKey >= last7StartKey && doneKey <= todayKey) {
      doneLast7Days += 1;
    }

    for (let i = 0; i < prevWindows.length; i += 1) {
      const win = prevWindows[i];
      if (doneKey >= win.start && doneKey <= win.end) {
        prevWindowCounts[i] += 1;
      }
    }
  }

  const doneWeekAvg = prevWindowCounts.reduce((a, b) => a + b, 0) / prevWindowCounts.length;

  let current = 0;
  for (let i = 0; i < 365; i += 1) {
    const k = shiftDateKey(todayKey, -i);
    if ((dayMap.get(k) || 0) > 0) current += 1;
    else break;
  }

  let best = 0;
  let run = 0;
  const sortedKeys = [...dayMap.keys()].filter((k) => k <= todayKey).sort();
  if (sortedKeys.length > 0) {
    let cursor = sortedKeys[0];
    while (cursor && cursor <= todayKey) {
      if ((dayMap.get(cursor) || 0) > 0) {
        run += 1;
        if (run > best) best = run;
      } else {
        run = 0;
      }
      cursor = shiftDateKey(cursor, 1);
    }
  }

  const weeks = [];
  const currentMondayKey = shiftDateKey(todayKey, -getMondayIndexFromKey(todayKey));
  for (let w = 11; w >= 0; w -= 1) {
    const week = [];
    for (let d = 0; d < 7; d += 1) {
      const cellKey = shiftDateKey(currentMondayKey, -w * 7 + d);
      const count = dayMap.get(cellKey) || 0;
      const level = count >= 4 ? 4 : count >= 3 ? 3 : count >= 2 ? 2 : count >= 1 ? 1 : 0;
      week.push({
        level,
        date: dateKeyToStableDate(cellKey),
        dateKey: cellKey,
        count,
      });
    }
    weeks.push(week);
  }

  return {
    todayKey,
    doneTodayCount,
    doneLast7Days,
    doneWeekAvg,
    addedTodayCount,
    streak: {
      current,
      best: Math.max(best, current),
      weeks,
    },
  };
}
