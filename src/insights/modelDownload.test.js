import { expect, test, vi } from "vitest";
import { readModelFile } from "./modelDownload.js";

test("skládá více částí souboru a ukazuje počet načtených bajtů", async () => {
  const report = vi.fn();
  const response = new Response(
    new ReadableStream({
      start(stream) {
        stream.enqueue(Uint8Array.of(1, 2));
        stream.enqueue(Uint8Array.of(3));
        stream.close();
      },
    }),
  );
  expect(await readModelFile(response, 3, report)).toEqual(
    Uint8Array.of(1, 2, 3),
  );
  expect(report.mock.calls).toEqual([[2], [3]]);
});

test.each([
  [503, 3, "Download failed"],
  [200, 2, "Oversized file"],
  [200, 4, "Incomplete file"],
])("odmítne vadný soubor %i / %i", async (status, size, message) => {
  const response = new Response(Uint8Array.of(1, 2, 3), { status });
  await expect(readModelFile(response, size, vi.fn())).rejects.toThrow(message);
});
