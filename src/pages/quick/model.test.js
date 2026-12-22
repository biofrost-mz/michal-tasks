import {describe,it,expect} from "vitest";
import {parseCapture,localDay,fold,preferenceKey,shortcut, groupByDue, captureSummary } from "./model.js";
describe("Rychlý zápis",()=>{
  it("rozpozná české termíny, prioritu a štítky po řádcích",()=>{
    const items=parseCapture("Zavolat Evě zítra #Studio #studio !!!\nZaplatit fakturu",{tags:[]},true,"2026-12-31");
    expect(items[0]).toMatchObject({text:"Zavolat Evě",dueDate:"2027-01-01",priority:"high",tags:["Studio"],rawText:"Zavolat Evě zítra #Studio #studio !!!"});
    expect(items[1].text).toBe("Zaplatit fakturu");
  });
  it("zachová původní text a nepřepisuje výslovný termín",()=>{
    expect(parseCapture("Dnes #studio !",{},false)[0].text).toBe("Dnes #studio !");
    expect(parseCapture("Dokončit dnes",{dueDate:"2027-01-04"},true)[0].text).toBe("Dokončit dnes");
  });
  it("zkratka nikdy nepřenese ID, datum nebo stav a účet i prostor jsou součástí klíče",()=>{
    expect(shortcut({id:"a",text:"A",done:true,dueDate:"2026-01-01"})).toEqual({text:"A",priority:null,description:null,tags:[]});
    expect(preferenceKey("a:b","c")).not.toBe(preferenceKey("a","b:c"));
    expect(fold("ŠTÍTEK")).toBe("stitek");
    expect(localDay(1,new Date(2026,11,31,12))).toBe("2027-01-01");
  });
});

describe("skupiny podle termínu", () => {
  const today = "2026-12-22";
  const item = (id, dueDate) => ({ id, dueDate });
  it("rozdělí položky a zachová pořadí uvnitř skupin", () => {
    const groups = groupByDue([item("a"), item("b", "2026-12-22"), item("c", "2026-12-20"), item("d", "2026-12-28"), item("e")], today);
    expect(groups.map(g => [g.key, g.items.map(i => i.id)])).toEqual([
      ["late", ["c"]], ["today", ["b"]], ["later", ["d"]], ["none", ["a", "e"]],
    ]);
  });
  it("prázdné skupiny vynechá", () => {
    expect(groupByDue([item("a")], today).map(g => g.key)).toEqual(["none"]);
    expect(groupByDue([], today)).toEqual([]);
  });
});
describe("souhrn zápisu", () => {
  const extras = { priority: null, dueDate: null, tags: [], description: null };
  it("u jedné položky ukáže, co se rozpoznalo z textu", () => {
    const text = "Koupit mléko dnes #nákup !!!";
    expect(captureSummary(parseCapture(text, extras, true, "2026-12-22"), extras)).toMatchObject({ dueDate: "2026-12-22", priority: "high", tags: ["nákup"] });
  });
  it("u více položek ukáže jen společné volby", () => {
    expect(captureSummary(parseCapture("Mléko dnes\nChléb", extras, true, "2026-12-22"), extras).dueDate).toBe(null);
  });
});
