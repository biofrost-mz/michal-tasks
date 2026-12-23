// Tichá obnova smí nahradit data na obrazovce jen tehdy, když se během stahování
// nic nezměnilo: neběžel zápis z této aplikace a nepřišla změna z jiného zařízení.
let version = 0;
let writing = 0;

export function markDataChange() {
  version += 1;
}

export function activityMark() {
  return version;
}

export function isQuietSince(mark) {
  return writing === 0 && version === mark;
}

/** Obalí fetch pro Supabase a sleduje rozběhnuté zápisy do databáze. */
export function trackWrites(fetchImpl) {
  return async (input, init) => {
    const method = (init?.method || input?.method || "GET").toUpperCase();
    const url = String(input?.url || input);
    // Osobní nastavení s úkoly nesouvisí, jeho odeslání nesmí zahodit stahovaná data.
    if (method === "GET" || method === "HEAD" || !url.includes("/rest/v1/") || url.includes("/rest/v1/user_preferences")) {
      return fetchImpl(input, init);
    }
    writing += 1;
    version += 1;
    try {
      return await fetchImpl(input, init);
    } finally {
      writing -= 1;
      version += 1;
    }
  };
}

/** Položkám beze změny ponechá původní objekt, aby se zbytečně nepřekreslovaly. */
export function reuseUnchanged(previous, next) {
  const byId = new Map(previous.map((item) => [item.id, item]));
  return next.map((item) => {
    const old = byId.get(item.id);
    return old && JSON.stringify(old) === JSON.stringify(item) ? old : item;
  });
}

/** Po obnově zachová poznámky s textem, který server ještě nemá. */
export function keepUnsavedNotes(local, fetched) {
  const unsaved = local.filter((n) => n.persisted === false || n.hasUnsavedContent);
  const ids = new Set(unsaved.map((n) => n.id));
  return [...unsaved, ...fetched.filter((n) => !ids.has(n.id))];
}
