import {describe,it,expect} from "vitest";
import {parseCapture,localDay,fold,preferenceKey,shortcut} from "./model.js";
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
