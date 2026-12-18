import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

// Nový obal (etapa 3) v izolovaném kontextu Playwrightu s falešnou Supabase. Žádná živá data.
const fixture = `
const user = {id:"local-test",email:"test@example.invalid",user_metadata:{display_name:"Jan Šíma"}};
const profile = {...user,display_name:"Jan Šíma",onboarded_at:"2026-01-01"};
const spaces = [{id:"ws-a",name:"Studio Forma"},{id:"ws-b",name:"Domácnost a velmi dlouhý název prostoru"}];
const today = new Date().toISOString().slice(0,10);
const data = {
  "ws-a": {
    projects:[{id:"p1",name:"Web Forma",color:"#5ab0ff",status:"active",workspace_id:"ws-a",owner:user.id}],
    tasks:[{id:"t1",title:"Odeslat nabídku",status:"waiting",priority:"high",due_date:today,project_id:"p1",workspace_id:"ws-a",owner:user.id,position:0,waiting_for:"Potvrzení rozpočtu",description:"Připravit nabídku ke schválení.",subtasks:Array.from({length:10},(_,i)=>({id:"sub"+i,text:"Krok "+(i+1),done:i===0})),phases:[{id:"phase1",text:"Odeslán návrh",date:Date.now()}]},
           {id:"t2",title:"Zkontrolovat faktury",status:"todo",priority:"medium",workspace_id:"ws-a",owner:user.id,position:1}],
    quick_todos:[{id:"q1",text:"Zavolat účetní",done:false,workspace_id:"ws-a",owner:user.id}],
  },
  "ws-b": {
    projects:[], tasks:[{id:"t9",title:"Koupit mléko",status:"todo",priority:"low",workspace_id:"ws-b",owner:user.id,position:0},
      {id:"t8",title:"Pomalý úkol",status:"todo",priority:"low",workspace_id:"ws-b",owner:user.id,position:1}], quick_todos:[],
  },
};
const members = spaces.map(ws=>({workspaces:{...ws,created_at:"2026-01-01"},workspace_id:ws.id,user_id:user.id,role:ws.id==="ws-a"?(innerWidth===320?"viewer":"owner"):"member",joined_at:"2026-01-01"}));
window.writes=[];
export const supabase = {
 auth:{getSession:async()=>({data:{session:{user}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 channel(){return {on(){return this},subscribe(){return this}}}, removeChannel(){},
 rpc:async()=>({data:false}),
 from(table) {
   const f={}; let patch;
   const rows=()=>{
     if(f.in&&f.ilike){
       const col=f.ilike?.[0]; const re=f.ilike?new RegExp(f.ilike[1].replace(/^%|%$/g,"").replace(/[.*+?^\${}()|[\]\\]/g,"\\$&"),"i"):null;
       return f.in.flatMap(ws=>data[ws]?.[table]||[]).filter(r=>r.status!=="deleted"&&(!re||re.test(r[col]||"")));
     }
     if(table==="workspace_members") return f.workspace_id?members.filter(m=>m.workspace_id===f.workspace_id).map(m=>({...m,user_profiles:profile})):members;
     if(table==="user_profiles") return [profile];
     const ws=f.workspace_id; const list=ws&&data[ws]?.[table]?data[ws][table]:Object.values(data).flatMap(d=>d[table]||[]); return f.id?list.filter(row=>row.id===f.id):ws?list:[];
   };
   return new Proxy({}, {get(target,key,chain){
     if(key==="update")return v=>{patch=v;return chain};
     if(key==="eq") return (k,v)=>{f[k]=v;return chain};
     if(key==="in") return (k,v)=>{f.in=v;return chain};
     if(key==="ilike") return (k,v)=>{f.ilike=[k,v];window.searchCalls=(window.searchCalls||0)+1;return chain};
     if(key==="limit"&&f.ilike) return async()=>{ if(/pomal/i.test(f.ilike[1])) await new Promise(r=>setTimeout(r,1500)); return {data:rows(),error:null}; };
     if(key==="then") return async resolve=>{const selected=rows();if(patch){window.writes.push({table,filters:{...f},patch});if(window.reject)return resolve({data:[],error:{code:"denied",message:"denied"}});for(const row of selected)Object.assign(row,patch);}return resolve({data:selected,count:selected.length,error:null});};
     if(key==="maybeSingle"||key==="single")return async()=>({data:rows()[0]??null,error:null});
     return ()=>chain;
   }});
 }
};`;

