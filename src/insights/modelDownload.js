// Fixed sizes belong to the pinned model revision. Reject incomplete or oversized files
// before verification, and avoid holding a second full copy of the model in memory.
export async function readModelFile(response, size, report) {
  if (!response.ok || !response.body) throw Error("Download failed");
  const reader = response.body.getReader();
  const bytes = new Uint8Array(size);
  let offset = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.length > size) {
        await reader.cancel();
        throw Error("Oversized file");
      }
      bytes.set(value, offset);
      offset += value.length;
      report(offset);
    }
  } finally {
    reader.releaseLock();
  }
  if (offset !== size) throw Error("Incomplete file");
  return bytes;
}
