export const quickPilot = import.meta.env.VITE_QUICK_PILOT === "true" ||
  (import.meta.env.DEV && import.meta.env.VITE_QUICK_PILOT !== "false" && new URLSearchParams(globalThis.location?.search).get("quick") !== "0");

export const fold = (value = "") => String(value ?? "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
export function localDay(offset = 0, base = new Date()) {
  const date = new Date(base);
  date.setDate(date.getDate() + offset);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, "0")).join("-");
}
export function labelDate(value, today = localDay()) {
  if (!value) return "";
  if (value === today) return "Dnes";
  if (value === localDay(1, new Date(today + "T12:00"))) return "Zítra";
  return new Date(value + "T12:00").toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric", year: value.slice(0,4) === today.slice(0,4) ? undefined : "numeric" });
}
export function uniqueTags(values) {
  const tags = new Map();
  for (const raw of values) {
    const name = raw.trim().replace(/^#/, "").trim();
    if (name && !tags.has(fold(name))) tags.set(fold(name), name);
  }
  return [...tags.values()];
}
export function parseCapture(text, extras, smart = true, today = localDay()) {
  return text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
    const literal = { ...extras, text: line, rawText: line };
    if (!smart) return literal;
    const item = { ...extras, tags: [...(extras.tags || [])] };
    const words = line.split(/\s+/).filter(word => {
      const offset = ["dnes", "zitra", "pozitri"].indexOf(fold(word));
      if (offset >= 0 && !item.dueDate) item.dueDate = localDay(offset, new Date(today + "T12:00"));
      else if (/^#[\p{L}\d_-]+$/u.test(word)) item.tags.push(word);
      else if (/^!{1,3}$/.test(word) && !item.priority) item.priority = [null,"low","medium","high"][word.length];
      else return true;
      return false;
    });
    return words.length ? { ...item, text: words.join(" "), rawText: line, tags: uniqueTags(item.tags) } : literal;
  });
}
export const shortcut = (item) => ({ text: item.text, priority: item.priority || null, description: item.description || null, tags: [...(item.tags || [])] });
export const preferenceKey = (user, workspace) => `zentero.quick.v1:${encodeURIComponent(user || "local")}:${encodeURIComponent(workspace || "local")}`;
export const initialPreferences = { favorites: [], packs: [], rightSwipe: "off" };
export function readPreferences(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return { favorites: Array.isArray(value?.favorites) ? value.favorites.filter(item => typeof item?.text === "string") : [], packs: Array.isArray(value?.packs) ? value.packs.filter(pack => typeof pack?.name === "string" && Array.isArray(pack.items)) : [], rightSwipe: ["menu","tomorrow"].includes(value?.rightSwipe) ? value.rightSwipe : "off" };
  } catch { return initialPreferences; }
}
const DUE_GROUPS = [["late", "Po termínu"], ["today", "Dnes"], ["later", "Naplánované"], ["none", "Bez termínu"]];
export function groupByDue(items, today = localDay()) {
  const of = ({ dueDate }) => !dueDate ? "none" : dueDate < today ? "late" : dueDate === today ? "today" : "later";
  return DUE_GROUPS.map(([key, label]) => ({ key, label, items: items.filter(item => of(item) === key) })).filter(group => group.items.length);
}
// Co se s položkou uloží: u jednoho řádku i to, co se rozpoznalo z textu.
export const captureSummary = (parsed, extras) => parsed.length === 1 ? parsed[0] : extras;
