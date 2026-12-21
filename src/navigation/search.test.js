import { describe, expect, it, vi } from "vitest";
import { collectItems, countByKind, fold, ilikePattern, matchRange, parseQuery, searchItems } from "./search.js";
import { clearRecent, liveRecent, memoryKey, pushRecent, readMemory, toggleSaved } from "./searchMemory.js";

vi.mock("../supabase.js", () => ({ supabase: {} }));
const { searchAllSpaces } = await import("../services/searchService.js");

const data = {
  tasks: [
    { id: "t1", title: "Odeslat nabídku Žirafa", status: "todo", projectId: "p1", tags: ["g1"] },
    { id: "t2", title: "Zavolat účetní", status: "done", collaborators: ["Petra"] },
    { id: "t3", title: "Smazaný úkol nabídka", status: "deleted" },
  ],
  projects: [{ id: "p1", name: "Web Forma", status: "active" }],
  notes: [{ id: "n1", title: "Porada", content: "<p>Nabídka pro <b>klienta</b></p>", status: "draft" }],
  tags: [{ id: "g1", name: "Klient" }],
  quickTodos: [{ id: "q1", text: "Koupit mléko", done: false }, { id: "q2", text: "Hotová věc", done: true }],
  members: [{ userId: "u2", displayName: "Petra Nová", email: "petra@example.invalid" }],
};
const items = collectItems(data, "ws-a");

describe("search", () => {
  it("fold drží délku a maže diakritiku", () => {
    expect(fold("Žluťoučký")).toBe("zlutoucky");
    expect(fold("Žluťoučký").length).toBe("Žluťoučký".length);
  });

  it("prefixy přebijí rozsah", () => {
    expect(parseQuery("> tmav", "all")).toEqual({ kind: "command", q: "tmav" });
    expect(parseQuery("@pet", "task")).toEqual({ kind: "person", q: "pet" });
    expect(parseQuery("#web", "all")).toEqual({ kind: "project", q: "web" });
    expect(parseQuery("  Nabídka  ", "note")).toEqual({ kind: "note", q: "nabidka" });
  });

  it("smazané a hotové položky Rychlého seznamu se nehledají", () => {
    expect(items.find((x) => x.id === "t3")).toBeUndefined();
    expect(items.find((x) => x.id === "q2")).toBeUndefined();
    expect(items.every((x) => x.workspaceId === "ws-a")).toBe(true);
  });

  it("najde bez diakritiky, řadí podle shody a hotové níž", () => {
    const { groups } = searchItems("nabid", "all", items);
    const tasks = groups.find((g) => g.kind === "task");
    expect(tasks.items.map((x) => x.id)).toEqual(["t1"]);
    expect(groups.find((g) => g.kind === "note").items[0].id).toBe("n1");
    const z = searchItems("zavolat", "task", items).groups[0].items[0];
    expect(z.id).toBe("t2");
    expect(z.score).toBeLessThan(100);
  });

  it("hledá i ve štítcích (tagIds i tags), popisu a spolupracovnících úkolu", () => {
    expect(searchItems("klient", "task", items).groups[0].items.map((x) => x.id)).toContain("t1");
    expect(searchItems("petra", "task", items).groups[0].items.map((x) => x.id)).toEqual(["t2"]);
    const extraData = collectItems({
      tasks: [{ id: "tx", title: "Obecné zadání", description: "<p>Důležitý <b>banner</b> pro web</p>", status: "todo", tagIds: ["g2"] }],
      tags: [{ id: "g2", name: "Elischka", color: "#F97316" }],
      projects: [{ id: "p2", name: "Cestovka", status: "active", color: "#00783D", icon: "compass" }],
      members: [{ userId: "u1", displayName: "Michal Zich", email: "michal@example.invalid", isSelf: true }],
    }, "ws-z");
    expect(searchItems("elischka", "task", extraData).groups[0].items.map((x) => x.id)).toEqual(["tx"]);
    expect(searchItems("banner", "task", extraData).groups[0].items.map((x) => x.id)).toEqual(["tx"]);
    expect(extraData.find((x) => x.kind === "tag")?.color).toBe("#F97316");
    expect(extraData.find((x) => x.kind === "project")).toMatchObject({ color: "#00783D", icon: "compass" });
    expect(extraData.find((x) => x.kind === "person")).toMatchObject({ isSelf: true, meta: "Ty · michal@example.invalid" });
  });

  it("countByKind vrací počty shod podle typu nebo null pro prázdný dotaz", () => {
    expect(countByKind("", items)).toBeNull();
    const counts = countByKind("nabid", items, { commands: [{ kind: "command", id: "c1", title: "Nová nabídka" }] });
    expect(counts).toMatchObject({ all: 3, task: 1, note: 1, command: 1, project: 0 });
  });

  it("prázdný dotaz v rozsahu Vše nic nevrací, v rozsahu vrátí vše", () => {
    expect(searchItems("", "all", items).groups).toEqual([]);
    expect(searchItems("", "quick", items).groups[0].items.map((x) => x.id)).toEqual(["q1"]);
  });

  it("příkazy jen s > nebo v rozsahu Vše", () => {
    const commands = [{ kind: "command", id: "c1", title: "Tmavý režim" }];
    expect(searchItems("> tmav", "all", items, { commands }).groups[0].items[0].id).toBe("c1");
    expect(searchItems("tmav", "task", items, { commands }).groups).toEqual([]);
  });

  it("zvýraznění najde shodu v originálním textu", () => {
    expect(matchRange("Odeslat nabídku", "nabid")).toEqual(["Odeslat ", "nabíd", "ku"]);
    expect(matchRange("Odeslat", "xyz")).toBeNull();
  });

  it("ILIKE vzor escapuje zástupné znaky", () => {
    expect(ilikePattern("a")).toBeNull();
    expect(ilikePattern("50%_off\\")).toBe("%50\\%\\_off\\\\%");
    expect(ilikePattern("a*b")).toBe("%a b%");
  });
});

