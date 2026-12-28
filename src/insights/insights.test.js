import { describe, it, expect, vi } from "vitest";
import { taskGraph } from "./graph.js";
import { meetingItems } from "./meeting.js";
import { naturalSearch } from "./query.js";
import { frequent, learned } from "./learning.js";
import { collectItems } from "../navigation/search.js";
import { contactHints } from "../pages/tags/relationships.js";

const projects = [{ id: "p", status: "active", name: "Web" }];
const tasks = ["Otestovat formulář", "Publikovat web", "Audit SEO"].map(
  (title, i) => ({
    title,
    id: String(i),
    projectId: "p",
    status: ["waiting", "todo", "done"][i],
    updatedAt: "2026-01-02T00:00:00Z",
  }),
);
const entries = [
  {
    id: "firma",
    name: "Elischka",
    aliases: ["Elischky", "Elischce"],
    tasks: ["0", "2"],
    notes: [],
  },
];
const app = {
  tasks,
  projects,
  notes: [
    {
      id: "n",
      title: "Formuláře",
      content: "Formulář",
      updatedAt: "2026-01-03T00:00:00Z",
    },
  ],
};
const items = collectItems(app, "s");
function query(text) {
  return naturalSearch(
    text,
    "all",
    items,
    app,
    entries,
    "2026-02-01",
  ).groups.flatMap((g) => g.items.map((t) => t.id));
}
describe("Kontext", () => {
  it("odblokuje po posledním předchůdci a znovu zablokuje při otevření", () => {
    const edges = ["0", "2"].map((prerequisite_id) => ({
      task_id: "1",
      prerequisite_id,
    }));
    expect(taskGraph(tasks, edges).blocked.has("1")).toBe(true);
    expect(
      taskGraph(
        tasks.map((t) => (t.id === "0" ? { ...t, status: "done" } : t)),
        edges,
      ).ready.has("1"),
    ).toBe(true);
    expect(taskGraph(tasks, edges).excluded("0").has("1")).toBe(true);
  });
  it("nenabízí nepřímý cyklus", () => {
    const graph = taskGraph(tasks, [
      { task_id: "1", prerequisite_id: "0" },
      { task_id: "2", prerequisite_id: "1" },
    ]);
    expect(graph.excluded("0").has("2")).toBe(true);
  });
  it("použije vazbu z adresáře a rozpozná stav", () => {
    expect(query("Na co čekám od Elischky?")).toEqual(["0"]);
    expect(query("Najdi dokončené úkoly týkající se SEO")).toEqual(["2"]);
    expect(query("Které projekty se dlouho neposunuly?")).toEqual(["p"]);
    expect(query("Co jsme naposledy řešili kolem formulářů?")).toEqual([
      "n",
      "0",
    ]);
  });
  it("běžné hledání a příkazy zůstanou beze změny", () => {
    for (const text of ["SEO", ">Najdi úkoly", "#Web"])
      expect(naturalSearch(text, "all", items, app, entries)).toBeNull();
  });
  it("zápis rozdělí na kontrolovatelné změny", () => {
    const text =
      "Hotovo: Publikovat web\nČekám na Elischku – Otestovat formulář\nElischka: kontakt@example.invalid\nÚkol: Připravit nabídku\nOtestovat formulář – potřeba Safari";
    expect(meetingItems(text, tasks, entries, "p").map((x) => x.kind)).toEqual([
      "done",
      "waiting",
      "email",
      "new",
      "phase",
    ]);
  });
  it("nepotvrzuje nejednoznačné ani záporné dokončení", () => {
    expect(
      meetingItems("Publikovat web není hotovo", tasks, entries, "p")[0].kind,
    ).toBe("phase");
    expect(
      meetingItems(
        "Hotovo: Publikovat web",
        [...tasks, { ...tasks[1], id: "4" }],
        entries,
        "p",
      ),
    ).toEqual([]);
  });
  it("našeptávání čte opravy ze současných úkolů a ignoruje smazané", () => {
    const index = {
      rows: tasks.map((task) => ({ task: { ...task, title: "Fix SEO" } })),
      projects,
      tags: [],
      choices: ["0", "2", "missing"].map((task) => ({ task })),
    };
    const matches = learned(index, "FIX SEO");
    expect(matches).toHaveLength(2);
    expect(frequent(matches.map((t) => t.projectId))).toBe("p");
    expect(contactHints(entries, index, { title: "fix seo" })[0].entry.id).toBe(
      "firma",
    );
    expect(learned(index, "seo")).toEqual([]);
  });
});

it("paměť voleb oddělí účty i prostory a neukládá samotné názvy", async () => {
  const { readChoices, rememberChoice } = await import("./learning.js");
  const db = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key) => db.get(key),
    setItem: (k, v) => db.set(k, v),
  });
  try {
    rememberChoice("u", "w", "1", "Soukromá nabídka");
    expect(readChoices("u", "w")).toEqual([{ task: "1" }]);
    expect(readChoices("x", "w")).toEqual([]);
    expect(readChoices("u", "x")).toEqual([]);
  } finally {
    vi.unstubAllGlobals();
  }
});
