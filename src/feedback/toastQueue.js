// Pravidla hlášek na jednom místě: podoba, slučování stejných, kolik jich je vidět a jak dlouho.
const TYPES = new Set(["success", "error", "warning", "info"]);
const LIMIT = 3;

/** Text nebo objekt { title, description, action: { label, run }, type, key }. */
export function toToast(message, type = "info") {
  const plain = !message || typeof message !== "object" || !("title" in message);
  const value = plain ? { title: message } : message;
  const kind = value.type ?? type;
  return { ...value, type: TYPES.has(kind) ? kind : "info" };
}

const same = (a, b) => (b.key ? a.key === b.key
  : !a.action && !b.action && a.type === b.type && a.title === b.title && a.description === b.description);

export function addToast(list, item) {
  const next = [...list.filter((t) => !same(t, item)), item];
  while (next.length > LIMIT) {
    const index = next.findIndex((t) => t.type !== "error" && t !== item);
    next.splice(Math.max(0, index), 1);
  }
  return next;
}

export function toastDuration({ type, action }) {
  if (type === "error") return 9000;
  if (action) return 7000;
  return type === "warning" ? 5500 : type === "info" ? 4000 : 2600;
}

/** „Smazat úkol? Půjde obnovit.“ → otázka jako nadpis okna, zbytek jako vysvětlení. */
export function confirmText(message, title) {
  if (title) return { title, description: message };
  const [, question, rest] = /^([^?]{1,70}\?)\s*([\s\S]*)$/.exec(String(message ?? "")) || [];
  return question ? { title: question, description: rest } : { title: "Potvrdit akci", description: message };
}
