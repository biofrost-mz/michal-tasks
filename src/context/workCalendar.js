export const week = ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"];
export const zones = {
  "Europe/Prague": "Praha",
  "Europe/Bratislava": "Bratislava",
  "Europe/London": "Londýn",
  "America/New_York": "New York",
  "Asia/Tokyo": "Tokio",
  UTC: "UTC",
};
export const reminders = {
  "": "Bez připomínky",
  30: "30 minut předem",
  60: "1 hodinu předem",
  120: "2 hodiny předem",
  1440: "1 den předem",
};
const minutes = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(-2));
export const capacityLimit = (c) =>
  Math.max(0, Math.floor((minutes(c.end) - minutes(c.start)) / 30) / 2);
export function validCalendar(c) {
  return (
    c &&
    Array.isArray(c.days) &&
    c.days.length > 0 &&
    c.days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) &&
    new Set(c.days).size === c.days.length &&
    [c.start, c.end].every(
      (v) => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v),
    ) &&
    [c.holidays, c.move, c.away].every((v) => typeof v === "boolean") &&
    Number.isFinite(c.capacity) &&
    Object.hasOwn(zones, c.zone) &&
    !!c.start &&
    !!c.end &&
    c.capacity > 0 &&
    c.capacity <= capacityLimit(c) &&
    (!c.away ||
      (isDay(c.from) &&
        isDay(c.to) &&
        c.from >= "1900-01-01" &&
        c.to <= "9998-12-31" &&
        c.from <= c.to))
  );
}
export function localDay(now, zone) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
const fixed = new Set([
  "01-01",
  "05-01",
  "05-08",
  "07-05",
  "07-06",
  "09-28",
  "10-28",
  "11-17",
  "12-24",
  "12-25",
  "12-26",
]);
const iso = (d) => d.toISOString().slice(0, 10);
export function holiday(day) {
  if (fixed.has(day.slice(5))) return true;
  if (!["03", "04"].includes(day.slice(5, 7))) return false;
  // Gregorian Easter, Meeus/Jones/Butcher
  const y = Number(day.slice(0, 4)),
    floor = Math.floor,
    a = y % 19,
    b = floor(y / 100),
    c = y % 100,
    d = floor(b / 4),
    e = b % 4,
    f = floor((b + 8) / 25),
    g = floor((b - f + 1) / 3),
    h = (19 * a + b - d - g + 15) % 30,
    i = floor(c / 4),
    k = c % 4,
    l = (32 + 2 * e + 2 * i - h - k) % 7,
    m = floor((a + 11 * h + 22 * l) / 451),
    v = h + l - 7 * m + 114;
  const easter = Date.UTC(y, floor(v / 31) - 1, (v % 31) + 1);
  return (
    day === iso(new Date(easter - 2 * 86400000)) ||
    day === iso(new Date(easter + 86400000))
  );
}
export function working(day, c) {
  return (
    c.days.includes((new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7) &&
    !(c.holidays && holiday(day)) &&
    !(c.away && day >= c.from && day <= c.to)
  );
}
export function nextDay(day, c, offset = 0) {
  if (
    !isDay(day) ||
    !validCalendar(c) ||
    !Number.isInteger(offset) ||
    offset < 0 ||
    offset > 365
  )
    return "";
  let date = new Date(day + "T00:00:00Z");
  if (!Number.isFinite(date.getTime())) return "";
  if (offset === 0 && !c.move) return day;
  // Skip the entire absence when we reach it.
  while (offset > 0 || !working(iso(date), c)) {
    if (c.away && iso(date) >= c.from && iso(date) <= c.to)
      date = new Date(c.to + "T00:00:00Z");
    date.setUTCDate(date.getUTCDate() + 1);
    if (offset > 0 && working(iso(date), c)) offset--;
  }
  return iso(date);
}
export const shortDate = (day) =>
  day
    ? new Date(day + "T12:00:00").toLocaleDateString("cs-CZ", {
        day: "numeric",
        month: "long",
      })
    : "Bez termínu";
export function workSummary(c) {
  const sorted = [...c.days].sort();
  const dense = sorted.every((v, i) => v === sorted[0] + i);
  return sorted.length === 7
    ? "Každý den"
    : dense && sorted.length > 2
      ? week[sorted[0]] + "–" + week[sorted.at(-1)]
      : sorted.map((i) => week[i]).join(", ");
}

export function isDay(day) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const d = new Date(day + "T00:00:00Z");
  return Number.isFinite(d.getTime()) && iso(d) === day;
}
// A due date is a civil day. Only reminders need an absolute instant.
export function reminderAt(day, calendar, lead, now = Date.now()) {
  if (
    !lead ||
    !isDay(day) ||
    !Object.hasOwn(reminders, lead) ||
    !validCalendar(calendar)
  )
    return null;
  const format = new Intl.DateTimeFormat("sv-SE", {
    timeZone: calendar.zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const wall = Date.parse(day + "T" + calendar.end + ":00Z");
  let instant = wall;
  for (let i = 0; i < 3; i++) {
    const [date, time] = format.format(instant).split(" ");
    const delta = wall - Date.parse(date + "T" + time + ":00Z");
    if (delta === 0) {
      const target = instant - Number(lead) * 60000;
      return target > now ? new Date(target).toISOString() : null;
    }
    instant += delta;
  }
  return null;
}
