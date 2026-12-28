// Store only model outputs and opaque fingerprints. A cache entry can never
// introduce a result: every lookup starts from a currently permitted item.
async function fingerprint(text) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return Array.from(new Uint8Array(digest), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(Error("blocked"));
  });
}
async function database() {
  const open = indexedDB.open("zentero-minilm-v1", 1);
  open.onupgradeneeded = () => open.result.createObjectStore("vectors");
  return request(open);
}
export async function cachedVectors(
  items,
  scope,
  encode,
  progress,
  open = database,
) {
  const vectors = [];
  let db, namespace, saved;
  if (scope)
    try {
      namespace = await fingerprint(
        JSON.stringify(["MiniLM-2c4055b-96-v1", scope]),
      );
      db = await open();
      saved = await request(
        db.transaction("vectors").objectStore("vectors").get(namespace),
      );
    } catch {
      /* Cache is optional in private browsing. */
    }
  const prior = saved instanceof Map ? saved : new Map();
  const next = new Map();
  try {
    for (const text of items) {
      const key = db ? await fingerprint(text) : null;
      const cached = key && (next.get(key) || prior.get(key));
      const vector =
        cached instanceof Float32Array &&
        cached.length === 384 &&
        cached.every(Number.isFinite)
          ? cached
          : await encode(text);
      vectors.push(vector);
      if (key && next.size < 3000) next.set(key, vector);
      if (vectors.length % 10 === 0 && vectors.length < items.length)
        progress(Math.floor((100 * vectors.length) / items.length));
    }
    if (db)
      try {
        const write = db.transaction("vectors", "readwrite");
        await request(write.objectStore("vectors").put(next, namespace));
      } catch {
        /* A full disk must not block search. */
      }
    return vectors;
  } finally {
    db?.close();
  }
}
