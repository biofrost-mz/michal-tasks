// Storage adapter: optional window.storage -> localStorage
// Storage can be unavailable in private/sandboxed browser contexts.
export async function readSettings(key) {
  try {
    const raw =
      typeof window !== "undefined" && window.storage?.get
        ? (await window.storage.get(key))?.value
        : localStorage.getItem(key);
    return { ok: true, value: raw == null ? null : JSON.parse(raw) };
  } catch (error) {
    return { ok: false, error };
  }
}

export async function writeSettings(key, settings) {
  try {
    const value = JSON.stringify(settings);
    if (typeof window !== "undefined" && window.storage?.set) {
      await window.storage.set(key, value);
    } else {
      localStorage.setItem(key, value);
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error };
  }
}
