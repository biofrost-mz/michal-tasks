export const extra = `
window.inserts=[]
window.requests=[]
const space=data["ws-a"]
space.notes=[{id:"n1",title:"Zápis z konzultace",content:"<b>Ukázat nejlepší realizace.</b>",primary_project_id:"p1",workspace_id:"ws-a"},{id:"n2",title:"Jiný projekt",workspace_id:"ws-a"}]
space.tasks.push({...space.tasks[0],id:"t3",title:"Doladit mobilní verzi",status:"doing",estimate_minutes:45})
space.project_chats=[{id:"m1",role:"user",content:"Jak pokračujeme?",workspace_id:"ws-a",project_id:"p1"},{id:"m2",role:"user",content:"Mimo prostor",workspace_id:"ws-b",project_id:"p1"}]
const original=supabase.from
supabase.from=(table)=>new Proxy(original(table),{get(target,key){if(key==="insert")return row=>{window.inserts.push({table,row});return {error:null,select:()=>({data:[row],error:null})}};return target[key]}})
supabase.functions={invoke:async(name,{body})=>{
 window.requests.push({name,body})
 if(window.failChat)return {error:{status:429}}
 return {data:{reply:["### Co udělat jako první","Dokonči **Doladit mobilní verzi** a pak se vrať k úkolu Odeslat nabídku. Podrobnosti najdeš v poznámce Zápis z konzultace.","### Další kroky","- Otestovat navigaci na telefonu","- Potvrdit rozpočet","- ODESLAT NABIDKU"].join(String.fromCharCode(10)),meta:{model:"Testovací model"}}}
}}
`;
