// Slučování nastavení ze dvou zařízení proti poslednímu společnému stavu.
const record = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const items = (v) => Array.isArray(v) && v.every((x) => record(x) && typeof x.id === "string");
const has = (o, k) => Object.hasOwn(o, k);

export function same(a, b) {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => same(v, b[i]));
  if (!record(a) || !record(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => has(b, k) && same(a[k], b[k]));
}

function mergeItems(base, local, remote) {
  const of = (list) => new Map((items(list) ? list : []).map((x) => [x.id, x]));
  const b = of(base), l = of(local), r = of(remote);
  const pick = (id) => {
    if (!l.has(id)) return b.has(id) && same(b.get(id), r.get(id)) ? undefined : r.get(id);
    if (!r.has(id)) return b.has(id) && same(b.get(id), l.get(id)) ? undefined : l.get(id);
    return merge3(b.get(id), l.get(id), r.get(id));
  };
  // Přeházené pořadí v tomto zařízení má přednost, jinak platí pořadí z databáze.
  const moved = base !== undefined && !same([...b.keys()], [...l.keys()]) && same([...b.keys()].sort(), [...l.keys()].sort());
  const order = moved ? [...l.keys(), ...r.keys()] : [...r.keys(), ...l.keys()];
  return [...new Set(order)].map(pick).filter((x) => x !== undefined);
}

/** `base` = poslední společný stav (undefined při prvním setkání, pak platí databáze). */
export function merge3(base, local, remote) {
  if (same(local, remote)) return remote;
  if (record(local) && record(remote)) {
    const out = {};
    const known = record(base) ? base : {};
    for (const key of new Set([...Object.keys(remote), ...Object.keys(local)])) {
      if (key === "__proto__") continue;
      if (!has(local, key)) { if (!(has(known, key) && same(known[key], remote[key]))) out[key] = remote[key]; }
      else if (!has(remote, key)) { if (!(has(known, key) && same(known[key], local[key]))) out[key] = local[key]; }
      else out[key] = merge3(known[key], local[key], remote[key]);
    }
    return out;
  }
  if (items(local) && items(remote) && (local.length || remote.length)) return mergeItems(base, local, remote);
  return base === undefined || same(base, local) ? remote : local;
}
