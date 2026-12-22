import { startOfToday } from "../utils.js";
import { formatDateKey } from "../locale.js";

// Length-preserving Czech→ASCII normalizer — keeps string indices valid
const CZECH_MAP = {
  'á':'a','č':'c','ď':'d','é':'e','ě':'e','í':'i',
  'ň':'n','ó':'o','ř':'r','š':'s','ť':'t','ú':'u',
  'ů':'u','ý':'y','ž':'z',
};
function normCS(s) {
  return String(s || "").toLowerCase().replace(/[áčďéěíňóřšťúůýž]/g, c => CZECH_MAP[c] || c);
}

function addDays(base, n) {
  const d = new Date(base);
  d.setDate(d.getDate() + n);
  return d;
}

function nextWeekday(today, dow) {
  const d = new Date(today);
  let diff = dow - d.getDay();
  if (diff <= 0) diff += 7;
  d.setDate(d.getDate() + diff);
  return d;
}

function parseNumericCzechDate(m, today) {
  const day = parseInt(m[1], 10);
  const month = parseInt(m[2], 10);
  const explicitYear = m[3] ? parseInt(m[3], 10) : null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  let year = explicitYear ?? today.getFullYear();
  let candidate = new Date(year, month - 1, day);
  if (candidate.getMonth() !== month - 1 || candidate.getDate() !== day) return null;

  if (!explicitYear && candidate < today) {
    year += 1;
    candidate = new Date(year, month - 1, day);
    if (candidate.getMonth() !== month - 1 || candidate.getDate() !== day) return null;
  }
  return candidate;
}

// Patterns run against normCS(text) so \b word boundaries work on pure ASCII
const PATTERNS = [
  // "příští X" — must come before "v X" to take priority
  { re: /\bpristi\s+tyden\b/,   fn: (_, t) => nextWeekday(t, 1) },
  { re: /\bpristi\s+pondeli\b/, fn: (_, t) => addDays(nextWeekday(t, 1), 7) },
  { re: /\bpristi\s+utery\b/,   fn: (_, t) => addDays(nextWeekday(t, 2), 7) },
  { re: /\bpristi\s+stredu\b/,  fn: (_, t) => addDays(nextWeekday(t, 3), 7) },
  { re: /\bpristi\s+ctvrtek\b/, fn: (_, t) => addDays(nextWeekday(t, 4), 7) },
  { re: /\bpristi\s+patek\b/,   fn: (_, t) => addDays(nextWeekday(t, 5), 7) },
  { re: /\bpristi\s+sobotu\b/,  fn: (_, t) => addDays(nextWeekday(t, 6), 7) },
  { re: /\bpristi\s+nedeli\b/,  fn: (_, t) => addDays(nextWeekday(t, 0), 7) },
  // Simple keywords
  { re: /\bdneska?\b/,          fn: (_, t) => t },
  { re: /\bzitra\b/,            fn: (_, t) => addDays(t, 1) },
  { re: /\bpozitri\b/,          fn: (_, t) => addDays(t, 2) },
  { re: /\bza\s+tyden\b/,       fn: (_, t) => addDays(t, 7) },
  { re: /\bza\s+mesic\b/,       fn: (_, t) => addDays(t, 30) },
  { re: /\bza\s+(\d+)\s*(?:dn[iy]|den)\b/, fn: (m, t) => addDays(t, parseInt(m[1], 10)) },
  // Weekdays with "v/ve"
  { re: /\bve?\s+pondeli\b/,    fn: (_, t) => nextWeekday(t, 1) },
  { re: /\bve?\s+utery\b/,      fn: (_, t) => nextWeekday(t, 2) },
  { re: /\bve?\s+stredu\b/,     fn: (_, t) => nextWeekday(t, 3) },
  { re: /\bve?\s+ctvrtek\b/,    fn: (_, t) => nextWeekday(t, 4) },
  { re: /\bve?\s+patek\b/,      fn: (_, t) => nextWeekday(t, 5) },
  { re: /\bve?\s+sobotu\b/,     fn: (_, t) => nextWeekday(t, 6) },
  { re: /\bve?\s+nedeli\b/,     fn: (_, t) => nextWeekday(t, 0) },
  // Numeric Czech date: 15.12. or 15. 12. 2026
  { re: /\b(\d{1,2})\.\s*(\d{1,2})\.(?:\s*(\d{4}))?(?=\s|$)/, fn: (m, t) => parseNumericCzechDate(m, t) },
];

const DAYS_CS = ["Ne", "Po", "Út", "St", "Čt", "Pá", "So"];

export function naturalDateLabel(dateKey) {
  if (!dateKey) return "";
  const today = startOfToday();
  // Lokální půlnoc cílového dne, aby rozdíl vůči dnešní půlnoci vyšel na celé
  // dny. Dřív bylo poledne ("T12:00:00") → rozdíl o 0,5 dne větší a Math.round
  // posunul všechny popisky o den (dnešek se zobrazoval jako „zítra").
  const d = new Date(dateKey + "T00:00:00");
  const diff = Math.round((d - today) / 86400000);
  if (diff === 0) return "dnes";
  if (diff === 1) return "zítra";
  if (diff === 2) return "pozítří";
  return `${DAYS_CS[d.getDay()]} ${d.getDate()}. ${d.getMonth() + 1}.`;
}

