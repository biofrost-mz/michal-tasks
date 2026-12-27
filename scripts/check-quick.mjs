import { planRpc } from "./plan-rpc-fixture.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

// Only the isolated Playwright context receives this module. No requests to a live account.
const fixture = `
const user = {id:"local-test",email:"test@example.invalid",user_metadata:{display_name:"Staré jméno"}};
const profile = {...user,display_name:localStorage.getItem("mock-name")||(innerWidth===1024?null:"Jan Šíma"),onboarded_at:"2026-01-01"};
const ws = {id:"demo",name:"Studio Forma"};
const member = {workspaces:ws,workspace_id:ws.id,user_id:user.id,role:innerWidth===320?"viewer":innerWidth===1024?"member":innerWidth===768?"admin":"owner"};
const members=[member,{user_id:"eva",role:"member",workspace_id:"demo",joined_at:"2026-03-01"},{user_id:"adam",role:"admin",workspace_id:"demo"},{user_id:"dan",role:"viewer",workspace_id:"demo"}];
const profiles=[profile,{id:"eva",email:"eva@example.invalid",display_name:"Eva Malá"},{id:"adam",display_name:"Adam Starý"},{id:"dan",display_name:"Daniel Černý"}]
const tasks=[{id:"task1",title:"Předat návrh",status:"todo",workspace_id:"demo",assignee_user_id:"eva"},{id:"task2",title:"Doladit výběr",status:"doing",workspace_id:"demo",assignee_user_id:"eva"}];
const projects=[{id:"p1",name:"Studio Forma",status:"active",workspace_id:"demo"}];
const tags=[{id:"blue",name:"Návrhy",color:"#2563eb",workspace_id:ws.id},{id:"red",name:"Revize",color:"#f00a45",workspace_id:ws.id}];
const quick=[{id:"q1",text:"Zkontrolovat fakturu",done:false,workspace_id:"demo",priority:"high",due_date:"2026-01-01",tags:["Finance"]},{id:"q2",text:"Zavolat Evě",done:false,workspace_id:"demo"},{id:"q3",text:"Objednat kávu",done:true,workspace_id:"demo"}];
const plans=[];
const links=[{task_id:"task1",tag_id:"blue",owner:user.id}];
window.writes=[]
export const supabase = {
 auth:{getSession:async()=>({data:{session:{user}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 channel(){return {on(){return this},subscribe(){return this}}}, removeChannel(){},
 rpc:async(method,args)=>{
   if(method!=="tag_studio_change")return {data:false};
   const {p_action:action,p_tag_id:id,p_target_id:target,p_snapshot:snapshot}=args;
   if(action==="restore"){tags.push({id,name:snapshot.name,color:snapshot.color,workspace_id:ws.id});for(const taskId of snapshot.taskIds)links.push({task_id:taskId,tag_id:id,owner:user.id});return {data:snapshot}}
   const source=tags.find(t=>t.id===id);
   if(!source)return {error:{message:"missing"}};
   const data={id,name:source.name,color:source.color,workspaceId:ws.id,taskIds:links.filter(l=>l.tag_id===id).map(l=>l.task_id)};
   if(action==="merge")for(const taskId of data.taskIds)if(!links.some(l=>l.task_id===taskId&&l.tag_id===target))links.push({task_id:taskId,tag_id:target,owner:user.id});
   for(let i=links.length-1;i>=0;i--)if(links[i].tag_id===id)links.splice(i,1);
   tags.splice(tags.indexOf(source),1);return {data};
 },
 from(table) {
   const rows = ({workspace_members:members,user_profiles:profiles,tasks,projects,tags,task_tags:links,quick_todos:quick,personal_work_plans:plans})[table]||[];
   const filters={}
   let patch,remove,create
   function result(){
     const selected=rows.filter(row=>Object.entries(filters).every(([key,v])=>row[key]===v))
     if ((patch||remove||create)&&["tasks","tags","task_tags","quick_todos","personal_work_plans"].includes(table)){
       window.writes.push({table,filters,patch,remove,create})
       if(window.reject||["tags","quick_todos"].includes(table)&&!create&&filters.workspace_id!==ws.id)return {data:[],error:{code:"denied"}}
       if(create){const items=[].concat(create);rows.push(...items);return {data:items}}
       for(const row of selected)if(remove)rows.splice(rows.indexOf(row),1);else Object.assign(row,patch)
     }
     return {data:selected,count:1,error:null}
   }
   return new Proxy({}, {get(target,key,chain){
     if(key==="match")return data=>{Object.assign(filters,data);return chain};
     if(key==="eq")return (k,v)=>{filters[k]=v;return chain};
     if(key==="update")return data=>{patch=data;return chain};
     if(key==="insert")return data=>{create=data;return chain};
     if(key==="delete")return ()=>{remove=true;return chain};
     if(key==="then")return async resolve=>resolve(result());
     if(key==="maybeSingle"||key==="single")return async()=>{const r=result();return {...r,data:r.data[0]??null}};
     return ()=>chain;
   }});
 }
};${planRpc}
`;
const dir="scratch/etapa4-quick";
await mkdir(dir,{recursive:true});
const server=await createServer({server:{host:"127.0.0.1",port:0,open:false},logLevel:"error"});
let browser;
try {
 await server.listen();const origin=new URL(server.resolvedUrls.local[0]).origin;
 browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
 for(const width of (process.env.QUICK_WIDTH ? [Number(process.env.QUICK_WIDTH)] : [1440,390,320])){
  const context=await browser.newContext({viewport:{width,height:900},colorScheme:width===390?"dark":"light",hasTouch:width<768,serviceWorkers:"block"});
  await context.route("**/*",route=>{const url=new URL(route.request().url());if(url.origin!==origin)return route.abort();if(url.pathname==="/src/supabase.js")return route.fulfill({contentType:"application/javascript",body:fixture});return route.continue();});
  const page=await context.newPage(); const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto(origin+"/#quick-todos");const root=page.locator(".qq-root");await root.getByText("Zkontrolovat fakturu",{exact:true}).waitFor();await page.locator(".boot").waitFor({state:"detached"});
  await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(1800);await page.screenshot({path:`${dir}/quick-${width}.png`});
  assert(await root.evaluate(el=>el.scrollWidth<=el.clientWidth+1),`overflow at ${width}`);
  const input=root.getByRole("textbox",{name:"Co potřebuješ udělat?"});
  if(width===320){assert(await input.isDisabled());assert.equal(await root.getByRole("button",{name:"Možnosti · Zavolat Evě"}).count(),0);await context.close();console.log(width,"viewer OK");continue;}
  await input.fill("Zápis zítra #Test !!!");await page.evaluate(()=>window.reject=true);await root.getByRole("button",{name:"Přidat položky",exact:true}).click();await root.getByRole("alert").waitFor();assert.equal(await input.inputValue(),"Zápis zítra #Test !!!");await page.evaluate(()=>{window.reject=false;window.writes=[]});
  await input.fill("Vyřídit reklamaci zítra #Práce !!!\nObjednat čaj");await root.getByRole("button",{name:"Přidat položky",exact:true}).click();await root.getByText("Vyřídit reklamaci",{exact:true}).waitFor();await root.getByText("Objednat čaj",{exact:true}).waitFor();await page.waitForFunction(()=>window.writes.filter(w=>w.table==="quick_todos"&&w.create).length===2);
  const writes=await page.evaluate(()=>window.writes.filter(w=>w.table==="quick_todos"&&w.create));assert(writes.every(w=>w.create.workspace_id==="demo"));assert.equal(writes[0].create.priority,"high");
  await root.getByRole("button",{name:"Zkratky, historie a vlastní sady"}).click();await page.getByRole("tab",{name:"Zápis"}).click();const dialog=page.getByRole("dialog");await dialog.waitFor();await dialog.getByText("Historie",{exact:true}).click();await dialog.getByText("Objednat kávu",{exact:true}).waitFor();await dialog.getByRole("button",{name:"Přidat do oblíbených"}).click();await dialog.getByText("Oblíbené",{exact:true}).click();await dialog.getByText("Objednat kávu",{exact:true}).waitFor();await page.screenshot({path:`${dir}/panel-${width}.png`});
  if(width===390){await dialog.getByRole("tab",{name:"Historie"}).click();await dialog.getByRole("combobox",{name:"Tah prstem doprava"}).click();await page.getByRole("option",{name:"Zobrazit nabídku"}).click();}
  await dialog.getByText("Sady",{exact:true}).click();await dialog.getByRole("button",{name:"Nová sada"}).click();await dialog.getByLabel("Název sady").fill("Nákup");await dialog.getByLabel("Položky sady").fill("Mléko\nObjednat čaj");await dialog.getByRole("button",{name:"Uložit sadu"}).click();await dialog.getByRole("button",{name:/Nákup/}).click();await dialog.getByRole("button",{name:"Přidat vybrané · 1"}).click();await root.getByText("Mléko",{exact:true}).waitFor();await dialog.waitFor({state:"detached"});
  await root.getByRole("button",{name:"Zkratky, historie a vlastní sady"}).click();await page.getByRole("tab",{name:"Zápis"}).click();
  const capture=page.getByRole("dialog",{name:"Rychlé přidání",exact:true});
  await capture.getByRole("textbox",{name:"Co potřebuješ udělat?"}).fill("Rozšířený zápis");
  await capture.getByRole("button",{name:"Podrobnosti"}).click();
  await capture.getByLabel("Vlastní termín").click();await page.locator(".zt-cal").getByRole("button",{name:"+7 dní"}).click();
  await capture.getByLabel("Popis",{exact:true}).fill("Podrobnosti z modálu");
  await capture.getByRole("combobox",{name:"Priorita"}).click();
  await page.getByRole("option",{name:"Vysoká"}).click();
  await page.locator(".toast-item").first().waitFor({state:"detached"});
  await page.screenshot({path:`${dir}/capture-${width}.png`});
  await capture.getByRole("button",{name:"Přidat",exact:true}).click();
  await capture.waitFor({state:"detached"});
  await root.getByText("Rozšířený zápis",{exact:true}).waitFor();
  const created=await page.evaluate(()=>window.writes.find(w=>w.create?.text==="Rozšířený zápis")?.create);
  assert.equal(created.priority,"high");assert.equal(created.due_date,await page.evaluate(()=>{const d=new Date();d.setDate(d.getDate()+7);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`}));assert.equal(created.description,"Podrobnosti z modálu");
  await root.getByRole("button",{name:"Možnosti · Rozšířený zápis"}).click();
  await page.getByRole("dialog",{name:"Možnosti položky"}).getByRole("button",{name:"Převést na úkol"}).click();
  const promote=page.getByRole("dialog",{name:"Převést na úkol"});
  await promote.getByLabel("Název úkolu").waitFor();
  await promote.getByRole("button",{name:"Projekt",exact:true}).click();
  await page.getByRole("option",{name:"Studio Forma"}).click();
  await promote.getByRole("button",{name:"Další možnosti"}).click();
  await promote.getByRole("button",{name:"Odhad",exact:true}).click();
  await page.getByRole("option",{name:"45 min"}).click();
  await promote.getByRole("button",{name:"Stav",exact:true}).click();
  await page.getByRole("option",{name:"Rozpracováno"}).click();
  await promote.getByRole("button",{name:"Řešitel",exact:true}).click();
  await page.getByRole("option",{name:"Eva Malá"}).click();
  await page.locator(".toast-item").first().waitFor({state:"detached"});
  await page.screenshot({path:`${dir}/promote-${width}.png`});
  await promote.getByRole("button",{name:"Den práce v Plánu",exact:true}).click();
  await page.locator(".zt-cal").getByRole("button",{name:"Zítra",exact:true}).click();
  await promote.getByText(/volné kapacity|přes kapacitu/).waitFor();
  await page.screenshot({path:`${dir}/promote-plan-${width}.png`});
  await promote.getByRole("button",{name:"Vytvořit úkol"}).click();
  await promote.waitFor({state:"detached"});
  await root.getByText("Rozšířený zápis",{exact:true}).waitFor({state:"detached"});
  const task=await page.evaluate(()=>window.writes.find(w=>w.table==="tasks"&&w.create?.title==="Rozšířený zápis")?.create);
  const planned = await page.evaluate(id=>window.writes.find(w=>w.table==="personal_work_plans"&&w.create?.plan?.dates[id])?.create, task.id);
  const tomorrow = await page.evaluate(()=>{const d=new Date();d.setDate(d.getDate()+1);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`});
  assert.equal(planned.plan.dates[task.id].date,tomorrow);
  assert.equal(planned.user_id,"local-test");
  assert.equal(planned.workspace_id,"demo");
  assert.equal(task.due_date,created.due_date);
  assert.equal(task.project_id,"p1");assert.equal(task.estimate_minutes,45);assert.equal(task.assignee_user_id,"eva");assert.equal(task.status,"doing");
  assert.deepEqual(await root.locator(".qq-group-title").evaluateAll(els=>els.map(e=>e.textContent.replace(/\d+/g,"").trim())),["Po termínu","Naplánované","Bez termínu"]);
  const target=root.locator(".quick-todo-swipe-card").filter({hasText:"Zavolat Evě"});
  await target.evaluate(el=>el.scrollIntoView({block:"center",inline:"nearest"}));
  await page.locator(".toast-item").first().waitFor({state:"detached",timeout:15000}).catch(()=>{});
  await page.waitForTimeout(300);
  const box=await target.locator(".tcard-title").boundingBox();
  const y=box.y+box.height/2, from=box.x+Math.min(130,box.width-10), to=box.x+5;
  if(width===390){
    const cdp=await context.newCDPSession(page);
    const gesture=async(start,end,finish="touchEnd")=>{
      await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:start,y}]});
      for(let i=1;i<=10;i++)await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:start+(end-start)*i/10,y}]});
      await cdp.send("Input.dispatchTouchEvent",{type:finish,touchPoints:[]});
    };
    // Rozpracované posunutí: plocha lícuje s kartou, krátké posunutí nic neudělá.
    const drag=async(dx)=>{await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:from,y}]});for(let i=1;i<=10;i++)await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:from+dx*i/10,y}]});await page.waitForTimeout(250);};
    const shell=target.locator("xpath=..");
    const fit=()=>shell.evaluate(el=>{const c=el.querySelector(".quick-todo-swipe-card"),b=el.querySelector(".quick-todo-swipe-bg"),r=c.getBoundingClientRect(),q=b.getBoundingClientRect(),o=getComputedStyle;return {gap:Math.round(q.left-r.right),top:Math.round(q.top-r.top),height:Math.round(q.height-r.height),radius:o(b).borderRadius===o(c).borderRadius,ready:el.classList.contains("is-complete-ready"),label:b.querySelector("span:last-child").offsetWidth>0};});
    await drag(-50);assert.deepEqual(await fit(),{gap:8,top:0,height:0,radius:true,ready:false,label:false});
    await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await page.waitForTimeout(450);
    assert.equal(await target.count(),1,"krátké posunutí položku nedokončí");
    await drag(-110);assert.deepEqual(await fit(),{gap:8,top:0,height:0,radius:true,ready:true,label:true});
    await page.screenshot({path:`${dir}/swipe-${width}.png`});
    await cdp.send("Input.dispatchTouchEvent",{type:"touchCancel",touchPoints:[]});await page.waitForTimeout(450);
    await gesture(from,to,"touchCancel");
    await target.waitFor();
    await page.waitForTimeout(350);
    await gesture(to,from);
    await page.getByRole("dialog",{name:"Možnosti položky"}).waitFor();
    await page.getByRole("dialog",{name:"Možnosti položky"}).getByRole("button",{name:"Zavřít"}).click();
    await page.getByRole("dialog").waitFor({state:"detached"});
    await gesture(from,to);
    await cdp.detach();

  }else{await page.mouse.move(from,y);await page.mouse.down();await page.mouse.move(to,y,{steps:10});await page.mouse.up();}
  await root.getByText("Zavolat Evě",{exact:true}).waitFor({state:"detached",timeout:10000});
  await root.getByRole("button",{name:/Archiv/}).click();await root.getByText("Zavolat Evě",{exact:true}).waitFor();
  assert.deepEqual(errors,[]);await context.close();console.log(width,"OK");
 }
}finally{await browser?.close();await server.close();}
