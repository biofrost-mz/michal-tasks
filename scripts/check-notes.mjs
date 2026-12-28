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
const tags=[{id:"blue",name:"Návrhy",color:"#2563eb",workspace_id:ws.id},{id:"red",name:"Revize",color:"#f00a45",workspace_id:ws.id}];
const notes=[{id:"n1",title:"Schůzka s klientem",content:"<h2>Zadání</h2><p>Probrat návrh a rozpočet.</p><p>Hotovo: Předat návrh</p><p>Úkol: Poslat podklady</p>",workspace_id:"demo",pinned:true,status:"active",tags:["Práce"],created_at:"2026-12-17T09:00:00Z",updated_at:"2026-12-17T09:00:00Z"},{id:"n2",title:"Nápady na obsah",content:"<p>Text pro newsletter</p>",workspace_id:"demo",pinned:true,status:"idea",tags:["Design"],created_at:"2026-12-16T09:00:00Z",updated_at:"2026-12-17T09:00:00Z"},{id:"n3",title:"Před spuštěním webu",content:'<div data-type="todo"><input type="checkbox"><span>Zkontrolovat formulář</span></div>',workspace_id:"demo",status:"draft",tags:["Práce"],created_at:"2026-12-15T09:00:00Z",updated_at:"2026-12-15T09:00:00Z"}];
const quick=[{id:"q1",text:"Zkontrolovat fakturu",done:false,workspace_id:"demo",priority:"high",due_date:"2026-01-01",tags:["Finance"]},{id:"q2",text:"Zavolat Evě",done:false,workspace_id:"demo"},{id:"q3",text:"Objednat kávu",done:true,workspace_id:"demo"}];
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
   const rows = ({workspace_members:members,user_profiles:profiles,tasks,tags,task_tags:links,quick_todos:quick,notes})[table]||[];
   const filters={}
   let patch,remove,create
   function result(){
     const selected=rows.filter(row=>Object.entries(filters).every(([key,v])=>row[key]===v))
     if ((patch||remove||create)&&["tags","task_tags","quick_todos","notes"].includes(table)){
       window.writes.push({table,filters,patch,remove,create})
       if(window.reject||["tags","quick_todos"].includes(table)&&!create&&filters.workspace_id!==ws.id)return {data:[],error:{code:"denied"}}
       if(create){const items=[].concat(create);rows.push(...items);return {data:items}}
       for(const row of selected)if(remove)rows.splice(rows.indexOf(row),1);else Object.assign(row,patch)
     }
     return {data:selected,count:1,error:null}
   }
   return new Proxy({}, {get(target,key,chain){
     if(key==="eq")return (k,v)=>{filters[k]=v;return chain};
     if(key==="update")return data=>{patch=data;return chain};
     if(key==="insert"||key==="upsert")return data=>{create=data;return chain};
     if(key==="delete")return ()=>{remove=true;return chain};
     if(key==="then")return async resolve=>resolve(result());
     if(key==="maybeSingle"||key==="single")return async()=>{const r=result();return {...r,data:r.data[0]??null}};
     return ()=>chain;
   }});
 }
};`;
const dir="scratch/etapa4-notes";await mkdir(dir,{recursive:true});
const server=await createServer({server:{host:"127.0.0.1",port:0,open:false},logLevel:"error"});let browser;
try{await server.listen();const origin=new URL(server.resolvedUrls.local[0]).origin;browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
for(const width of (process.env.NOTES_WIDTH?[Number(process.env.NOTES_WIDTH)]:[1440,390,320])){
 const context=await browser.newContext({viewport:{width,height:900},colorScheme:width===390?"dark":"light",hasTouch:width<768,serviceWorkers:"block"});await context.route("**/*",route=>{const url=new URL(route.request().url());if(url.origin!==origin)return route.abort();if(url.pathname==="/src/supabase.js")return route.fulfill({contentType:"application/javascript",body:fixture});return route.continue();});
 const page=await context.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));page.setDefaultTimeout(45000);await page.goto(origin+"/#notes",{waitUntil:"domcontentloaded",timeout:90000});const library=page.locator(".nl-library");await library.getByText("Schůzka s klientem",{exact:true}).waitFor();await page.locator(".boot").waitFor({state:"detached"});await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:`${dir}/library-${width}.png`});const wide=width>=1100,prop=(small,large)=>page.getByRole("button",wide?{name:large}:{name:small,exact:true});const left=await library.locator(".nl-heading").evaluate(el=>Math.round(el.getBoundingClientRect().left));assert.equal(await library.locator(".nl-card-title .nl-art").count(),3,"každá karta má barevné záhlaví");for(const card of await library.locator(".nl-card").all())assert(await card.evaluate(el=>Math.abs(el.clientWidth-el.querySelector(".nl-card-title").getBoundingClientRect().width)<=1),"záhlaví přes celou kartu");assert(await library.evaluate(el=>el.scrollWidth<=el.clientWidth+1),`library overflow ${width}`);
 await library.getByRole("textbox",{name:"Hledat v poznámkách"}).fill("schuzka");await page.waitForFunction(()=>document.querySelectorAll(".nl-library .nl-card").length===1);assert.equal(await library.locator(".nl-card").count(),1);await library.getByRole("textbox",{name:"Hledat v poznámkách"}).fill("");await page.waitForFunction(()=>document.querySelectorAll(".nl-library .nl-card").length===3);if(width===1440){await library.getByRole("button",{name:"Filtry"}).click();const filterDialog=page.getByRole("dialog",{name:"Filtry a řazení"});await filterDialog.waitFor();await page.screenshot({path:`${dir}/filters-${width}.png`});await filterDialog.getByRole("button",{name:"Vybrat štítek"}).click();const tagDialog=page.getByRole("dialog",{name:"Štítek",exact:true});await tagDialog.getByRole("option",{name:"Práce"}).click();await filterDialog.getByRole("button",{name:"Zobrazit"}).click();await page.waitForFunction(()=>document.querySelectorAll(".nl-library .nl-card").length===2);await library.getByRole("button",{name:"Filtry"}).click();await filterDialog.getByRole("button",{name:"Vymazat filtry"}).click();await filterDialog.getByRole("button",{name:"Zobrazit"}).click();await page.waitForFunction(()=>document.querySelectorAll(".nl-library .nl-card").length===3);}
 await library.getByText("Schůzka s klientem",{exact:true}).click();const title=page.getByPlaceholder("Nová poznámka");await title.waitFor();await page.locator(".note-ce").waitFor();await page.screenshot({path:`${dir}/editor-${width}.png`});assert.equal(await page.locator(".nl-editor").evaluate(el=>Math.round(el.getBoundingClientRect().left)),left,`karta lícuje s okrajem stránky ${width}`);if(wide)assert(await page.locator(".nl-side").isVisible());else {assert(await page.locator(".nl-editor-foot").isVisible());const footerRect=await page.locator(".nl-editor-foot").boundingBox();assert(footerRect.y+footerRect.height<=900,`footer below viewport ${width}`);}assert(await page.locator(".nl-editor-scroll").evaluate(el=>el.scrollWidth<=el.clientWidth+1),`editor overflow ${width}`);
 if(width===320){assert(await title.evaluate(e=>e.readOnly));assert.equal(await page.locator(".note-ce").getAttribute("contenteditable"),"false");await context.close();console.log(width,"viewer OK");continue;}
 if(width===1440){await prop("Vzhled",/^Vzhled:/).click();const appearance=page.getByRole("dialog",{name:"Vzhled poznámky"});await appearance.getByRole("button",{name:"Pod ikonou"}).click();await page.locator(".nl-editor-heading.nl-title-below").waitFor();await appearance.getByRole("button",{name:"Vedle ikony"}).click();await appearance.getByRole("button",{name:"Hotovo"}).click();await prop("Vlastnosti",/^Stav:/).click();const properties=page.getByRole("dialog",{name:"Vlastnosti",exact:true});await properties.waitFor();await page.screenshot({path:`${dir}/properties-${width}.png`});await properties.getByRole("button",{name:"Vybrat štítky"}).click();const picker=page.getByRole("dialog",{name:"Štítky",exact:true});await picker.getByRole("option",{name:"Návrhy"}).click();await page.waitForFunction(()=>window.writes.some(w=>w.table==="notes"&&w.patch?.tags?.includes("Návrhy")));await picker.getByRole("button",{name:"Hotovo"}).click();await properties.getByRole("button",{name:"Hotovo"}).click();}await title.fill("Schůzka upravená");await page.waitForFunction(()=>window.writes.some(w=>w.table==="notes"&&w.patch?.title==="Schůzka upravená"));await page.getByText(/^\s*Uloženo/).first().waitFor();
 if(width===1440){await page.getByRole("button",{name:"Režim soustředění"}).click();assert.equal(await page.locator(".nl-format").count(),0);await page.getByRole("button",{name:"Ukončit soustředění"}).click();await prop("Historie","Historie verzí").click();await page.getByRole("dialog").getByRole("button",{name:"Obnovit verzi"}).click();await page.getByRole("button",{name:"Obnovit",exact:true}).click();await page.waitForFunction(()=>window.writes.some(w=>w.table==="notes"&&w.patch?.title==="Schůzka s klientem"));await page.waitForFunction(()=>document.querySelector('input[placeholder="Nová poznámka"]')?.value==="Schůzka s klientem");await title.fill("Schůzka upravená");await page.getByText(/^\s*Uloženo/).first().waitFor();}
 await page.getByRole("button",{name:"Asistent",exact:true}).click();await page.getByRole("dialog",{name:"Asistent poznámky"}).waitFor();await page.getByText("Zpracovat zápis ze schůzky").click();
 await page.getByText("Dokončit úkol · Předat návrh").waitFor();
 await page.getByLabel("Název nového úkolu").waitFor();
 await page.getByRole("button",{name:"Přeskočit"}).first().click();
 await page.screenshot({path:`${dir}/assistant-${width}.png`});await page.getByRole("dialog",{name:"Asistent poznámky"}).getByRole("button",{name:"Zavřít",exact:true}).click();await prop("Vrátit se",/^Vrátit se/).click();const dialog=page.getByRole("dialog");await dialog.waitFor();await page.screenshot({path:`${dir}/review-${width}.png`});await dialog.locator(".zt-cal").getByRole("button",{name:"Zítra",exact:true}).click();await dialog.locator(".zt-cal-grid [aria-pressed=true]").waitFor();await dialog.getByRole("button",{name:"Hotovo"}).click();await dialog.waitFor({state:"detached"});
 await prop("Souvislosti","Připojit").click();await dialog.getByLabel("Nápady na obsah",{exact:true}).check();assert(await dialog.getByLabel("Nápady na obsah",{exact:true}).isChecked());await dialog.getByRole("button",{name:"Hotovo"}).click();await page.locator(wide?".nl-side":".nl-related").getByRole("button",{name:/Nápady na obsah/}).waitFor();
 await page.getByRole("button",{name:"Otevřít seznam poznámek"}).click();await library.getByText("Schůzka upravená",{exact:true}).waitFor();await library.getByRole("button",{name:"Šablony",exact:true}).click();await dialog.getByText("Prázdná poznámka",{exact:true}).click();await dialog.getByLabel("Název",{exact:true}).fill("Šablonová poznámka");await dialog.locator(".note-ce").fill("Nový text");if(width===1440){await dialog.locator(".note-ce").evaluate(el=>{const r=document.createRange();r.selectNodeContents(el);window.getSelection().removeAllRanges();window.getSelection().addRange(r);});await dialog.getByRole("button",{name:"Tučně",exact:true}).click();assert.match(await dialog.locator(".note-ce").innerHTML(),/<(?:b|strong)>/i);}
 await page.screenshot({path:`${dir}/template-${width}.png`});await dialog.getByRole("button",{name:"Vytvořit poznámku"}).click();await title.waitFor();assert.equal(await title.inputValue(),"Šablonová poznámka");await page.waitForFunction(()=>window.writes.some(w=>w.table==="notes"&&w.create?.title==="Šablonová poznámka"));if(width===1440){
 await page.getByRole("button",{name:"Otevřít seznam poznámek"}).click();await library.getByRole("button",{name:"Přehled poznámek"}).click();await dialog.getByRole("tab",{name:/Kroky/}).click();const check=dialog.getByRole("checkbox",{name:"Dokončit Zkontrolovat formulář"});await check.click();await page.waitForFunction(()=>window.writes.some(w=>w.table==="notes"&&w.patch?.content?.includes("checked")));await dialog.getByRole("button",{name:"Zavřít",exact:true}).first().click();
 await library.getByRole("button",{name:"Možnosti · Šablonová poznámka"}).click();await dialog.getByRole("button",{name:"Uložit jako šablonu"}).click();await dialog.getByLabel("Název šablony").fill("Moje formátovaná šablona");await dialog.getByRole("button",{name:"Uložit šablonu"}).click();await dialog.waitFor({state:"detached"});await library.getByRole("button",{name:"Šablony",exact:true}).click();await dialog.getByRole("tab",{name:/Vlastní/}).click();await dialog.getByText("Moje formátovaná šablona",{exact:true}).waitFor();await dialog.getByRole("button",{name:"Zavřít",exact:true}).first().click();
 }assert.deepEqual(errors,[]);await context.close();console.log(width,"OK");
}
}finally{await browser?.close();await server.close();}
