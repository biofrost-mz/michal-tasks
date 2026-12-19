import { describe, expect, it } from "vitest";
import { naturalDateLabel, parseNaturalDate, parseSmartTaskInput } from "./naturalDate.js";
import { startOfToday } from "../utils.js";
import { formatDateKey } from "../locale.js";

function keyForOffset(days) {
  const d = startOfToday();
  d.setDate(d.getDate() + days);
  return formatDateKey(d);
}

describe("naturalDateLabel", () => {
  it("popisuje relativní termíny bez posunu o den", () => {
    expect(naturalDateLabel(keyForOffset(0))).toBe("dnes");
    expect(naturalDateLabel(keyForOffset(1))).toBe("zítra");
    expect(naturalDateLabel(keyForOffset(2))).toBe("pozítří");
  });

  it("vzdálenější a minulá data popisuje dnem v týdnu a datem", () => {
    const DAYS_CS = ["Ne", "Po", "Út", "St", "Čt", "Pá", "So"];
    for (const offset of [-1, 5]) {
      const d = startOfToday();
      d.setDate(d.getDate() + offset);
      expect(naturalDateLabel(formatDateKey(d))).toBe(
        `${DAYS_CS[d.getDay()]} ${d.getDate()}. ${d.getMonth() + 1}.`,
      );
    }
  });

  it("prázdný vstup vrací prázdný řetězec", () => {
    expect(naturalDateLabel("")).toBe("");
  });

  it("popisek sedí s datem z parseNaturalDate", () => {
    expect(naturalDateLabel(parseNaturalDate("dneska").date)).toBe("dnes");
    expect(naturalDateLabel(parseNaturalDate("zitra").date)).toBe("zítra");
  });
});

describe("parseNaturalDate", () => {
  it("parsuje česká relativní data a vyčistí text", () => {
    const res = parseNaturalDate("Zavolat účetní zítra ráno");
    expect(res.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(res.cleaned).toBe("Zavolat účetní ráno");
  });

  it("parsuje číselné české datum 15.12.", () => {
    const res = parseNaturalDate("Odevzdat faktury 15.12.");
    expect(res.date).toMatch(/^\d{4}-12-15$/);
    expect(res.cleaned).toBe("Odevzdat faktury");
  });

  it("ignoruje neplatné datum 31.2.", () => {
    const res = parseNaturalDate("Schůzka 31.2.");
    expect(res.date).toBeNull();
  });
});

describe("parseSmartTaskInput", () => {
  const projects = [
    { id: "p1", name: "Finance", status: "active" },
    { id: "p2", name: "Osobní život", status: "active" },
  ];
  const tags = [
    { id: "t1", name: "dph" },
    { id: "t2", name: "Úřady" },
  ];

  it("extrahuje datum, čas připomínky, prioritu, projekt i tagy", () => {
    const parsed = parseSmartTaskInput(
      "Zítra v 10:30 zavolat účetní !vysoka @fin #dph #urady",
      { projects, tags },
    );

    expect(parsed.title).toBe("zavolat účetní");
    expect(parsed.dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(parsed.remindLabel).toBe("10:30");
    expect(parsed.remindAt).toMatch(/T/);
    expect(parsed.priority).toBe("high");
    expect(parsed.projectId).toBe("p1");
    expect(parsed.projectName).toBe("Finance");
    expect(parsed.tagIds).toEqual(["t1", "t2"]);
    expect(parsed.tagNames).toEqual(["dph", "Úřady"]);
  });

  it("zachová běžný vykřičník na konci věty v názvu úkolu", () => {
    const parsed = parseSmartTaskInput("Nezapomenout koupit kávu!", { projects, tags });
    expect(parsed.priority).toBeNull();
    expect(parsed.title).toBe("Nezapomenout koupit kávu!");
  });

  it("neodstraní neznámé #tagy nebo @zmínky", () => {
    const parsed = parseSmartTaskInput("Zkontrolovat #neexistuje @nikdo", { projects, tags });
    expect(parsed.tagIds).toEqual([]);
    expect(parsed.projectId).toBeNull();
    expect(parsed.title).toBe("Zkontrolovat #neexistuje @nikdo");
  });
});
