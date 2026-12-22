import { getNoteProjectIds, getNoteTaskIds } from "../../services/noteRelationsService.js";
export const notesPilot = import.meta.env.VITE_NOTES_PILOT === "true" || (import.meta.env.DEV && import.meta.env.VITE_NOTES_PILOT !== "false" && new URLSearchParams(globalThis.location?.search).get("notes") !== "0");
export const foldNote = value => String(value ?? "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
export function plainNote(html) {
  return String(html || "").replace(/<script[\s\S]*?<\/script>/gi," ").replace(/<style[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ").replace(/&nbsp;/g," ").replace(/\s+/g," ").trim();
}
export const notesKey=(user,space)=>`zentero.notes.v1:${encodeURIComponent(user||"local")}:${encodeURIComponent(space||"local")}`;
export const noteDefaults={layout:"grid",titlePosition:"inline",recent:[],review:{},links:{},covers:{},priorities:{},templates:[],versions:{}};
export function readNotePrefs(key) {
  try {
    const value=JSON.parse(localStorage.getItem(key));
    const record = key => value?.[key] && typeof value[key] === "object" && !Array.isArray(value[key]) ? value[key] : {};
    return {layout:value?.layout==="list"?"list":"grid",titlePosition:value?.titlePosition==="below"?"below":"inline",recent:Array.isArray(value?.recent)?value.recent.filter(x=>typeof x==="string"):[],review:record("review"),links:record("links"),covers:record("covers"),priorities:record("priorities"),versions:record("versions"),templates:Array.isArray(value?.templates)?value.templates.filter(t=>typeof t?.id==="string"&&typeof t.label==="string"):[]};
  } catch {return noteDefaults;}
}
export function relatedNotes(note, notes, manual=[]) {
  if(!note)return [];
  const projects=getNoteProjectIds(note), tasks=getNoteTaskIds(note), tags=new Set((note.tags||[]).map(foldNote));
  return notes.filter(n=>n.id!==note.id&&!n.archived&&n.status!=="deleted").map(n=>{
    const reasons=[];
    if(manual.includes(n.id))reasons.push("Ručně propojeno");
    if(getNoteProjectIds(n).some(id=>projects.includes(id)))reasons.push("Společný projekt");
    if(getNoteTaskIds(n).some(id=>tasks.includes(id)))reasons.push("Společný úkol");
    if((n.tags||[]).some(tag=>tags.has(foldNote(tag))))reasons.push("Společný štítek");
    return {note:n,reasons};
  }).filter(r=>r.reasons.length).sort((a,b)=>b.reasons.length-a.reasons.length);
}
export function cleanTemplateHtml(html, outline = false) {
  const doc = new DOMParser().parseFromString(html || "", "text/html");
  if (outline) for(const node of [...doc.body.children]) if (!/^H[1-4]$/.test(node.tagName)) node.remove();
  for(const input of doc.body.querySelectorAll('input[type="checkbox"]')) {input.checked=false;input.removeAttribute("checked");input.closest('[data-type="todo"]')?.classList.remove("done");}
  for(const link of doc.body.querySelectorAll('[data-noteid]')) link.removeAttribute("data-noteid");
  return doc.body.innerHTML;
}
export function noteDay(base=new Date()) {return [base.getFullYear(),base.getMonth()+1,base.getDate()].map(n=>String(n).padStart(2,"0")).join("-");}

export function checklistItems(html) {
  const doc = new DOMParser().parseFromString(html || "", "text/html");
  return [...doc.body.querySelectorAll('[data-type="todo"] input[type="checkbox"]')].map((input,index)=>({index,checked:input.checked,text:input.closest('[data-type="todo"]').textContent.trim()}));
}
export function toggleChecklistItem(html,index,checked) {
  const doc = new DOMParser().parseFromString(html || "", "text/html");
  const item=doc.body.querySelectorAll('[data-type="todo"] input[type="checkbox"]')[index];
  if(!item)return null;
  item.checked=checked;item.toggleAttribute("checked",checked);item.closest('[data-type="todo"]').classList.toggle("done",checked);
  return doc.body.innerHTML;
}

export function noteWordCount(html) {
  const txt = plainNote(html);
  if (!txt) return 0;
  return txt.split(/\s+/).filter(Boolean).length;
}
export const noteShortDate = value => value ? `${Number(value.slice(8, 10))}. ${Number(value.slice(5, 7))}.` : "";
export const wordsLabel = count => `${count} ${count === 1 ? "slovo" : count > 1 && count < 5 ? "slova" : "slov"}`;
