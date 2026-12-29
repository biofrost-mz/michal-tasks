// Změny, které ještě nejsou na serveru. Každá se nejdřív zapíše do zařízení, pak odešle
// a po potvrzení smaže, takže přežije výpadek signálu i zavření aplikace.
// Nové úkoly mají vlastní úložiště (utils/unsavedTasks.js), tady jsou ostatní zápisy.
import { uuid4 } from "../utils.js";
import { recordSync, transient } from "./syncLog.js";
import { listUnsavedTasks } from "../utils/unsavedTasks.js";

const keyOf = ({ userId, workspaceId }) => `zentero:outbox:${userId}:${workspaceId}`;
// Právě odesílané změny: klíč → příslib, že pokus skončil.
const sending = new Map();
function markSending(key) {
  let finish;
  sending.set(key, new Promise((resolve) => { finish = resolve; }));
  return () => { sending.delete(key); finish(); };
}
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());
export const onOutboxChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

export function listOps(scope) {
  try {
    const ops = JSON.parse(localStorage.getItem(keyOf(scope)));
    return Array.isArray(ops) ? ops.filter((op) => op?.id && op.key) : [];
  } catch {
    return [];
  }
}
export const waitingOps = (scope) => listOps(scope).filter((op) => !sending.has(op.key));

function store(scope, ops) {
  try {
    if (ops.length) localStorage.setItem(keyOf(scope), JSON.stringify(ops));
    else localStorage.removeItem(keyOf(scope));
    return true;
  } catch {
    return false;
  }
}
const remove = (scope, key) => store(scope, listOps(scope).filter((op) => op.key !== key));
const sameRow = (a, b) => a.table === b.table && a.id === b.id;

/** Připojí změnu k čekajícím. Odesílanou změnu (busy) už neupravuje. */
export function mergeOps(ops, op, busy = new Set()) {
  // Ztracená odpověď mohla znamenat úspěch. Řetěz A → B → C přehraj beze sloučení.
  if (op.before) return [...ops, op];
  const free = (o) => sameRow(o, op) && !o.before && !busy.has(o.key);
  const insert = ops.find((o) => free(o) && o.type === "insert");
  if (op.type === "delete") {
    const rest = ops.filter((o) => !free(o));
    return insert ? rest : [...rest, op];
  }
  const target = op.type === "tags"
    ? ops.find((o) => free(o) && o.type === "tags")
    : insert || ops.find((o) => free(o) && o.type === "update");
  if (!target || op.type === "insert") return [...ops, op];
  const payload = op.type === "tags"
    ? { prev: target.payload.prev, next: op.payload.next }
    : { ...target.payload, ...op.payload };
  return ops.map((o) => (o === target ? { ...o, payload, view: { ...o.view, ...op.view } } : o));
}

/**
 * Uloží změnu. Bez sítě ji nechá v zařízení a vrátí { queued: true }.
 * @param {{userId: string, workspaceId: string}} scope
 * @param {{table: string, type: "insert"|"update"|"delete"|"tags", id: string, payload: object, view: object}} change
 *   payload = co se odešle, view = co má být vidět na obrazovce
 * @param {() => Promise<any>} run zápis na server
 */
export async function saveOrQueue(scope, change, run) {
  if (!scope.userId || !scope.workspaceId) return run();
  const op = { ...change, key: uuid4(), at: Date.now() };
  const before = listOps(scope).filter((o) => sameRow(o, op));
  const running = before.map((o) => sending.get(o.key)).filter(Boolean);
  const stored = store(scope, [...listOps(scope), op]);
  const done = markSending(op.key);
  try {
    // Starší změna téže položky musí na server první.
    if (running.length) await Promise.all(running);
    if (stored && waitingOps(scope).some((o) => sameRow(o, op))) {
      store(scope, mergeOps(listOps(scope).filter((o) => o.key !== op.key), op, sending));
      return { queued: true };
    }
    const result = await run();
    remove(scope, op.key);
    return result;
  } catch (error) {
    recordSync(scope, op, error, stored && transient(error));
    if (stored && transient(error)) return { queued: true };
    remove(scope, op.key);
    throw error;
  } finally {
    done();
    notify();
  }
}

const REJECTED = new Set(["PT409", "P0002", "22023", "TASK_NOT_UPDATED", "QUICK_TODO_NOT_UPDATED", "42501", "22P02", "22001", "23502", "23503", "23514"]);

/** Odešle čekající změny popořadě. Volat jen s ověřeným přihlášením. */
export async function flushOutbox(scope, send) {
  let saved = 0;
  const dropped = [];
  const batch = waitingOps(scope).map((op) => op.key);
  for (const key of batch) {
    const op = waitingOps(scope).find((o) => o.key === key);
    if (!op) continue;
    const done = markSending(key);
    try {
      await send(op);
      saved += 1;
      remove(scope, key);
    } catch (error) {
      if (error?.code !== "23505") recordSync(scope, op, error, !REJECTED.has(error?.code));
      if (op.type === "insert" && error?.code === "23505") {
        saved += 1;
        remove(scope, key);
      } else if (REJECTED.has(error?.code)) {
        dropped.push({ op, error });
        remove(scope, key);
      } else {
        break;
      }
    } finally {
      done();
    }
  }
  if (batch.length) notify();
  return { saved, dropped, left: waitingOps(scope).length };
}

function overlay(rows, ops) {
  let next = rows;
  for (const op of ops) {
    if (op.type === "delete") next = next.filter((r) => r.id !== op.id);
    else if (next.some((r) => r.id === op.id)) next = next.map((r) => (r.id === op.id ? { ...r, ...op.view } : r));
    else if (op.type === "insert") next = [op.view, ...next];
  }
  return next;
}

/** Stažená data doplněná o změny, které na server teprve půjdou. */
export function withPending(scope, data) {
  const ops = listOps(scope);
  const fresh = listUnsavedTasks(scope.userId, scope.workspaceId).filter((t) => !data.tasks.some((row) => row.id === t.id));
  if (!ops.length && !fresh.length) return data;
  return {
    ...data,
    quickTodos: overlay(data.quickTodos, ops.filter((op) => op.table === "quick_todos")),
    tasks: overlay([...data.tasks, ...fresh], ops.filter((op) => op.table === "tasks")),
  };
}
