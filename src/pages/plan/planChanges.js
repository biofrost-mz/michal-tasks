import { normalizePlan } from "./model.js";

// Older plans omit defaults. Compare normalized values here, raw JSON on the server.
export function snapshot(row) {
  return { revision: row.revision, raw: row.plan, plan: normalizePlan(row.plan) };
}

export function planChanges({ raw, plan }, next) {
  const changes = [];
  function compare(field, item, old, after, before) {
    if (JSON.stringify(old) !== JSON.stringify(after))
      changes.push({ field, item, before: before ?? null, after: after ?? null });
  }
  for (const field of ["start", "capacity", "weekdays"])
    compare(field, null, plan[field], next[field], raw?.[field]);
  for (const field of ["dates", "exceptions"]) {
    const keys = new Set([...Object.keys(plan[field]), ...Object.keys(next[field])]);
    for (const key of keys)
      compare(field, key, plan[field][key], next[field][key], raw?.[field]?.[key]);
  }
  return changes;
}

// Preserve changes made elsewhere when undoing the last local action.
export function undoPlan(saved, previous, changes) {
  const result = { ...saved, dates: { ...saved.dates }, exceptions: { ...saved.exceptions } };
  for (const { field, item } of changes) {
    if (item === null) result[field] = previous[field];
    else if (previous[field][item]) result[field][item] = previous[field][item];
    else delete result[field][item];
  }
  return result;
}
