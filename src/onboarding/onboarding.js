// První spuštění (etapa 7): kdy ukázat průvodce a kartu První kroky.
// Čisté funkce; stav „dokončeno“ patří uživateli (DB onboarded_at + klíč s userId),
// ne prohlížeči, aby druhý účet ve stejném prohlížeči průvodce neztratil.
// Bez importu workspaceService: ten táhne klienta Supabase a test by bez .env spadl.
import { derivePromotedTaskId } from "../services/quickTodoPromoteService.js";

// Stejný výpočet jako sid() ve workspaceService.js (deterministické UUID ukázkových řádků).
const sid = (workspaceId, key) => derivePromotedTaskId(`seed:${key}`, workspaceId);

export const GETTING_STARTED_DAYS = 14;
export const onboardingKey = (userId) => `mt3:onboarding_done:${userId}`;
export const dismissedKey = (userId) => `mt3:getting_started_dismissed:${userId}`;

const SEED_KEYS = ["seed-proj-test", "seed-task-test"];

/** Je to ukázkový řádek, který aplikace sama založila do prázdného prostoru? */
export function isSeedRow(id, workspaceId) {
  if (!id || !workspaceId) return false;
  return SEED_KEYS.some((key) => sid(workspaceId, key) === id);
}

/** Lokální záznam o dokončení: ISO čas, nebo starší hodnota "1" (= dávno). */
export function localOnboardedAt(value) {
  if (!value) return null;
  return /^\d{4}-\d{2}-\d{2}T/.test(value) ? value : "1970-01-01T00:00:00.000Z";
}

/** Průvodce jen když víme jistě, že uživatel ještě nezačal (chyba načtení profilu = neukazovat). */
export function shouldShowWizard({ ready, onboarding }) {
  return Boolean(ready && onboarding?.known && !onboarding.at);
}

export function gettingStartedItems({ tasks = [], projects = [], notes = [], aiTried = false, workspaceId }) {
  const own = (list) => list.some((row) => row && row.status !== "deleted" && !isSeedRow(row.id, workspaceId));
  return [
    { id: "task", text: "Přidat vlastní úkol", done: own(tasks), actionLabel: "Přidat úkol", page: "tasks" },
    { id: "project", text: "Založit projekt", done: own(projects), actionLabel: "Založit", page: "projects" },
    { id: "note", text: "Napsat poznámku", done: notes.some((n) => n && n.status !== "deleted"), actionLabel: "Napsat", page: "notes" },
    { id: "ai", text: "Nechat si navrhnout plán dne", done: aiTried, actionLabel: "Vyzkoušet", page: "dashboard", ai: true },
  ];
}

/** Karta jen novým uživatelům (14 dní od dokončení průvodce), dokud ji nezavřou. */
export function shouldShowGettingStarted({ onboardedAt, dismissed, now = Date.now() }) {
  if (dismissed || !onboardedAt) return false;
  const at = Date.parse(onboardedAt);
  if (!Number.isFinite(at)) return false;
  return now - at < GETTING_STARTED_DAYS * 86_400_000;
}