describe("searchMemory", () => {
  const store = () => {
    const m = new Map();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), m };
  };

  it("klíč patří účtu i prostoru", () => {
    expect(memoryKey("u1", "ws-a")).toBe("zentero-navigation-v1:u1:ws-a");
    expect(memoryKey(null, "ws-a")).toBeNull();
  });

  it("nedávné se nepřelévají mezi prostory ani účty", () => {
    const s = store();
    pushRecent("u1", "ws-a", { kind: "task", id: "t1", title: "A" }, s);
    expect(readMemory("u1", "ws-a", s).recent).toHaveLength(1);
    expect(readMemory("u1", "ws-b", s).recent).toEqual([]);
    expect(readMemory("u2", "ws-a", s).recent).toEqual([]);
  });

  it("deduplikuje, omezí délku, maže a ukládá dotazy", () => {
    const s = store();
    for (let i = 0; i < 12; i += 1) pushRecent("u1", "ws", { kind: "task", id: `t${i}`, title: `T${i}` }, s);
    pushRecent("u1", "ws", { kind: "task", id: "t5", title: "T5" }, s);
    const m = readMemory("u1", "ws", s);
    expect(m.recent).toHaveLength(8);
    expect(m.recent[0].id).toBe("t5");
    expect(m.recent.filter((r) => r.id === "t5")).toHaveLength(1);
    expect(clearRecent("u1", "ws", s).recent).toEqual([]);
    expect(toggleSaved("u1", "ws", " faktury ", s).saved).toEqual(["faktury"]);
    expect(toggleSaved("u1", "ws", "faktury", s).saved).toEqual([]);
  });

  it("poškozená data neshodí paletu a nedávné mizí se smazanou položkou", () => {
    const s = store();
    s.setItem(memoryKey("u1", "ws"), "{nonsense");
    expect(readMemory("u1", "ws", s)).toEqual({ recent: [], saved: [] });
    s.setItem(memoryKey("u1", "ws"), JSON.stringify({ recent: [{ kind: "task", id: "t1", title: "A" }, { bad: 1 }] }));
    const { recent } = readMemory("u1", "ws", s);
    expect(recent).toHaveLength(1);
    expect(liveRecent(recent, [])).toEqual([]);
    expect(liveRecent(recent, items)).toHaveLength(1);
  });
});

describe("searchAllSpaces", () => {
  const client = (rowsByTable, calls = []) => ({
    from(table) {
      const q = { table, filters: [] };
      calls.push(q);
      const chain = {
        select: () => chain,
        in: (c, v) => { q.filters.push(["in", c, v]); return chain; },
        neq: (c, v) => { q.filters.push(["neq", c, v]); return chain; },
        ilike: (c, v) => { q.filters.push(["ilike", c, v]); return chain; },
        limit: async () => ({ data: rowsByTable[table] || [], error: null }),
      };
      return chain;
    },
  });

  it("bez dotazu nebo prostorů se na server neptá", async () => {
    const calls = [];
    expect(await searchAllSpaces("a", ["ws-a"], { client: client({}, calls) })).toEqual([]);
    expect(await searchAllSpaces("nabídka", [], { client: client({}, calls) })).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("omezí dotaz na členské prostory a zahodí cizí řádky", async () => {
    const calls = [];
    const rows = {
      tasks: [
        { id: "t1", title: "Nabídka", status: "todo", workspace_id: "ws-a" },
        { id: "tx", title: "Cizí nabídka", status: "todo", workspace_id: "ws-cizi" },
        { id: "td", title: "Smazaná nabídka", status: "deleted", workspace_id: "ws-a" },
      ],
      projects: [{ id: "p1", name: "Nabídky", status: "archived", workspace_id: "ws-b" }],
    };
    const out = await searchAllSpaces("nabídka", ["ws-a", "ws-b"], { client: client(rows, calls) });
    expect(out.map((x) => x.id)).toEqual(["t1", "p1"]);
    expect(out[1]).toMatchObject({ kind: "project", workspaceId: "ws-b", meta: "archiv" });
    for (const c of calls) {
      expect(c.filters).toContainEqual(["in", "workspace_id", ["ws-a", "ws-b"]]);
      expect(c.filters).toContainEqual(["neq", "status", "deleted"]);
    }
  });

  it("chybu serveru propustí, aby ji paleta ukázala", async () => {
    const bad = { from: () => ({ select() { return this; }, in() { return this; }, neq() { return this; }, ilike() { return this; }, limit: async () => ({ data: null, error: new Error("RLS") }) }) };
    await expect(searchAllSpaces("nabídka", ["ws-a"], { client: bad })).rejects.toThrow("RLS");
  });
});
