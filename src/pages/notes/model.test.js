// @vitest-environment jsdom
import {describe,it,expect} from "vitest";
import {cleanTemplateHtml,relatedNotes,notesKey,readNotePrefs,checklistItems,toggleChecklistItem} from "./model.js";
describe("Poznámky a šablony",()=>{
  it("šablona nepřenáší zaškrtnutí a identifikátory vazby",()=>{
    const html=cleanTemplateHtml('<h2>Osnova</h2><div data-type="todo" class="done"><input type="checkbox" checked><span>Krok</span></div><a data-noteid="n1">Odkaz</a>');
    expect(html).toContain("Krok");expect(html).not.toContain("checked");expect(html).not.toContain("class=\"done\"");expect(html).not.toContain("data-noteid");
    expect(cleanTemplateHtml('<h2>Osnova</h2><p>Text</p>',true)).toBe('<h2>Osnova</h2>');
  });
  it("souvislosti používají sdílené projektové a úkolové vazby i ruční odkaz",()=>{
    const original={id:"a",primaryProjectId:"p",tags:["Práce"]};
    const rows=relatedNotes(original,[original,{id:"b",extraProjectIds:["p"]},{id:"c",tags:["prace"]},{id:"d"},{id:"e",archived:true,primaryProjectId:"p"}],["d"]);
    expect(rows.map(r=>r.note.id)).toEqual(["b","c","d"]);
    expect(rows[2].reasons).toEqual(["Ručně propojeno"]);
  });
  it("dokončí přesně jeden kontrolní bod v obsahu",()=>{const html='<div data-type="todo"><input type="checkbox"><span>První</span></div><div data-type="todo"><input type="checkbox"><span>Druhý</span></div>';const next=toggleChecklistItem(html,1,true);expect(checklistItems(next)).toEqual([{index:0,text:"První",checked:false},{index:1,text:"Druhý",checked:true}]);});
  it("lokální šablony jsou izolované uživatelem a prostorem",()=>{
    const a=notesKey("a","space"),b=notesKey("b","space");localStorage.setItem(a,JSON.stringify({templates:[{id:"1",label:"První"}]}));expect(readNotePrefs(a).templates).toHaveLength(1);expect(readNotePrefs(b).templates).toEqual([]);localStorage.removeItem(a);
  });
});
