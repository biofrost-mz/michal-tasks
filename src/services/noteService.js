import { supabase } from "../supabase.js";

function hasOwn(obj, key) {
  return Object.prototype.hasOwnProperty.call(obj ?? {}, key);
}

export function normalizeNote(n) {
  return {
    id: n.id,
    title: n.title || "",
    content: n.content || "",
    primaryProjectId: n.primary_project_id || null,
    primaryTaskId: n.primary_task_id || null,
    extraProjectIds: n.extra_project_ids || [],
    extraTaskIds: n.extra_task_ids || [],
    pinned: !!n.pinned,
    status: n.status || "draft",
    icon: n.icon || null,
    archived: !!n.archived,
    tags: n.tags || [],
    workspaceId: n.workspace_id ?? null,
    createdAt: n.created_at ? new Date(n.created_at).getTime() : Date.now(),
    updatedAt: n.updated_at ? new Date(n.updated_at).getTime() : Date.now(),
    server: toServerText(n),
  };
}

// Text a verze poznámky tak, jak je zná server. `revision` je přesná hodnota
// updated_at (Date by ztratil mikrosekundy a porovnání by nikdy nesedělo).
function toServerText(row) {
  return { revision: row.updated_at ?? null, title: row.title || "", content: row.content || "" };
}

export function toNoteUpdatePayload(payload = {}) {
  const next = {};
  const directFields = ["title", "content", "pinned", "status", "icon", "archived", "tags"];

  directFields.forEach((field) => {
    if (hasOwn(payload, field) && payload[field] !== undefined) next[field] = payload[field];
  });

  const mappedFields = {
    primaryProjectId: "primary_project_id",
    primaryTaskId: "primary_task_id",
    extraProjectIds: "extra_project_ids",
    extraTaskIds: "extra_task_ids",
    updatedAt: "updated_at",
  };

  Object.entries(mappedFields).forEach(([from, to]) => {
    if (hasOwn(payload, from) && payload[from] !== undefined) next[to] = payload[from];
  });

  const dbFields = [
    "primary_project_id",
    "primary_task_id",
    "extra_project_ids",
    "extra_task_ids",
    "updated_at",
  ];

  dbFields.forEach((field) => {
    if (hasOwn(payload, field) && payload[field] !== undefined) next[field] = payload[field];
  });

  return next;
}

function buildNoteInsertPayload(note, userId, workspaceId) {
  return {
    id: note.id,
    owner: userId,
    workspace_id: workspaceId,
    created_by: userId,
    title: note.title ?? "",
    content: note.content ?? "",
    primary_project_id: note.primaryProjectId ?? null,
    primary_task_id: note.primaryTaskId ?? null,
    extra_project_ids: note.extraProjectIds?.length ? note.extraProjectIds : null,
    extra_task_ids: note.extraTaskIds?.length ? note.extraTaskIds : null,
    pinned: Boolean(note.pinned),
    status: note.status || "draft",
    icon: note.icon || null,
    archived: Boolean(note.archived),
    tags: note.tags?.length ? note.tags : null,
  };
}

export async function insertNote(note, userId, workspaceId) {
  if (!workspaceId) {
    const err = new Error("Chybí aktivní pracovní prostor pro uložení poznámky.");
    err.code = "MISSING_WORKSPACE";
    throw err;
  }
  const { data, error } = await supabase
    .from("notes")
    .insert(buildNoteInsertPayload(note, userId, workspaceId))
    .select("id, updated_at");
  if (error) throw error;
  if (!Array.isArray(data) || data.length === 0) {
    const err = new Error(`Poznámku (${note.id}) se nepodařilo vložit do databáze.`);
    err.code = "NOTE_NOT_INSERTED";
    throw err;
  }
  return data[0];
}

