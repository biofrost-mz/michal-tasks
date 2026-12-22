// Okamžitý start a start bez internetu. Zařízení si pamatuje poslední načtený stav
// jednoho prostoru (IndexedDB) a při otevření ho hned ukáže; čerstvá data se dotáhnou
// na pozadí. Odhlášení kopii smaže. Zdrojem pravdy zůstává server.
import { isNetworkError } from "../services/errorMessageService.js";

const VERSION = 1;
const DB = "zentero-start";
const STORE = "snapshots";

/* ── Přihlášení ── */

/** Přihlášení uložené klientem Supabase, bez čekání na síť. */
export function storedSession(auth) {
  try {
    const value = JSON.parse(localStorage.getItem(auth?.storageKey) || "null");
    return value?.user?.id && value.refresh_token ? value : null;
  } catch {
    return null;
  }
}

export function isRetryableAuthError(error) {
  return error?.name === "AuthRetryableFetchError" || isNetworkError(error);
}

/** Ověří přihlášení. Když jen nejde síť, platí dál to uložené (invalid = klíč server odmítl). */
export async function settleSession(auth) {
  let result;
  try {
    result = await auth.getSession();
  } catch (error) {
    result = { data: null, error };
  }
  const { data, error } = result;
  if (!error) return { session: data?.session ?? null, invalid: false };
  return isRetryableAuthError(error) ? { session: storedSession(auth), invalid: false } : { session: null, invalid: true };
}

/** Před stažením dat: bez platného klíče by databáze vrátila prázdno místo chyby. */
export async function requireSession(auth, userId) {
  const { data, error } = await auth.getSession();
  if (error) throw error;
  if (data?.session?.user?.id !== userId) throw new Error("Přihlášení se nepodařilo ověřit.");
}

/* ── Poslední stav ── */

export function buildSnapshot({ userId, workspaceId, savedAt, onboardedAt, workspaces, members, projects, deletedProjects, tasks, deletedTasks, tags, notes, deletedNotes, attachments, quickTodos }) {
  const savedNotes = [...notes, ...deletedNotes].filter((n) => n.persisted !== false).map((n) => {
    const copy = { ...n };
    delete copy.hasUnsavedContent;
    delete copy.saveError;
    return copy;
  });
  return {
    version: VERSION, userId, workspaceId, savedAt, onboardedAt: onboardedAt ?? null, workspaces, members,
    data: { projects: [...projects, ...deletedProjects], tasks: [...tasks, ...deletedTasks], tags, notes: savedNotes, attachments, quickTodos },
  };
}

export function usableSnapshot(snapshot, userId, lastWorkspaceId) {
  if (snapshot?.version !== VERSION || snapshot.userId !== userId || !snapshot.workspaceId || !snapshot.data) return null;
  return lastWorkspaceId && lastWorkspaceId !== snapshot.workspaceId ? null : snapshot;
}

function open() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("blocked"));
  });
}

async function run(mode, action) {
  if (typeof indexedDB === "undefined") return { ok: false };
  let db;
  try {
    db = await open();
    const value = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
    return { ok: true, value };
  } catch (error) {
    // Plné nebo zakázané úložiště: aplikace funguje dál, jen se načítá ze serveru.
    console.warn("offline start:", error?.message || error);
    return { ok: false };
  } finally {
    db?.close();
  }
}

// iOS umí při probuzení IndexedDB zaseknout; start na ni nesmí čekat.
const orTimeout = (promise, ms) => Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve({ ok: false }), ms))]);

export async function readSnapshot(userId) {
  const { value } = await orTimeout(run("readonly", (store) => store.get(userId)), 1500);
  let last = null;
  try { last = localStorage.getItem("lastWorkspaceId"); } catch { /* omezený prohlížeč */ }
  return usableSnapshot(value, userId, last);
}

/** Uložené přihlášení, ale jen když k němu zařízení má i co ukázat. */
export async function quickSession(auth) {
  const session = storedSession(auth);
  return session && (await readSnapshot(session.user.id)) ? session : null;
}

export async function writeSnapshot(snapshot) {
  return (await run("readwrite", (store) => store.put(snapshot, snapshot.userId))).ok;
}

export async function clearSnapshots() {
  return (await orTimeout(run("readwrite", (store) => store.clear()), 1500)).ok;
}
