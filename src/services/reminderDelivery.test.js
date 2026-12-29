import { expect, it, vi } from "vitest";
import { deliver } from "../../supabase/functions/_shared/delivery.ts";

function fixture() {
  const claimed = new Set();
  const result = () => ({ error: null });
  const db = { from: () => ({
    upsert: rows => ({ select: () => {
      const data = rows.filter(r => !claimed.has(r.delivery_key));
      data.forEach(r => claimed.add(r.delivery_key));
      return { data };
    } }),
    update: () => ({ in: () => ({ is: result }) }),
    delete: () => ({ in: (_, keys) => ({ is: () => { keys.forEach(k => claimed.delete(k)); return result(); } }) }),
  }) };
  return (ids, send) => deliver(db, ids, id => id, send);
}

it("překrývající se dávky odešlou každou připomínku jednou", async () => {
  const run = fixture();
  const send = vi.fn(async () => true);
  await Promise.all([run(["a","b"],send), run(["b","c"],send)]);
  expect(send.mock.calls.flat(2)).toEqual(["a","b","c"]);
  expect(await run(["a"],send)).toEqual([]);
});

it("odmítnutou zprávu lze opakovat, při nejasném výsledku zůstane rezervace", async () => {
  const run = fixture();
  await run(["a"],async () => false);
  expect(await run(["a"],async () => true)).toEqual(["a"]);
  const log = vi.spyOn(console,"error").mockImplementation(() => {});
  try {
    await run(["b"],async () => { throw new Error("timeout"); });
    expect(await run(["b"],async () => true)).toEqual([]);
  } finally { log.mockRestore(); }
});