const dir="scratch/etapa5-detail";await mkdir(dir,{recursive:true});const server=await createServer({server:{host:"127.0.0.1",port:0,open:false},logLevel:"error"});let browser;
try{await server.listen();const origin=new URL(server.resolvedUrls.local[0]).origin;browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
for(const [width,legacy] of (process.env.DETAIL_WIDTH?[[Number(process.env.DETAIL_WIDTH),false]]:[[1440,false],[390,false],[320,false],[1440,true]])){
 const context=await browser.newContext({viewport:{width,height:900},colorScheme:width===390?"dark":"light",hasTouch:width<768,serviceWorkers:"block"});await context.addInitScript(()=>{localStorage.setItem("lastWorkspaceId","ws-a");localStorage.setItem("mt3:onboarding_done","1");});await context.route("**/*",route=>{const url=new URL(route.request().url());if(url.origin!==origin)return route.abort();if(url.pathname==="/src/supabase.js")return route.fulfill({contentType:"application/javascript",body:fixture});return route.continue();});
 const page=await context.newPage();page.setDefaultTimeout(45000);const errors=[];page.on("pageerror",e=>errors.push(e.message));await page.goto(origin+(legacy?"/?nav=0#tasks":"/#tasks"),{waitUntil:"domcontentloaded",timeout:90000});await page.locator(".splash-overlay").waitFor({state:"detached"});await page.getByText("Odeslat nabídku",{exact:true}).first().click();const drawer=page.getByRole("dialog",{name:/Detail úkolu:/});await drawer.waitFor();await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:`${dir}/detail-${width}-${legacy}.png`});assert(await drawer.evaluate(el=>el.scrollWidth<=el.clientWidth+1),`detail overflow ${width}`);
 if(width===320){assert(await drawer.getByRole("combobox",{name:"Stav úkolu"}).isDisabled());assert(await drawer.getByPlaceholder("Název úkolu").evaluate(el=>el.readOnly));await context.close();console.log(width,"viewer OK");continue;}
 await drawer.getByRole("combobox",{name:"Stav úkolu"}).click();await page.getByRole("option",{name:"Rozpracováno"}).click();await page.waitForFunction(()=>window.writes.some(w=>w.patch.status==="doing"));
 await drawer.getByRole("combobox",{name:"Priorita úkolu"}).click();await page.getByRole("option",{name:"Nízká"}).click();await page.waitForFunction(()=>window.writes.some(w=>w.patch.priority==="low"));
 await drawer.getByRole("button",{name:/Odhad práce/}).click();let modal=page.getByRole("dialog",{name:"Odhad práce"});await modal.getByRole("button",{name:"45 min",exact:true}).click();await page.screenshot({path:`${dir}/estimate-${width}-${legacy}.png`});await modal.getByRole("button",{name:"Uložit"}).click();await page.waitForFunction(()=>window.writes.some(w=>w.patch.estimate_minutes===45));await modal.waitFor({state:"detached"});
 await drawer.getByRole("button",{name:"Upravit čekání"}).click();modal=page.getByRole("dialog",{name:"Čekání",exact:true});await modal.getByLabel("Na koho čekám").fill("Eva Malá");await modal.getByRole("button",{name:"Přidat Eva Malá"}).click();await modal.getByLabel("Na co čekám").fill("Potvrzení návrhu");await page.screenshot({path:`${dir}/waiting-${width}-${legacy}.png`});await modal.getByRole("button",{name:"Uložit"}).click();await page.waitForFunction(()=>window.writes.some(w=>w.patch.waiting_context?.people?.includes("Eva Malá")&&w.patch.waiting_for==="Eva Malá: Potvrzení návrhu"));await modal.waitFor({state:"detached"});
 await drawer.getByRole("button",{name:"Zobrazit všech 10 podúkolů"}).click();await drawer.getByLabel("Hledat podúkol").fill("Krok 10");await drawer.getByRole("button",{name:"Možnosti podúkolu Krok 10"}).click();await drawer.getByRole("button",{name:"Upravit",exact:true}).last().click();
 const input=drawer.locator(".td-sub-row input:not([type=checkbox])");await input.fill("Upravený krok");await input.press("Enter");await page.waitForFunction(()=>window.writes.some(w=>w.patch.subtasks?.some(s=>s.text==="Upravený krok")));
 const title=drawer.getByPlaceholder("Název úkolu");await title.fill("");await drawer.getByRole("button",{name:"Zavřít detail úkolu"}).click();await drawer.getByRole("alert").waitFor();await drawer.getByRole("button",{name:"Zahodit změny"}).click();assert.equal(await title.inputValue(),"Odeslat nabídku");await drawer.getByRole("button",{name:"Zavřít detail úkolu"}).click();await drawer.waitFor({state:"detached"});assert(!await page.evaluate(()=>window.writes.some(w=>w.patch.status==="deleted")));assert.deepEqual(errors,[]);await context.close();console.log(width,legacy?"legacy":"pilot","OK");
}
}finally{await browser?.close();await server.close();}
