// Dny jako „RRRR-MM-DD“ v místním kalendáři. Bez hodin, takže je změna času neposune.
const pad = (n) => String(n).padStart(2, "0");
const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parts = (key) => key.split("-").map(Number);

export const dayOf = (value) => (/^\d{4}-\d{2}-\d{2}/.test(value || "") ? value.slice(0, 10) : "");
export const todayKey = () => keyOf(new Date());

/** Posune den; u měsíců zůstane v cílovém měsíci (31. 1. + měsíc = 28. 2.). */
export function moveKey(key, { days = 0, months = 0 }) {
  const [y, m, d] = parts(key);
  if (!months) return keyOf(new Date(y, m - 1, d + days));
  const last = new Date(y, m + months, 0).getDate();
  return keyOf(new Date(y, m - 1 + months, Math.min(d, last)));
}

export const clampKey = (key, min, max) => (min && key < min ? min : max && key > max ? max : key);

/** Celé týdny od pondělí pro měsíc „RRRR-MM“. */
export function monthCells(month) {
  const [y, m] = parts(month);
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const days = new Date(y, m, 0).getDate();
  return Array.from({ length: Math.ceil((lead + days) / 7) * 7 }, (_, i) => {
    const d = new Date(y, m - 1, i - lead + 1);
    return { key: keyOf(d), day: d.getDate(), outside: d.getMonth() !== m - 1 };
  });
}
