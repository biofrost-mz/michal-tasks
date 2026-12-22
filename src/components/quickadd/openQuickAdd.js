// Otevře Nový úkol. Když okno ještě není připojené (stránka se teprve načítá),
// požadavek krátce počká a QuickAdd si ho po připojení vyzvedne.
const WAIT_MS = 10000;
let waitingSince = 0;

export function openQuickAdd() {
  const handled = !window.dispatchEvent(new CustomEvent("openQuickAddModal", { cancelable: true }));
  waitingSince = handled ? 0 : Date.now();
}

export function takeWaitingQuickAdd() {
  const waiting = waitingSince > 0 && Date.now() - waitingSince < WAIT_MS;
  waitingSince = 0;
  return waiting;
}

// Okno patří Přehledu a Úkolům, odjinud se nejdřív přejde na Přehled.
export function openNewTask(setPage, page) {
  if (page === "dashboard" || page === "tasks") { openQuickAdd(); return; }
  setPage("dashboard");
  window.setTimeout(openQuickAdd, 180);
}
