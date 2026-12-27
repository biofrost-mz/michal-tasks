import { planRpc } from "./plan-rpc-fixture.mjs";
// Vymyšlená data Plánu pro prohlížečové kontroly.
export const planFixture = ({ stress = false, extraPlan = "" } = {}) => `
window.inserts=[]
const day=i=>{const d=new Date();d.setDate(d.getDate()+i);return d.toLocaleDateString('sv-SE')}
const space=data["ws-a"]
space.projects=["Studio Forma","Edice Sever","Kavárna Vlnka","Zentero"].map((name,i)=>({...space.projects[0],name,id:"p"+(i+1),description:"[color:"+["#00855d","#7552cf","#c36028","#2869ce"][i]+"]"}))
const titles=["Mobilní verze","Návrh obálky","Focení menu","Testování","Revize návrhu","Kontrola sazby","Výběr fotek","Kalendář","Předání webu","Odeslat do tisku","Nové menu","Úprava ikon","Doplnit reference","Podklady k tisku","Ověřit notifikace","Schválit ceník"]
space.tasks=titles.map((title,i)=>({...space.tasks[0],title,id:"t"+i,project_id:"p"+(i%4+1),due_date:i===15?"2020-01-01":i===12?day(5):null,estimate_minutes:i===14?null:[120,90,180,60,90,60,60,60,60,60,90,60,45,60,0,45][i],status:i===0?"doing":i===3?"done":i===4?"waiting":"todo"}))
const dates=Object.fromEntries([0,0,1,0,1,4,4,1,5,6,6,5].map((n,i)=>["t"+i,{date:day(n)}]))
if (${stress}) {
  const names=["Osobní","Web Nimbus","Marketing Q1","Fotografie","CRM","Retail studio","Vizuální identita","Spolupráce","Interní projekty","Videoprodukce","Obsah a blog","Domov"];
  const colors=["#cc477b","#157d83","#b07b08","#a45a79","#526aca","#5c8e32","#a655d7","#3a9172","#527695","#a66c23","#4e8094","#73913c"];
  names.forEach((name,i)=>space.projects.push({...space.projects[0],name,id:"p"+(i+5),description:"[color:"+colors[i]+"]"}));
  const actions=["Připravit návrh","Doplnit reference","Prověřit mobilní verzi","Domluvit schůzku","Zkontrolovat podklady","Ověřit přístupnost","Zpracovat připomínky","Předat klientovi","Připravit rozpočet","Zkontrolovat výstup","Doplnit dokumentaci","Poslat ke schválení","Vyhodnotit výsledky","Navrhnout další kroky"];
  for(let i=16;i<72;i++){
    const p=space.projects[(i-4)%16];
    space.tasks.push({...space.tasks[0],id:"t"+i,title:actions[(i-16)%actions.length]+" · "+p.name,project_id:p.id,estimate_minutes:i%2?null:30+(i%4)*15,due_date:i%5===0?day(-1):i%3===0?day(i%11):null,status:i%9===0?"waiting":i%7===0?"doing":"todo",priority:i%4===0?"high":"medium"});
    if(i<20) dates["t"+i]={date:day(2+i%3)};
  }
}
${extraPlan}
const initial={dates,capacity:360,exceptions:Object.fromEntries([0,1,4,5,6].map(i=>[day(i),{minutes:i===0?240:360}]))}
${planRpc}
const original=supabase.from
supabase.from=(table)=>{
 if(table==="work_plan_events")return {select(){return this},match(v){this.scope=v;return this},order(){return this},limit(n){return {data:events.filter(e=>e.workspace_id===this.scope.workspace_id).slice(0,n)}}}
 if(table!=="personal_work_plans")return new Proxy(original(table),{get(target,key){if(key==="insert")return row=>{window.inserts.push({table,row});return {error:null}};return target[key]}})
 let payload,owner,rev
 const chain={select(){return chain},match(v){owner=v;return chain},eq(k,v){rev=v;return chain},insert(v){owner=payload=v;return chain},update(v){payload=v;return chain},async maybeSingle(){
 if(!owner?.workspace_id||owner.user_id!==user.id)throw Error("scope")
 const key="plan-"+owner.workspace_id
 const old=JSON.parse(localStorage.getItem(key))||(owner.workspace_id==="ws-a"?{revision:"original",plan:initial}:null)
 if(!payload)return {data:old}
 if(window.reject||old&&rev!==old.revision)return {data:null}
 localStorage.setItem(key,JSON.stringify(payload));return {data:payload}
 }}
 return chain
}
`;
