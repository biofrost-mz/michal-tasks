// Stav vstupu do aplikace (etapa 7). Čistá funkce: z fáze startu, chyby,
// připojení a uplynulé doby určí, co má startovací obrazovka ukázat.

export const SHOW_STATUS_MS = 600;   // rychlý start: jen logo, žádný text
export const SLOW_MS = 4000;         // pak „trvá déle než obvykle“
export const STUCK_MS = 12000;       // pak i tlačítko pro nové načtení

/**
 * @param {object} p
 * @param {"auth"|"data"|"done"} p.phase  auth = ověřuji přihlášení, data = načítám prostor
 * @param {string|null} p.loadError
 * @param {boolean} p.hasWorkspace         prostor a data jsou načtené
 * @param {boolean} p.online
 * @param {number} p.elapsed               ms od začátku aktuálního pokusu
 */
export function bootView({ phase, loadError = null, hasWorkspace = false, online = true, elapsed = 0 }) {
  if (phase === "done") {
    if (hasWorkspace) return { kind: "ready" };
    if (!online) {
      return {
        kind: "offline",
        title: "Jsi offline",
        text: "V tomto zařízení zatím nejsou načtená žádná data. Až se připojíš k internetu, načtou se samy.",
        action: "retry",
      };
    }
    return {
      kind: "error",
      title: "Data se nepodařilo načíst",
      text: "Přihlášení proběhlo, ale tvůj prostor se nenačetl. Dokud se nenačte, nic se neupravuje.",
      detail: loadError ? String(loadError).slice(0, 160) : null,
      action: "retry",
    };
  }

  const auth = phase === "auth";
  const view = {
    kind: "loading",
    phase,
    label: auth ? "Ověřuji přihlášení…" : "Načítám tvůj prostor…",
    showStatus: elapsed >= SHOW_STATUS_MS,
    slow: elapsed >= SLOW_MS,
    stuck: elapsed >= STUCK_MS,
    text: null,
    action: null,
  };
  if (!online) {
    view.showStatus = true;
    view.text = auth
      ? "Bez připojení. Uložené přihlášení ověřím, jakmile se připojíš."
      : "Bez připojení. Data se načtou, jakmile se připojíš.";
  } else if (view.slow) {
    view.text = auth
      ? "Ověření přihlášení trvá déle než obvykle. Zkontroluj připojení."
      : "Načítání dat trvá déle než obvykle.";
  }
  if (view.stuck) view.action = "reload";
  return view;
}
