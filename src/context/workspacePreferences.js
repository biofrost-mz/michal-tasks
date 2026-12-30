import { useCallback, useMemo, useSyncExternalStore } from "react";
import {
  validCalendar,
  localDay,
  nextDay,
  reminderAt,
  reminders,
} from "./workCalendar.js";

export const deadlines = {
  "": "Bez termínu",
  0: "Dnes",
  1: "Další pracovní den",
  2: "Za 2 pracovní dny",
  3: "Za 3 pracovní dny",
  5: "Za 5 pracovních dnů",
  10: "Za 10 pracovních dnů",
};
export const defaults = {
  task: { priority: "", assignee: "", projectId: "", days: "", reminder: "" },
  calendar: {
    days: [0, 1, 2, 3, 4],
    start: "09:00",
    end: "17:00",
    capacity: 6,
    zone: "Europe/Prague",
    move: true,
    holidays: true,
    away: false,
    from: "",
    to: "",
  },
  ai: {
    tone: "friendly",
    length: "short",
    draft: true,
    steps: true,
    follow: true,
    mail: true,
    excluded: [],
  },
  features: { templates: true, integration: true, ai: true, reminder: true },
  identity: { theme: 0, mark: 0, pattern: 0, hex: "", description: "" },
  templates: [],
};
export const keyFor = (user, space) =>
  user && space
    ? "zentero.space.v1:" +
      encodeURIComponent(user) +
      ":" +
      encodeURIComponent(space)
    : null;
const text = (v, max = 128) => typeof v === "string" && v.length <= max;
const option = (id, dict) => text(id) && Object.hasOwn(dict, id);
function validTask(t) {
  return (
    t &&
    ["", "low", "medium", "high"].includes(t.priority) &&
    text(t.projectId) &&
    text(t.assignee) &&
    option(t.days, deadlines) &&
    option(t.reminder, reminders)
  );
}
export function validSettings(s) {
  if (
    !s ||
    !validCalendar(s.calendar) ||
    !validTask(s.task) ||
    !s.features ||
    !s.ai ||
    !s.identity ||
    !Array.isArray(s.templates)
  )
    return false;
  const { ai, identity: i } = s;
  const ids = list => Array.isArray(list) && list.every(id => text(id));
  if (s.suggestions !== undefined && typeof s.suggestions !== "boolean") return false;
  if (ai.proactive !== undefined && typeof ai.proactive !== "boolean") return false;
  if (ai.entryHistory !== undefined && typeof ai.entryHistory !== "boolean") return false;
  if (s.entryRules !== undefined && (!Array.isArray(s.entryRules) ||
    !s.entryRules.every(r => r && text(r.id) && text(r.projectId) && ids(r.tagIds) &&
      Array.isArray(r.words) && r.words.length && r.words.every(w => text(w, 500) && w.trim())))) return false;
  return (
    ["friendly", "formal"].includes(ai.tone) &&
    ["short", "long"].includes(ai.length) &&
    Array.isArray(ai.excluded) &&
    ai.excluded.every((id) => text(id)) &&
    ["draft", "steps", "follow", "mail"].every(
      (k) => typeof ai[k] === "boolean",
    ) &&
    Object.keys(defaults.features).every(
      (k) => typeof s.features[k] === "boolean",
    ) &&
    Number.isInteger(i.theme) && i.theme >= 0 && i.theme < 6 &&
    Number.isInteger(i.mark) && i.mark >= 0 && i.mark < 18 &&
    [0, 1, 2].includes(i.pattern) &&
    text(i.description, 120) &&
    text(i.hex, 7) &&
    (!i.hex || /^#[a-f0-9]{6}$/i.test(i.hex)) &&
    new Set(s.templates.map((t) => t?.id)).size === s.templates.length &&
    s.templates.every(
      (t) =>
        validTask(t) &&
        text(t.id) &&
        t.id &&
        text(t.title, 120) &&
        t.title.trim() &&
        (t.tagIds === undefined || ids(t.tagIds)) &&
        Array.isArray(t.steps) &&
        t.steps.every((step) => text(step, 240)),
    )
  );
}
export function taskPreset(
  s,
  { userId, projects, members },
  task = s.task,
  now = Date.now(),
) {
  const { calendar: c } = s;
  const dueDate =
    task.days === ""
      ? null
      : nextDay(localDay(now, c.zone), c, Number(task.days));
  const assignee = task.assignee === "me" ? userId : task.assignee;
  return {
    priority: task.priority || null,
    projectId: projects.some(
      (p) => p.id === task.projectId && p.status === "active",
    )
      ? task.projectId
      : null,
    assigneeUserId: members.some((m) => m.userId === assignee)
      ? assignee
      : null,
    dueDate,
    remindAt: s.features.reminder
      ? reminderAt(dueDate, c, task.reminder, now)
      : null,
  };
}
export function quickPreset(
  s,
  context,
  parsed,
  dismissed,
  defaultProjectId,
  now = Date.now(),
) {
  const preset = taskPreset(s, context, s.task, now);
  const dueDate =
    parsed.dueDate || (!dismissed.dueDate && preset.dueDate) || null;
  return {
    ...preset,
    priority:
      parsed.priority || (!dismissed.priority && preset.priority) || null,
    projectId:
      parsed.projectId ??
      defaultProjectId ??
      (dismissed.project ? null : preset.projectId),
    dueDate,
    remindAt:
      parsed.remindAt ||
      (!dismissed.remindAt && s.features.reminder
        ? reminderAt(dueDate, s.calendar, s.task.reminder, now)
        : null),
  };
}
export function allowed(s, feature, project) {
  return s.features.ai && s.ai[feature] && !s.ai.excluded.includes(project);
}
const event = "zentero:space-preferences";
const unavailable = Symbol();
function read(key) {
  if (!key) return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return unavailable;
  }
}
export function decode(raw) {
  if (raw === null) return defaults;
  try {
    const parsed = JSON.parse(raw);
    return validSettings(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
function subscribe(fn) {
  window.addEventListener("storage", fn);
  window.addEventListener(event, fn);
  return () => {
    window.removeEventListener("storage", fn);
    window.removeEventListener(event, fn);
  };
}
export async function writeSpace(key, base, next) {
  if (!key || !validSettings(next)) return "error";
  const commit = () => {
    const current = decode(read(key));
    if (!current) return "error";
    if (JSON.stringify(current) !== JSON.stringify(base)) return "conflict";
    localStorage.setItem(key, JSON.stringify(next));
    window.dispatchEvent(new Event(event));
    return "ok";
  };
  try {
    return await (globalThis.navigator?.locks?.request
      ? navigator.locks.request(key, commit)
      : commit());
  } catch {
    return "error";
  }
}
export function useSpaceSettings(userId, spaceId, enabled = true) {
  const key = enabled ? keyFor(userId, spaceId) : null;
  const snapshot = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const value = useMemo(() => decode(snapshot), [snapshot]);
  const save = useCallback((base, next) => writeSpace(key, base, next), [key]);
  return { value: value ?? defaults, save, unreadable: !value };
}
