import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  upload: vi.fn(),
  remove: vi.fn(),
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
      delete: () => ({
        eq: mocks.dbDeleteEq,
      }),
    }),
  },
}));

import {
  MAX_ATTACHMENT_BYTES,
  deleteAttachmentDB,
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
      .toThrow("Tento typ souboru není z bezpečnostních důvodů povolen.");
    expect(() => validateAttachmentFile({ name: "icon.svg", size: 100, type: "image/svg+xml" }))
      .toThrow("Tento typ souboru není z bezpečnostních důvodů povolen.");
    expect(() => validateAttachmentFile({ name: "doc.txt", size: 100, type: "text/html; charset=utf-8" }))
      .toThrow("Tento typ souboru není z bezpečnostních důvodů povolen.");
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
});
