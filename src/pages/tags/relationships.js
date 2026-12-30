import {meaningHistory} from "../../insights/vectorIndex.js";
import {learned,frequent as repeatedChoice} from "../../insights/learning.js";
import { foldTag } from "../../context/tagStudio.js";
import {projectBrief} from "../projects/projectBrief.js";
import { postponements } from "../plan/scheduleAdvice.js";

const key = value => foldTag(value || "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const mentions = (text, name) => name.length >= 3 && (" " + text + " ").includes(" " + name + " ");
const names = entry => [entry.name, ...entry.aliases].map(key);

// Limit partial name matches to people after communication verbs.
function personalMention(entry, recipients) {
  if (entry.kind !== "person") return false;
  const first = key(entry.name).split(" ")[0];
  if (first.length < 3) return false;
  const stem = first.replace(/ek$/, "k");
  const variants = first.endsWith("a")
    ? [first, first.slice(0,-1)+"e", first.slice(0,-1)+"u", first.replace(/ka$/, "ce")]
    : [first, stem+"ovi", stem+"u", stem+"i", stem+"e"];
  return variants.some(name => recipients.has(name));
}
const active = t => t.status !== "deleted" && t.status !== "done";

export function contactHints(entries, index, form) {
  if (!index) return [];
  const text = key([form.title, form.waitingFor, form.description].join(" "));
  const recipients = new Set(Array.from(key(form.title).matchAll(/\b(?:zavolat|volat|zavolej|napsat|napis|poslat|posli|pripomenout|kontaktovat|oslovit) (\w+)/g), m => m[1]));
  const personal=learned(index,form.title||"");
  const meaning=meaningHistory(index,form.title,form.projectId);
  const selected = new Set(form.tagIds);
  return entries.flatMap(entry => {
    const direct = names(entry).some(name => mentions(text,name)) || personalMention(entry, recipients);
    const linked = new Set(entry.tasks);
    const history = index.rows.map(r => r.task).filter(t => linked.has(t.id));
    const relevant = history.filter(t => !form.projectId || t.projectId === form.projectId);
    const similar = relevant.filter(t => t.tagIds?.some(id => selected.has(id)));
    const repeated=repeatedChoice(personal.map(t=>linked.has(t.id)&&entry.id));
    const semantic=repeatedChoice(meaning.map(r=>linked.has(r.task.id)&&entry.id));
    if (!direct && !repeated && !semantic && !(form.projectId && similar.length >= 2)) return [];
    const sample = similar.length >= 2 ? similar : semantic?meaning.filter(r=>linked.has(r.task.id)).map(r=>r.task):relevant;
    const frequent = count => count >= 2 && count / sample.length >= 0.6;
    const project = !form.projectId && index.projects.find(p =>
      frequent(sample.filter(t => t.projectId === p.id).length));
    const tags = index.tags.filter(tag => !selected.has(tag.id) && !names(entry).includes(key(tag.name))
      && frequent(sample.filter(t => t.tagIds?.includes(tag.id)).length)).slice(0,2);
    return [{entry, repeated,semantic, direct, project, tags, count: sample.length}];
  }).sort((a,b) => Number(b.direct)-Number(a.direct) || b.count-a.count).slice(0,3);
}

export function waitingGroups(tasks, entries) {
  const groups = new Map();
  for (const t of tasks.filter(t => t.status === "waiting")) {
    const linked = entries.filter(e => e.tasks.includes(t.id));
    const text = key(t.waitingFor);
    const matches = linked.filter(e => names(e).some(n => mentions(text,n)));
    const who = matches.length ? matches : !text && linked.length === 1 ? linked : [];
    const label = who.length ? who.map(e=>e.name).join(", ") : t.waitingFor?.trim() || "Bez upřesnění";
    const id = who.length ? who.map(e=>e.id).join("/") : "text:"+key(label);
    if (!groups.has(id)) groups.set(id,{id,label,contacts:who,tasks:[]});
    groups.get(id).tasks.push(t);
  }
  return [...groups.values()].sort((a,b)=>b.tasks.length-a.tasks.length);
}

export function projectRisks(projects, tasks, events, today, graph) {
  const moves = postponements(events);
  return projects.filter(p=>p.status==="active").flatMap(project=>{
    const {reasons,late,stale,last}=projectBrief(project,tasks,today,moves,graph)
    return reasons.length ? [{project,reasons,late,stale,last}] : [];
  }).sort((a,b)=>b.late-a.late || b.reasons.length-a.reasons.length);
}

export function duplicateTasks(tasks) {
  const seen = new Map(), pairs = [];
  for (const t of tasks) {
    if (!active(t) || t.recurrence || key(t.title).length<5) continue;
    const id = JSON.stringify([t.projectId || "", key(t.title)]);
    if (seen.has(id)) pairs.push([seen.get(id),t]);
    else seen.set(id,t);
  }
  return pairs;
}
