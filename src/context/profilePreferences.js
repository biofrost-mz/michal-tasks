import { readSettings, writeSettings } from "./settingsStorage.js";

export const backgrounds = [
  "Smaragd",
  "Laguna",
  "Meruňka",
  "Kosatec",
  "Malina",
  "Grafit",
];
export const states = [
  "K dispozici",
  "Soustředím se",
  "Na schůzce",
  "Mimo práci",
];
export const days = [
  "Pondělí",
  "Úterý",
  "Středa",
  "Čtvrtek",
  "Pátek",
  "Sobota",
  "Neděle",
];
export const defaults = {
  title: "",
  art: 7,
  theme: 0,
  status: 0,
  note: "",
  until: null,
  days: [0, 1, 2, 3, 4],
  from: "09:00",
  to: "17:00",
  shareMail: true,
  shareTime: true,
  shareStatus: true,
};
export const keyFor = (user, space) =>
  "zentero.profile.v1:" +
  encodeURIComponent(user) +
  ":" +
  encodeURIComponent(space);
export const initials = (name) =>
  name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .filter((_, i, a) => !i || i === a.length - 1)
    .map((w) => Array.from(w)[0])
    .join("")
    .toLocaleUpperCase("cs") || "?";
export const hours = (p) =>
  (p.days.length === 7
    ? "Každý den"
    : p.days.join() === "0,1,2,3,4"
      ? "Po–Pá"
      : p.days.map((d) => days[d].slice(0, 2)).join(", ")) +
  " · " +
  p.from +
  "–" +
  p.to;
export const timeLabel = (n) =>
  new Date(n).getHours() === 0 && new Date(n).getMinutes() === 0
    ? "půlnoci"
    : new Date(n).toLocaleTimeString("cs-CZ", {
        hour: "2-digit",
        minute: "2-digit",
      });
export function expiry(choice, now) {
  if (choice === "day") return new Date(now).setHours(24, 0, 0, 0);
  return choice === "none" ? null : now + Number(choice) * 60000;
}
export function effective(p, now) {
  return p.until != null && p.until <= now
    ? { ...p, status: 0, note: "", until: null }
    : p;
}
const isTime = (t) =>
  typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
export function validHours(p) {
  return (
    Array.isArray(p.days) &&
    p.days.length > 0 &&
    new Set(p.days).size === p.days.length &&
    p.days.every((d) => Number.isInteger(d) && days[d]) &&
    isTime(p.from) &&
    isTime(p.to) &&
    p.from < p.to
  );
}
// Only local, workspace-specific fields. Never cache the account email or name here.
export function preferences(p) {
  if (
    !p ||
    !validHours(p) ||
    !Number.isInteger(p.art) ||
    p.art < 0 ||
    p.art > 7 ||
    !Number.isInteger(p.theme) ||
    !backgrounds[p.theme] ||
    !Number.isInteger(p.status) ||
    !states[p.status] ||
    !(
      p.until === null ||
      (Number.isSafeInteger(p.until) &&
        p.until > 0 &&
        p.until < 8640000000000000)
    ) ||
    typeof p.title !== "string" ||
    p.title.length > 64 ||
    typeof p.note !== "string" ||
    p.note.length > 120 ||
    ![p.shareMail, p.shareTime, p.shareStatus].every(
      (v) => typeof v === "boolean",
    )
  )
    return null;
  const fields = Object.fromEntries(
    Object.keys(defaults).map((k) => [k, p[k]]),
  );
  return {
    ...fields,
    title: p.title.trim(),
    note: p.note.trim(),
    days: [...p.days].sort(),
  };
}
export async function readLocal(key) {
  const result = await readSettings(key);
  if (!result.ok) return null;
  return result.value == null ? defaults : preferences(result.value);
}
export const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export async function saveLocal(key, base, next) {
  const value = preferences(next);
  if (!value) return "invalid";
  const store = async () => {
    const current = await readLocal(key);
    if (!current) return "error";
    if (equal(current, value)) return "ok";
    if (!equal(current, base)) return "conflict";
    const saved = (await writeSettings(key, value)).ok;
    if (saved && typeof window !== "undefined") {
      window.dispatchEvent(new Event("zentero:profile-updated"));
    }
    return saved ? "ok" : "error";
  };
  try {
    return await (globalThis.navigator?.locks?.request
      ? navigator.locks.request(key, store)
      : store());
  } catch {
    return "error";
  }
}
