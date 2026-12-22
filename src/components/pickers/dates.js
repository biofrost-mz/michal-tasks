import { formatDate, formatDateKey } from "../../locale.js";

export const dayKey = (days = 0, now = new Date()) =>
  formatDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));

export const formatDay = (key) => (key ? formatDate(key, { weekday: "short", day: "numeric", month: "numeric" }) : "");

// Krátký popis termínu pro kapsle a řádky: Dnes, Zítra, jinak datum.
export function dueText(key, now = new Date()) {
  if (!key) return "";
  if (key === dayKey(0, now)) return "Dnes";
  if (key === dayKey(1, now)) return "Zítra";
  return formatDay(key);
}

// Připomínky na jedno klepnutí. Večer se po půl sedmé už nenabízí.
export function reminderPresets(now = new Date()) {
  const at = (days, hour) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour);
  const tonight = at(0, 19);
  return [
    { id: "hour", label: "Za hodinu", at: new Date(now.getTime() + 3600000) },
    ...(tonight - now >= 1800000 ? [{ id: "evening", label: "Dnes večer", at: tonight }] : []),
    { id: "morning", label: "Zítra ráno", at: at(1, 8) },
  ];
}

export const formatMoment = (value) =>
  new Date(value).toLocaleString("cs-CZ", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
