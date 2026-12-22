/**
 * Čím má editor po otevření poznámky začít: textem ze serveru, nebo konceptem
 * z tohoto zařízení. `base` je verze, ze které text vychází; `stale` znamená, že
 * se poznámka mezitím změnila jinde a o výsledku musí rozhodnout uživatel.
 */
export function startFromDraft(draft, note) {
  const server = note.server ?? null;
  const fresh = { draft: null, base: server, stale: false };
  if (!draft) return fresh;
  if (note.persisted === false) return { draft, base: server, stale: false };
  if (draft.title === (note.title || "") && draft.content === (note.content || "")) return fresh;
  if (draft.baseRevision) {
    if (draft.baseRevision === server?.revision) return { draft, base: server, stale: false };
    // Původní text už neznáme, proto se každý rozdíl oproti serveru bere jako střet.
    return { draft, base: { revision: draft.baseRevision, title: null, content: null }, stale: true };
  }
  return draft.updatedAt >= (note.updatedAt || 0) ? { draft, base: server, stale: false } : fresh;
}
