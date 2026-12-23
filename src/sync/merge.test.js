import { describe, expect, it } from "vitest";
import { merge3, same } from "./merge.js";

describe("merge3", () => {
  it("změny různých položek přežijí obě", () => {
    expect(merge3({ a: 1, b: 1 }, { a: 2, b: 1 }, { a: 1, b: 3 })).toEqual({ a: 2, b: 3 });
  });
  it("u téže položky platí změna z tohoto zařízení", () => {
    expect(merge3({ a: 1 }, { a: 2 }, { a: 3 })).toEqual({ a: 2 });
  });
  it("smazání se přenese, ale nesmaže novější úpravu", () => {
    expect(merge3({ a: 1, b: 1 }, { b: 1 }, { a: 1, b: 1 })).toEqual({ b: 1 });
    expect(merge3({ a: 1, b: 1 }, { a: 1, b: 1 }, { b: 1 })).toEqual({ b: 1 });
    expect(merge3({ a: 1 }, {}, { a: 2 })).toEqual({ a: 2 });
  });
  it("vnořené záznamy a seznamy s id se slučují po položkách", () => {
    const t = (id, label = id) => ({ id, label });
    expect(merge3(
      { templates: [t("1"), t("2")], covers: { x: { color: 1 } } },
      { templates: [t("1", "můj"), t("2"), t("3")], covers: { x: { color: 1 }, y: { color: 2 } } },
      { templates: [t("1"), t("4")], covers: { x: { color: 5 } } },
    )).toEqual({ templates: [t("1", "můj"), t("4"), t("3")], covers: { x: { color: 5 }, y: { color: 2 } } });
  });
  it("první setkání: platí databáze, místní položky navíc zůstanou", () => {
    expect(merge3(undefined, { layout: "grid", templates: [{ id: "tel" }] }, { layout: "list", templates: [{ id: "mac" }] }))
      .toEqual({ layout: "list", templates: [{ id: "mac" }, { id: "tel" }] });
  });
  it("obyčejný seznam se bere celý", () => {
    expect(merge3({ days: [1, 2] }, { days: [1] }, { days: [1, 2] })).toEqual({ days: [1] });
  });
  it("nekopíruje __proto__", () => {
    merge3({}, JSON.parse('{"__proto__":{"zle":1}}'), {});
    expect({}.zle).toBeUndefined();
  });
  it("porovnání nezávisí na pořadí klíčů", () => {
    expect(same({ a: 1, b: { c: 1, d: 2 } }, { b: { d: 2, c: 1 }, a: 1 })).toBe(true);
    expect(same([1, 2], [2, 1])).toBe(false);
  });
});