export function parseNaturalDate(text) {
  if (!text?.trim()) return { date: null, cleaned: text || "" };
  const today = startOfToday();
  const n = normCS(text);

  for (const { re, fn } of PATTERNS) {
    const m = n.match(re);
    if (!m) continue;
    const date = fn(m, today);
    if (!date) continue;
    // Indices in n == indices in text because normCS is length-preserving
    const cleaned = (text.slice(0, m.index) + text.slice(m.index + m[0].length))
      .replace(/\s{2,}/g, " ").trim();
    return { date: formatDateKey(date), cleaned };
  }

  return { date: null, cleaned: text };
}

function extractPriority(text) {
  const n = normCS(text);
  const rules = [
    { re: /(?:^|\s)(!vysoka|!high|!!!)(?=\s|$)/i, priority: "high" },
    { re: /(?:^|\s)(!stredni|!medium|!!)(?=\s|$)/i, priority: "medium" },
    { re: /(?:^|\s)(!nizka|!low)(?=\s|$)/i, priority: "low" },
  ];
  for (const rule of rules) {
    const m = n.match(rule.re);
    if (!m) continue;
    const token = m[1];
    const idx = m.index + m[0].indexOf(token);
    const cleaned = (text.slice(0, idx) + text.slice(idx + token.length))
      .replace(/\s{2,}/g, " ").trim();
    return { priority: rule.priority, cleaned };
  }
  return { priority: null, cleaned: text };
}

function extractTime(text) {
  const patterns = [
    /\b(?:v\s+)?(\d{1,2}):(\d{2})\b/i,
    /\bv\s+(\d{1,2})\s*h\b/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (!m) continue;
    const hour = parseInt(m[1], 10);
    const minute = m[2] != null ? parseInt(m[2], 10) : 0;
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) continue;
    const cleaned = (text.slice(0, m.index) + text.slice(m.index + m[0].length))
      .replace(/\s{2,}/g, " ").trim();
    const label = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    return { hour, minute, label, cleaned };
  }
  return { hour: null, minute: null, label: null, cleaned: text };
}

// dates: false nechá v textu datum i čas (uživatel si termín nastavil sám).
export function parseSmartTaskInput(text, { projects = [], tags = [], dates = true } = {}) {
  const raw = String(text || "");
  if (!raw.trim()) {
    return {
      title: "",
      dueDate: null,
      remindAt: null,
      remindLabel: null,
      priority: null,
      projectId: null,
      projectName: null,
      tagIds: [],
      tagNames: [],
    };
  }

  let working = raw;

  // 1. Priority
  const prioRes = extractPriority(working);
  const priority = prioRes.priority;
  working = prioRes.cleaned;

  // 2. #tags matching workspace tags (accent-insensitive)
  const tagIds = [];
  const tagNames = [];
  if (tags.length) {
    const tagByNorm = new Map(tags.map((t) => [normCS(t.name).replace(/\s+/g, "-"), t]));
    const tagByExactNorm = new Map(tags.map((t) => [normCS(t.name), t]));
    working = working.replace(/(^|\s)#([a-zA-Z0-9áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ_-]+)/g, (full, lead, token) => {
      const key = normCS(token);
      const found = tagByExactNorm.get(key) || tagByNorm.get(key);
      if (!found) return full;
      if (!tagIds.includes(found.id)) {
        tagIds.push(found.id);
        tagNames.push(found.name);
      }
      return lead ? " " : "";
    }).replace(/\s{2,}/g, " ").trim();
  }

  // 3. @project / +project matching active workspace projects (exact or prefix, accent-insensitive)
  let projectId = null;
  let projectName = null;
  const activeProjects = projects.filter((p) => p.status !== "deleted");
  if (activeProjects.length) {
    working = working.replace(/(^|\s)[@+]([a-zA-Z0-9áčďéěíňóřšťúůýžÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ_-]+)/g, (full, lead, token) => {
      if (projectId) return full;
      const key = normCS(token);
      const found =
        activeProjects.find((p) => normCS(p.name) === key || normCS(p.name).replace(/\s+/g, "-") === key) ||
        activeProjects.find((p) => normCS(p.name).startsWith(key));
      if (!found) return full;
      projectId = found.id;
      projectName = found.name;
      return lead ? " " : "";
    }).replace(/\s{2,}/g, " ").trim();
  }

  // 4. Time for reminder
  const timeRes = dates ? extractTime(working) : { hour: null, label: null, cleaned: working };
  working = timeRes.cleaned;

  // 5. Natural date
  const dateRes = dates ? parseNaturalDate(working) : { date: null, cleaned: working };
  let dueDate = dateRes.date;
  working = dateRes.cleaned;

  let remindAt = null;
  const remindLabel = timeRes.label;
  if (timeRes.hour !== null) {
    const now = new Date();
    let targetDate = dueDate ? new Date(`${dueDate}T00:00:00`) : startOfToday();
    targetDate.setHours(timeRes.hour, timeRes.minute, 0, 0);
    if (!dueDate && targetDate <= now) {
      targetDate = addDays(targetDate, 1);
      dueDate = formatDateKey(targetDate);
    } else if (!dueDate) {
      dueDate = formatDateKey(targetDate);
    }
    remindAt = targetDate.toISOString();
  }

  return {
    title: working.trim(),
    dueDate,
    remindAt,
    remindLabel,
    priority,
    projectId,
    projectName,
    tagIds,
    tagNames,
  };
}
