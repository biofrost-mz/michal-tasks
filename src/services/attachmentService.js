import { supabase } from "../supabase.js";

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export const BLOCKED_EXTENSIONS = new Set([
  "html", "htm", "svg", "js", "mjs", "cjs",
  "exe", "bat", "cmd", "sh", "php", "jsp", "asp", "aspx",
]);

export const BLOCKED_MIME_TYPES = new Set([
  "text/html",
  "image/svg+xml",
  "application/javascript",
  "text/javascript",
  "application/x-msdownload",
]);

export function validateAttachmentFile(file) {
  if (!file || !Number.isFinite(file.size) || file.size <= 0) {
    throw new Error("Soubor je prázdný.");
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new Error(`Soubor je příliš velký (max ${MAX_ATTACHMENT_BYTES / (1024 * 1024)} MB).`);
  }

  const name = typeof file.name === "string" ? file.name : "";
  const rawExt = name.includes(".") ? name.split(".").pop() || "" : "";
  const ext = rawExt.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12) || "bin";
  const mime = typeof file.type === "string" ? file.type.split(";")[0].trim().toLowerCase() : "";

  if (BLOCKED_EXTENSIONS.has(ext) || (mime && BLOCKED_MIME_TYPES.has(mime))) {
    throw new Error("Tenhle typ souboru z bezpečnostních důvodů nejde nahrát.");
  }

  return { ext };
}

export async function uploadFile(file, userId) {
  const { ext } = validateAttachmentFile(file);
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
  const { error } = await supabase.storage.from("attachments").upload(path, file, {
    contentType: file.type || "application/octet-stream",
    upsert: false,
  });
  if (error) throw error;
  return path;
}

export async function insertAttachmentDB(att, userId, workspaceId) {
  const { error } = await supabase.from("attachments").insert({
    id: att.id,
    owner: userId,
    workspace_id: workspaceId,
    task_id: att.taskId,
    project_id: att.projectId,
    note_id: att.noteId,
    name: att.name,
    size: att.size,
    mime_type: att.mimeType,
    storage_path: att.storagePath,
  });
  if (error) {
    // Roll back the uploaded file without masking the original DB error
    try {
      const { error: rollbackError } = await supabase.storage.from("attachments").remove([att.storagePath]);
      if (rollbackError) {
        console.warn("insertAttachmentDB rollback failed:", att.storagePath, rollbackError);
      }
    } catch (rollbackError) {
      console.warn("insertAttachmentDB rollback threw:", att.storagePath, rollbackError);
    }
    throw error;
  }
}

export async function deleteAttachmentDB(att) {
  const { error } = await supabase.from("attachments").delete().eq("id", att.id);
  if (error) throw error;
  const { error: storageError } = await supabase.storage.from("attachments").remove([att.storagePath]);
  if (storageError) {
    console.warn("deleteAttachmentDB storage cleanup failed:", att.storagePath, storageError);
  }
}
