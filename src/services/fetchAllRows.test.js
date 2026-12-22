import { describe, expect, it, vi } from "vitest";
import { fetchAllRows, fetchInBatches } from "./fetchAllRows.js";

const table = (rows, log = []) => () => {
  const chain = {
    order: (column) => { log.push(column); return chain; },
    range: async (from, to) => { log.push([from, to]); return { data: rows.slice(from, to + 1), error: null }; },
  };
  return chain;
};
const rows = (n) => Array.from({ length: n }, (_, i) => ({ id: `r${i}` }));

describe("načítání po stránkách", () => {
  it("malý seznam načte jedním dotazem s jednoznačným pořadím", async () => {
    const log = [];
    expect(await fetchAllRows(table(rows(3), log))).toHaveLength(3);
    expect(log).toEqual(["id", [0, 999]]);
  });
  it("načte i řádky nad tisíc", async () => {
    const all = await fetchAllRows(table(rows(2300)));
    expect(all).toHaveLength(2300);
    expect(all.at(-1).id).toBe("r2299");
  });
  it("řádek posunutý mezi stránkami nezdvojí", async () => {
    let page = 0;
    const query = () => ({ order() { return this; }, range: async () => ({ data: page++ ? [{ id: "r999" }, { id: "x" }] : rows(1000), error: null }) });
    expect((await fetchAllRows(query)).map((r) => r.id).slice(-2)).toEqual(["r999", "x"]);
  });
  it("chybu kterékoli stránky předá dál, neúplný seznam nevrátí", async () => {
    let page = 0;
    const query = () => ({ order() { return this; }, range: async () => (page++ ? { data: null, error: { message: "off" } } : { data: rows(1000), error: null }) });
    await expect(fetchAllRows(query)).rejects.toEqual({ message: "off" });
  });
  it("dlouhý seznam ID rozdělí do dávek", async () => {
    const run = vi.fn(async (ids) => ids.map((id) => ({ id })));
    expect(await fetchInBatches(rows(250).map((r) => r.id), run)).toHaveLength(250);
    expect(run.mock.calls.map(([ids]) => ids.length)).toEqual([100, 100, 50]);
    expect(await fetchInBatches([], run)).toEqual([]);
  });
});
