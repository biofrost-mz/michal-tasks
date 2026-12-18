export const weekdayNames = [
  "Pondělí",
  "Úterý",
  "Středa",
  "Čtvrtek",
  "Pátek",
  "Sobota",
  "Neděle",
];
export const sampleSchedule = {
  days: [0, 1, 2, 3, 4, 5, 6],
  quiet: false,
  from: 22,
  to: 7,
};
const fmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Prague",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const dayMs = 86400000;
function local(ms) {
  const p = Object.fromEntries(
    fmt.formatToParts(ms).map(({ type, value }) => [type, Number(value)]),
  );
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
}
// Převod pražské nástěnné hodiny. Při změně času použij první výskyt
// nebo nejbližší existující minutu po jarním posunu.
function instant(wall) {
  const offsets = [-dayMs, dayMs].map(
    (delta) => local(wall + delta) - (wall + delta),
  );
  const candidates = [...new Set(offsets)]
    .map((offset) => wall - offset)
    .sort((a, b) => a - b);
  return candidates.find((t) => local(t) >= wall) ?? candidates.at(-1);
}
export const clock = (h) => String(h).padStart(2, "0") + ":00";
export const quietAt = (p, h) =>
  p.quiet &&
  (p.from < p.to ? h >= p.from && h < p.to : h >= p.from || h < p.to);
export function nextDelivery(p, channel, type, now = Date.now()) {
  const base = Math.floor(local(now) / dayMs) * dayMs;
  const digest = type === "daily_digest";
  for (let offset = -1; offset <= 8; offset++) {
    const start = base + offset * dayMs;
    if (digest && !p.days.includes((new Date(start).getUTCDay() + 6) % 7))
      continue;
    const planned = instant(
      start + 60000 * (digest ? p.digest_hour * 60 : 870),
    );
    const wall = local(planned);
    const hour = new Date(wall).getUTCHours();
    const deferred = channel === "push" && quietAt(p, hour);
    const at = deferred
      ? instant(start + (hour >= p.to ? dayMs : 0) + 3600000 * p.to)
      : planned;
    if (at > now) return { at, planned, deferred };
  }
  throw new Error("Chybí den pro souhrn");
}
export function localDate(ms) {
  const format = (opts) =>
    new Intl.DateTimeFormat("cs-CZ", {
      ...opts,
      timeZone: "Europe/Prague",
    }).format(ms);
  const date = format({ weekday: "long", day: "numeric", month: "long" });
  return {
    time: format({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
    date: date[0].toUpperCase() + date.slice(1),
  };
}
