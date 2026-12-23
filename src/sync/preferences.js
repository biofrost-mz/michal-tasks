// Osobní nastavení v zařízení ↔ tabulka user_preferences. Místní úložiště zůstává zdrojem
// pro obrazovky, tady se jen slučuje na pozadí. Bez tabulky se synchronizace vypne.
import { SETTINGS_KEY } from "../context/appearance.js";
import { keyFor as spaceKey } from "../context/workspacePreferences.js";
import { keyFor as profileKey } from "../context/profilePreferences.js";
import { keyForTags } from "../context/tagStudio.js";
import { preferenceKey as quickKey } from "../pages/quick/model.js";
import { notesKey } from "../pages/notes/model.js";
import { mergeNotifState, notifKey } from "../navigation/notifications.js";
import { merge3, same } from "./merge.js";
import { dashboardKey, projectsKey, tasksKey } from "./keys.js";

const EXT = "zentero.ui.v1";
const record = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// Části, které patří jen tomuto zařízení: neodesílají se a při stažení zůstanou.
function without(fields) {
  return {
    out: (v) => Object.fromEntries(Object.entries(v).filter(([k]) => !fields.includes(k))),
    into: (v, current) => ({ ...v, ...Object.fromEntries(fields.filter((k) => current && Object.hasOwn(current, k)).map((k) => [k, current[k]])) }),
  };
}
// Oblíbené projekty jsou v zařízení prostý seznam; po jednom se slučují jako záznam.
const favorites = {
  list: true,
  out: (v) => Object.fromEntries(v.filter((id) => typeof id === "string").map((id) => [id, true])),
  into: (v) => Object.keys(v),
};
const ui = (userId) => ({
  out: ({ [EXT]: all, ...shared }) => (all?.[userId] ? { ...shared, own: all[userId] } : shared),
  into: ({ own, ...shared }, current) => {
    const all = { ...current?.[EXT], ...(record(own) ? { [userId]: own } : {}) };
    return Object.keys(all).length ? { ...shared, [EXT]: all } : shared;
  },
});

export function entriesFor(userId, workspaceId) {
  const list = [{ key: "ui", workspaceId: null, storageKey: SETTINGS_KEY, ...ui(userId) }];
  const add = (name, storageKey, local = []) =>
    list.push({ key: `${name}:${workspaceId}`, workspaceId, storageKey, ...without(local) });
  add("space", spaceKey(userId, workspaceId));
  add("profile", profileKey(userId, workspaceId));
  add("tags", keyForTags(userId, workspaceId));
  add("quick", quickKey(userId, workspaceId));
  add("notes", notesKey(userId, workspaceId), ["versions", "recent", "layout"]);
  // Tabulka z počítače se na telefon nevejde, rozvržení si drží každé zařízení.
  add("tasks", tasksKey(userId, workspaceId), ["view", "mobile", "focus"]);
  list.push({ key: `projects:${workspaceId}`, workspaceId, storageKey: projectsKey(userId, workspaceId), ...favorites });
  // Přečtené, odložené a vyřízené: rozhoduje čas poslední akce, ne společný základ.
  list.push({ key: `notifications:${workspaceId}`, workspaceId, storageKey: notifKey(userId, workspaceId), out: (v) => v, into: (v) => v, merge: mergeNotifState });
  add("dashboard", dashboardKey(userId, workspaceId), ["session", "timer", "focus"]);
  return list;
}

function parse(raw, list = false) {
  if (raw == null) return { value: null };
  try {
    const value = JSON.parse(raw);
    return (list ? Array.isArray(value) : record(value)) ? { value } : { broken: true };
  } catch {
    return { broken: true };
  }
}
const missing = (error) => ["PGRST205", "42P01"].includes(error?.code);

export async function syncPreferences({ userId, workspaceId, api, storage = localStorage }) {
  let rows;
  try {
    rows = new Map((await api.fetchAll(userId, workspaceId)).map((row) => [row.key, row]));
  } catch (error) {
    if (missing(error)) return { applied: [], unavailable: true };
    throw error;
  }
  const stateKey = `zentero:pref-sync:${userId}`;
  const base = (key) => parse(storage.getItem(stateKey)).value?.[key];
  const remember = (key, value) =>
    storage.setItem(stateKey, JSON.stringify({ ...parse(storage.getItem(stateKey)).value, [key]: value }));
  const applied = [];
  for (const e of entriesFor(userId, workspaceId)) {
    const row = rows.get(e.key);
    const { value: stored, broken } = parse(storage.getItem(e.storageKey), e.list);
    if (broken || (row && !record(row.value)) || (!row && !stored)) continue;
    const local = stored && e.out(stored);
    const next = !row ? local : !local ? row.value : e.merge ? e.merge(local, row.value) : merge3(base(e.key), local, row.value);
    if (!local || !same(next, local)) {
      storage.setItem(e.storageKey, JSON.stringify(e.into(next, stored)));
      applied.push(e.storageKey);
    }
    // Společný stav = to, co je opravdu v databázi. Neodeslaná změna tak zůstane změnou.
    if (row) remember(e.key, row.value);
    if (!row || !same(next, row.value)) {
      const revision = await api.save(userId, { key: e.key, workspaceId: e.workspaceId, value: next }, row?.revision ?? null);
      if (revision) remember(e.key, next);
    }
  }
  return { applied };
}
