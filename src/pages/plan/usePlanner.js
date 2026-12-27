// Plánování úkolu na den mimo stránku Plán: změna je vidět hned, ukládá se postupně a jde vrátit.
import { useEffect, useRef, useState } from "react";
import { useToast } from "../../components/Toast.jsx";
import { assign, normalizePlan } from "./model.js";
import { usePlan } from "./usePlan.js";

// Poslední načtený plán (jen dny a čísla úkolů, žádné názvy). Stránka se díky němu ukáže hned i bez signálu.
const LAST = "zentero:last-plan";
function readLast(scope) {
  try {
    const saved = JSON.parse(localStorage.getItem(LAST));
    return saved?.scope === scope ? normalizePlan(saved.plan) : null;
  } catch {
    return null;
  }
}
function writeLast(scope, plan) {
  try { localStorage.setItem(LAST, JSON.stringify({ scope, plan })); } catch { /* plné úložiště: příště se jen počká na server */ }
}

const overlayDates = (dates, overlay) => {
  const next = { ...dates };
  for (const [id, entry] of Object.entries(overlay)) if (entry) next[id] = entry; else delete next[id];
  return next;
};

// Klepnutí těsně po otevření počká, až se plán načte ze serveru.
async function loaded(latest) {
  for (let i = 0; i < 80 && !latest.current.ready && !latest.current.error; i++) await new Promise((done) => setTimeout(done, 100));
}

export function usePlanner(app) {
  const api = usePlan(app);
  const toast = useToast();
  const [overlay, setOverlay] = useState({});
  const queue = useRef(Promise.resolve());
  const latest = useRef(api);
  const scope = JSON.stringify([app.userId, app.activeWorkspaceId]);
  const [last] = useState(() => readLast(scope));
  useEffect(() => { latest.current = api; });
  useEffect(() => { if (api.ready) writeLast(scope, api.plan); }, [api.ready, api.plan, scope]);
  const base = api.ready ? api.plan : last || api.plan;
  const plan = Object.keys(overlay).length ? { ...base, dates: overlayDates(base.dates, overlay) } : base;

  function write(entries) {
    const ids = Object.keys(entries);
    setOverlay((old) => ({ ...old, ...entries }));
    const run = queue.current.then(() => loaded(latest)).then(() => latest.current.apply((p) => ({ ...p, dates: overlayDates(p.dates, entries) }))).then((ok) => {
      setOverlay((old) => Object.fromEntries(Object.entries(old).filter(([id, v]) => !(ids.includes(id) && v === entries[id]))));
      if (!ok) { toast("Plán se nepodařilo uložit. Zkus to znovu.", "error"); latest.current.reload(); }
      return !!ok;
    });
    queue.current = run.catch(() => false);
    return queue.current;
  }
  // changes: [{ id, date, at?, order?, locked? }], patches: { [id]: změna úkolu }
  async function schedule(changes, { title, patches = {} } = {}) {
    if (!app.canEditContent) return false;
    const next = assign({ dates: {} }, changes).dates;
    const entries = Object.fromEntries(changes.map((c) => [c.id, next[c.id] || null]));
    const before = Object.fromEntries(changes.map((c) => [c.id, plan.dates[c.id] || null]));
    const tasks = Object.fromEntries(Object.entries(patches).map(([id, patch]) => {
      const t = app.tasks.find((x) => x.id === id);
      return [id, Object.fromEntries(Object.keys(patch).map((k) => [k, t?.[k] ?? null]))];
    }));
    const touched = changes.some((c) => entries[c.id] || before[c.id]);
    for (const [id, patch] of Object.entries(patches)) app.updateTask(id, patch, { silent: true });
    if (touched && !(await write(entries))) return false;
    if (title) toast({ title, action: { label: "Vrátit", run: async () => {
      for (const [id, patch] of Object.entries(tasks)) app.updateTask(id, patch, { silent: true });
      if (touched) await write(before);
    } } }, "success");
    return true;
  }
  return { plan, schedule, ready: api.ready };
}
