import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  upload: vi.fn(),
  remove: vi.fn(),
  insert: vi.fn(),
  dbDeleteEq: vi.fn(),
}));

vi.mock("../supabase.js", () => ({
  supabase: {
    storage: {
      from: () => ({
        upload: mocks.upload,
        remove: mocks.remove,
      }),
    },
    from: () => ({
      insert: mocks.insert,
      delete: () => ({
        eq: mocks.dbDeleteEq,
      }),
    }),
  },
}));

import {
  BLOCKED_EXTENSIONS,
  BLOCKED_MIME_TYPES,
  MAX_ATTACHMENT_BYTES,
  deleteAttachmentDB,
  insertAttachmentDB,
  uploadFile,
  validateAttachmentFile,
} from "./attachmentService.js";

describe("attachmentService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("povolí bezpečný soubor a sanitizuje příponu", () => {
    const result = validateAttachmentFile({
      name: "Smlouva (finální).PDF",
      size: 1024,
      type: "application/pdf",
    });
    expect(result).toEqual({ ext: "pdf" });

    const weirdExt = validateAttachmentFile({
      name: "archive.ta!r$1",
      size: 512,
      type: "application/octet-stream",
    });
    expect(weirdExt).toEqual({ ext: "tar1" });
  });

  it("povolí soubor přesně na sdíleném limitu", () => {
    expect(validateAttachmentFile({ name: "limit.pdf", size: MAX_ATTACHMENT_BYTES, type: "application/pdf" }))
      .toEqual({ ext: "pdf" });
  });

  it("odmítne prázdný soubor a soubor nad 10 MB", () => {
    expect(() => validateAttachmentFile({ name: "a.txt", size: 0, type: "text/plain" }))
      .toThrow("Soubor je prázdný.");
    expect(() => validateAttachmentFile({ name: "big.zip", size: MAX_ATTACHMENT_BYTES + 1, type: "application/zip" }))
      .toThrow("Soubor je příliš velký (max 10 MB).");
  });

  it("odmítne nebezpečné typy a přípony (.html, .svg, text/html)", () => {
    expect(() => validateAttachmentFile({ name: "payload.html", size: 100, type: "text/plain" }))
      .toThrow("Tenhle typ souboru z bezpečnostních důvodů nejde nahrát.");
    expect(() => validateAttachmentFile({ name: "icon.svg", size: 100, type: "image/svg+xml" }))
      .toThrow("Tenhle typ souboru z bezpečnostních důvodů nejde nahrát.");
    expect(() => validateAttachmentFile({ name: "doc.txt", size: 100, type: "text/html; charset=utf-8" }))
      .toThrow("Tenhle typ souboru z bezpečnostních důvodů nejde nahrát.");
  });

  it("uploadFile nahraje soubor s bezpečnou příponou a contentType", async () => {
    mocks.upload.mockResolvedValueOnce({ error: null });
    const file = { name: "screen.PNG", size: 2048, type: "image/png" };
    const path = await uploadFile(file, "user-1");

    expect(path).toMatch(/^user-1\/\d+-[a-z0-9]+\.png$/);
    expect(mocks.upload).toHaveBeenCalledWith(path, file, {
      contentType: "image/png",
      upsert: false,
    });
  });

  it("deleteAttachmentDB nesmaže soubor ze Storage pokud selže DB delete", async () => {
    mocks.dbDeleteEq.mockResolvedValueOnce({ error: { message: "RLS denied" } });

    await expect(deleteAttachmentDB({ id: "att-1", storagePath: "user-1/test.pdf" }))
      .rejects.toEqual({ message: "RLS denied" });
    expect(mocks.remove).not.toHaveBeenCalled();

    mocks.dbDeleteEq.mockResolvedValueOnce({ error: null });
    mocks.remove.mockResolvedValueOnce({ error: null });
    await deleteAttachmentDB({ id: "att-1", storagePath: "user-1/test.pdf" });
    expect(mocks.remove).toHaveBeenCalledWith(["user-1/test.pdf"]);
  });

  it("validateAttachmentFile odmítne null, NaN, zápornou velikost a ošetří chybějící/dlouhou příponu", () => {
    expect(() => validateAttachmentFile(null)).toThrow("Soubor je prázdný.");
    expect(() => validateAttachmentFile({ name: "a.txt", size: NaN })).toThrow("Soubor je prázdný.");
    expect(() => validateAttachmentFile({ name: "a.txt", size: -5 })).toThrow("Soubor je prázdný.");

    expect(validateAttachmentFile({ name: "README", size: 12, type: "" })).toEqual({ ext: "bin" });
    expect(validateAttachmentFile({ name: "file.!!!", size: 12 })).toEqual({ ext: "bin" });
    expect(validateAttachmentFile({ name: "file.abcdefghijklmnop", size: 12 })).toEqual({ ext: "abcdefghijkl" });
    expect(validateAttachmentFile({ name: 123, size: 12 })).toEqual({ ext: "bin" });
  });

  it("validateAttachmentFile blokuje všechny nebezpečné přípony a MIME typy", () => {
    for (const ext of BLOCKED_EXTENSIONS) {
      expect(() => validateAttachmentFile({ name: `evil.${ext}`, size: 10, type: "application/octet-stream" }))
        .toThrow("Tenhle typ souboru z bezpečnostních důvodů nejde nahrát.");
    }
    for (const mime of BLOCKED_MIME_TYPES) {
      expect(() => validateAttachmentFile({ name: "safe.bin", size: 10, type: `${mime}; charset=utf-8` }))
        .toThrow("Tenhle typ souboru z bezpečnostních důvodů nejde nahrát.");
    }
  });

  it("uploadFile použije fallback contentType a propaguje chybu ze Storage", async () => {
    mocks.upload.mockResolvedValueOnce({ error: { message: "quota exceeded" } });
    const file = { name: "data.dat", size: 100 };

    await expect(uploadFile(file, "user-2")).rejects.toEqual({ message: "quota exceeded" });
    expect(mocks.upload).toHaveBeenCalledWith(
      expect.stringMatching(/^user-2\/\d+-[a-z0-9]+\.dat$/),
      file,
      { contentType: "application/octet-stream", upsert: false },
    );
  });

  it("insertAttachmentDB vloží metadata a při chybě DB smaže nahraný soubor (rollback)", async () => {
    const att = {
      id: "att-10",
      taskId: "task-1",
      projectId: "proj-1",
      noteId: null,
      name: "report.pdf",
      size: 2048,
      mimeType: "application/pdf",
      storagePath: "user-1/report.pdf",
    };

    mocks.insert.mockResolvedValueOnce({ error: null });
    await insertAttachmentDB(att, "user-1", "ws-1");
    expect(mocks.insert).toHaveBeenCalledWith({
      id: "att-10",
      owner: "user-1",
      workspace_id: "ws-1",
      task_id: "task-1",
      project_id: "proj-1",
      note_id: null,
      name: "report.pdf",
      size: 2048,
      mime_type: "application/pdf",
      storage_path: "user-1/report.pdf",
    });
    expect(mocks.remove).not.toHaveBeenCalled();

    const dbErr = { code: "42501", message: "RLS insert denied" };
    mocks.insert.mockResolvedValueOnce({ error: dbErr });
    mocks.remove.mockResolvedValueOnce({ error: null });

    await expect(insertAttachmentDB(att, "user-1", "ws-1")).rejects.toEqual(dbErr);
    expect(mocks.remove).toHaveBeenCalledWith(["user-1/report.pdf"]);

    // Rollback throw nesmí přebít původní DB chybu
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    mocks.insert.mockResolvedValueOnce({ error: dbErr });
    mocks.remove.mockRejectedValueOnce(new Error("storage unavailable"));
    await expect(insertAttachmentDB(att, "user-1", "ws-1")).rejects.toEqual(dbErr);
    expect(warnSpy).toHaveBeenCalled();

    // Rollback { error } nesmí přebít původní DB chybu
    warnSpy.mockClear();
    mocks.insert.mockResolvedValueOnce({ error: dbErr });
    mocks.remove.mockResolvedValueOnce({ error: { message: "remove failed" } });
    await expect(insertAttachmentDB(att, "user-1", "ws-1")).rejects.toEqual(dbErr);
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });

  it("deleteAttachmentDB zaloguje chybu ze Storage, pokud DB delete už proběhl", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    mocks.dbDeleteEq.mockResolvedValueOnce({ error: null });
    mocks.remove.mockResolvedValueOnce({ error: { message: "storage remove failed" } });

    await expect(deleteAttachmentDB({ id: "att-2", storagePath: "user-1/orphan.pdf" }))
      .resolves.toBeUndefined();
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});
