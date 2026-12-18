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
   const rows = ({workspace_members:members,user_profiles:profiles,tasks,tags,task_tags:links})[table]||[];
   const filters={}
   let patch,remove,create
   function result(){
     const selected=rows.filter(row=>Object.entries(filters).every(([key,v])=>row[key]===v))
     if ((patch||remove||create)&&["tags","task_tags"].includes(table)){
       window.writes.push({table,filters,patch,remove,create})
       if(window.reject||table==="tags"&&!create&&filters.workspace_id!==ws.id)return {data:[],error:{code:"denied"}}
       if(create){const items=[].concat(create);rows.push(...items);return {data:items}}
       for(const row of selected)if(remove)rows.splice(rows.indexOf(row),1);else Object.assign(row,patch)
     }
     return {data:selected,count:1,error:null}
   }
   return new Proxy({}, {get(target,key,chain){
     if(key==="eq")return (k,v)=>{filters[k]=v;return chain};
     if(key==="update")return data=>{patch=data;return chain};
     if(key==="insert")return data=>{create=data;return chain};
     if(key==="delete")return ()=>{remove=true;return chain};
     if(key==="then")return async resolve=>resolve(result());
     if(key==="maybeSingle"||key==="single")return async()=>{const r=result();return {...r,data:r.data[0]??null}};
     return ()=>chain;
   }});
 }
};`;
const dir = "scratch/etapa2-final";
await mkdir(dir, { recursive: true });
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, open: false },
  logLevel: "error",
});
let browser;
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({
    executablePath:
      process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
  });
  const errors = [];
  for (const width of [1440, 390]) {
    const context = await browser.newContext({
      viewport: { width, height: 950 },
      colorScheme: width === 390 || width === 1024 ? "dark" : "light",
      hasTouch: width < 768,
      serviceWorkers: "block",
    });
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/src/supabase.js")
        return route.fulfill({
          contentType: "application/javascript",
          body: fixture,
        });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(16000);
    page.setDefaultNavigationTimeout(45000);
    page.on("console", (m) => {
      if (m.type() === "error" && !m.text().includes("Failed to load resource"))
        errors.push(m.text().slice(0, 320));
    });
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    const button = (name, p = page) =>
      p.getByRole("button", { name, exact: true });
    const snap = async (label) => {
      await page.locator(".splash-overlay").waitFor({ state: "detached" });
      await page.evaluate(() => document.fonts.ready);

      await page.waitForTimeout(200);
      await page.screenshot({ path: dir + "/" + label + width + ".png" });
      const overflow = await page
        .locator(
          ".tg-body,.tg-row,.tg-filters,.tg-detail,.tg-panel,.tg-main,.tg-body>header,.zt-dialog,.zt-body,.tg-stack",
        )
        .evaluateAll((els) =>
          els
            .filter(
              (e) =>
                e.scrollWidth > e.clientWidth + 1 ||
                e.getBoundingClientRect().right > innerWidth + 1,
            )
            .map((e) => [e.className, e.scrollWidth, e.clientWidth]),
        );
      assert.deepEqual(overflow, [], label + width + JSON.stringify(overflow));
    };

    const root = page.locator(".tg-root");
    const dialog = page.getByRole("dialog");
    const row = (name) => root.locator(".tg-main").filter({ hasText: name });
    const hide = () => dialog.waitFor({ state: "detached" });
    const close = async () => {
      await button("Zavřít", dialog).click();
      await hide();
    };

    await page.goto(origin+"/#tags");
    await row("Návrhy").waitFor();
    await button("Možnosti · Návrhy").click();
    await button("Sloučit s jiným štítkem",dialog).click();
    await dialog.getByRole("combobox",{name:"Cílový štítek"}).click();
    await page.getByRole("option",{name:"Revize"}).click();
    await snap("tag-merge-final");
    await button("Sloučit",dialog).click();
    await hide();
    assert.equal(await row("Návrhy").count(),0);
    assert.match(await row("Revize").innerText(),/1×/);
    await button("Možnosti · Revize").click();
    await button("Smazat štítek",dialog).click();
    await button("Smazat s možností obnovy",dialog).click();
    await hide();
    assert.equal(await row("Revize").count(),0);
    await button("Nedávno smazané · 1").click();
    await button("Obnovit",dialog).click();
    await hide();
    await row("Revize").waitFor();
    assert.match(await row("Revize").innerText(),/1×/);
    await page.goto(origin+"/?tags-demo=1");
    await row("Design").waitFor();
    await button("Skupiny").click();
    await dialog.getByLabel("Nová skupina").fill("Test skupina");
    await dialog.getByText("Výlučná skupina").click();
    await button("Přidat skupinu").click();
    await dialog.getByText("Test skupina",{exact:true}).waitFor();
    await close();
    await button("Možnosti · Design").click();
    await button("Upravit štítek",dialog).click();
    await dialog.locator(".zt-segments label").filter({hasText:"Akce"}).click();
    await snap("tag-action-final");
    await close();
    await button("Hromadný výběr").click();
    await row("Design").click();await row("Web").click();
    await button("Upravit vybrané",root).click();
    await dialog.getByRole("combobox",{name:"Skupina"}).click();
    await page.getByRole("option",{name:"Test skupina"}).click();await button("Uložit",dialog).click();await hide();
    console.log(width,"OK");
    await context.close();
  }
  assert.deepEqual(errors,[]);
}finally{await browser?.close();await server.close()}