export async function upsertNoteDB(note, userId, workspaceId) {
  if (!workspaceId) {
    const err = new Error("Chybí aktivní pracovní prostor pro uložení poznámky.");
    err.code = "MISSING_WORKSPACE";
    throw err;
  }
  const { data, error } = await supabase
    .from("notes")
    .upsert(buildNoteInsertPayload(note, userId, workspaceId), { onConflict: "id" })
    .select("id, updated_at");
  if (error) throw error;
  if (!Array.isArray(data) || data.length === 0) {
    const err = new Error(`Poznámku (${note.id}) se nepodařilo uložit do databáze.`);
    err.code = "NOTE_NOT_UPDATED";
    throw err;
  }
  return data[0];
}

export async function updateNoteDB(id, payload) {
  const dbPayload = toNoteUpdatePayload(payload);
  const { data, error } = await supabase
    .from("notes")
    .update(dbPayload)
    .eq("id", id)
    .select("id");
  if (error) throw error;
  if (!Array.isArray(data) || data.length === 0) {
    const err = new Error(
      `Poznámka (${id}) nebyla v databázi aktualizována (řádek nebyl nalezen nebo chybí oprávnění).`
    );
    err.code = "NOTE_NOT_UPDATED";
    throw err;
  }
  return data[0];
}

const NOTE_TEXT_FIELDS = ["title", "content"];
const SERVER_TEXT_COLUMNS = "id, updated_at, title, content";
// Verze, která nikdy nesedí: před zápisem se musí načíst a porovnat aktuální text.
const STALE_PREFIX = "stale:";

/**
 * Uloží poznámku, jen pokud tím nepřepíše novější text z jiného zařízení.
 * `base` je text a verze, ze kterých úprava vyšla. Změny různých polí se sloučí;
 * když se na obou místech změnilo totéž pole, vyhodí NOTE_CONFLICT s textem ze serveru.
 * Vrací `server` (stav po uložení) a `base` pro navazující uložení ze stejného editoru.
 */
export async function saveNoteDB(id, payload, base) {
  if (!base?.revision) {
    const row = await updateNoteDB(id, payload);
    const server = row.updated_at ? toServerText(row) : null;
    return { server, base: server };
  }

  const patch = toNoteUpdatePayload(payload);
  const nextText = { title: base.title, content: base.content };
  NOTE_TEXT_FIELDS.forEach((field) => {
    if (!hasOwn(patch, field)) return;
    if (patch[field] === base[field]) delete patch[field];
    else nextText[field] = patch[field];
  });

  let revision = base.revision;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (!revision.startsWith(STALE_PREFIX)) {
      const { data, error } = await supabase
        .from("notes")
        .update(patch)
        .eq("id", id)
        .eq("updated_at", revision)
        .select(SERVER_TEXT_COLUMNS);
      if (error) throw error;
      if (data?.length) {
        const server = toServerText(data[0]);
        const same = NOTE_TEXT_FIELDS.every((field) => server[field] === nextText[field]);
        return { server, base: { ...nextText, revision: same ? server.revision : STALE_PREFIX + server.revision } };
      }
    }

    const { data: row, error } = await supabase.from("notes").select(SERVER_TEXT_COLUMNS).eq("id", id).maybeSingle();
    if (error) throw error;
    if (!row) break;
    const server = toServerText(row);
    const conflict = NOTE_TEXT_FIELDS.some((field) =>
      hasOwn(patch, field) && server[field] !== base[field] && server[field] !== patch[field]);
    if (conflict) {
      const err = new Error("Poznámka se mezitím změnila na jiném zařízení.");
      err.code = "NOTE_CONFLICT";
      err.server = server;
      throw err;
    }
    revision = server.revision;
  }

  const err = new Error(`Poznámka (${id}) nebyla v databázi aktualizována (řádek nebyl nalezen nebo chybí oprávnění).`);
  err.code = "NOTE_NOT_UPDATED";
  throw err;
}

export async function deleteNoteDB(id) {
  const { data, error } = await supabase
    .from("notes")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) throw error;
  if (!Array.isArray(data) || data.length === 0) {
    const err = new Error(
      `Poznámka (${id}) nebyla v databázi smazána (řádek nebyl nalezen nebo chybí oprávnění).`
    );
    err.code = "NOTE_NOT_DELETED";
    throw err;
  }
  return data[0];
}
