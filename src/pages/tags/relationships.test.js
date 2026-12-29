import { expect, it } from "vitest";
import { contactHints, duplicateTasks, projectRisks, waitingGroups } from "./relationships.js";
import { agenda } from "./directory.js";

it("nabídne u skloňovaného jména oba lidi, ale ne stejnojmennou firmu", () => {
  const people = ["Petr Novák","Petr Černý","Petr Studio"].map((name,i) =>
    ({id:String(i), name, kind:i===2?"company":"person", aliases:[], tasks:[]}));
  const index = { rows:[], projects:[], tags:[] };
  const hints = contactHints(people,index,{title:"Zavolat Petrovi zítra dopoledne"});
  expect(hints.map(h=>h.entry.name)).toEqual(["Petr Novák","Petr Černý"]);
  expect(contactHints(people,index,{title:"Zavolat Petrovičovi"})).toEqual([]);
});

const contact = {id:"c",name:"Forma",aliases:["Formou"],tasks:["1","2"]};
const tasks = ["1","2"].map((id,i)=>({id,title:"Upravit web",projectId:"p",tagIds:["t"],status:i?"done":"waiting",updatedAt:Date.parse("2026-03-01")}));
const projects = [{id:"p",name:"Web",status:"active"}];

it("využívá otevřené i hotové vazby, vyžaduje celé jméno nebo opakovanou kombinaci",()=>{
  const index={rows:tasks.map(task=>({task})),projects,tags:[{id:"t",name:"Vývoj"}]};
  expect(contactHints([contact],index,{title:"Formátování"})).toEqual([]);
  expect(contactHints([contact],index,{title:"Jednat s Formou"})[0]).toMatchObject({project:projects[0],tags:index.tags});
  expect(contactHints([contact],index,{projectId:"p",tagIds:["t"]})[0].direct).toBe(false);
  expect(contactHints([{...contact,tasks:["1"]}],index,{projectId:"p",tagIds:["t"]})).toEqual([]);
});

it("nespojí čekání na jinou osobu s připojenou firmou",()=>{
  const groups=waitingGroups([{...tasks[0],waitingFor:"David"},tasks[1]],[contact]);
  expect(groups).toHaveLength(1);
  expect(groups[0].contacts).toEqual([]);
  expect(groups[0].label).toBe("David");
});

it("bere v úvahu pouze skutečné odklady a rozlišuje aktivní a uzavřené projekty",()=>{
  const event={field:"dates",item:"1",old_value:{date:"2026-02-01"},new_value:{date:"2026-02-02"}};
  const risks=projectRisks(projects,tasks,[event,event],"2026-03-15");
  expect(risks[0].reasons.join(" ")).toMatch(/odloženo.*Bez změny.*čekají/);
  expect(projectRisks(projects,[tasks[1]],[],"2026-03-15")).toEqual([]);
});

it("nespojuje duplicity napříč projekty ani opakované a dokončené úkoly",()=>{
  const a=tasks[0];
  expect(duplicateTasks([...tasks,{...a,id:"3",projectId:"b"},{...a,id:"4",recurrence:"weekly"},{...a,id:"5",title:"Upravit WEB!"}]).map(pair=>pair[1].id)).toEqual(["5"]);
});

it("podklady obsahují otázky a jen změny propojených úkolů",()=>{
  const ctx={selected:tasks,active:[tasks[0]],projects,linkedNotes:[{title:"Zápis",content:"<p>Kdy začneme?</p>"}]};
  const result=agenda(contact,ctx,[],[{task_id:"2",new_value:"done",occurred_at:"2026-03-15"},{task_id:"foreign",new_value:"todo"}]);
  expect(result).toContain("Kdy začneme?");
  expect(result).toContain("Hotovo");
  expect(result).not.toContain("K řešení");
});
