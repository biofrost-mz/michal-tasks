import { describe, expect, it } from "vitest";
import { splitDump } from "./dump.mjs";

const dump = ["\\restrict abc", "-- Name: a; Type: TABLE", "CREATE TABLE a (x text);", "-- Data for Name: a; Type: TABLE DATA",
  "COPY public.a (x) FROM stdin;", "-- Name: tohle je text úkolu", "druhý\\nřádek", "\\.", "-- Name: i; Type: INDEX", "CREATE INDEX i ON a (x);"].join("\n");

describe("rozdělení zálohy", () => {
  it("oddělí strukturu od dat a text úkolu nezamění za hlavičku", () => {
    const parts = splitDump(dump);
    expect(parts.map((p) => p.table ?? "sql")).toEqual(["sql", "public.a", "sql"]);
    expect(parts[1]).toMatchObject({ copy: "COPY public.a (x)", rows: 2, data: "-- Name: tohle je text úkolu\ndruhý\\nřádek\n" });
  });
  it("prázdná tabulka má nula řádků", () => {
    expect(splitDump("COPY public.b (x) FROM stdin;\n\\.\n")[0].rows).toBe(0);
  });
  it("useknutou zálohu odmítne", () => {
    expect(() => splitDump("COPY public.b (x) FROM stdin;\n1\n")).toThrow(/useknutá/);
  });
});
