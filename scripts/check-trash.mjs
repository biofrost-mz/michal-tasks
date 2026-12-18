import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

// Only the isolated Playwright context receives this module. No requests to a live account.
const fixture = `
const user = {id:"local-test",email:"test@example.invalid",user_metadata:{display_name:"Staré jméno"}};
const profile = {...user,display_name:localStorage.getItem("mock-name")||(innerWidth===1024?null:"Jan Šíma"),onboarded_at:"2026-01-01"};
const ws = {id:"demo",name:"Studio Forma"};
const member = {workspaces:ws,workspace_id:ws.id,user_id:user.id,role:"owner"};
const members=[member,{user_id:"eva",role:"member",workspace_id:"demo",joined_at:"2026-03-01"},{user_id:"adam",role:"admin",workspace_id:"demo"},{user_id:"dan",role:"viewer",workspace_id:"demo"}];
const profiles=[profile,{id:"eva",email:"eva@example.invalid",display_name:"Eva Malá"},{id:"adam",display_name:"Adam Starý"},{id:"dan",display_name:"Daniel Černý"}]
const tasks=[{id:"task1",title:"Předat návrh",status:"todo",workspace_id:"demo",assignee_user_id:"eva"},{id:"task2",title:"Doladit výběr",status:"doing",workspace_id:"demo",assignee_user_id:"eva"}];
const tags=[{id:"blue",name:"Návrhy",color:"#2563eb",workspace_id:ws.id},{id:"red",name:"Revize",color:"#f00a45",workspace_id:ws.id}];
tasks.push({id:"deleted-task",title:"Úkol z koše",status:"deleted",workspace_id:"demo",updated_at:"2026-12-18T10:00:00Z"});
const links=[{task_id:"task1",tag_id:"blue",owner:user.id}];
window.writes=[]
export const supabase = {
 auth:{getSession:async()=>({data:{session:{user}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 channel(){return {on(){return this},subscribe(){return this}}}, removeChannel(){},
 rpc:async(method)=>({data:method==="current_user_is_system_admin"}),
 from(table) {
   const rows = ({workspace_members:members,user_profiles:profiles,tasks,tags,task_tags:links})[table]||[];
   const filters={}
   let patch,remove,create
   function result(){
     const selected=rows.filter(row=>Object.entries(filters).every(([key,v])=>row[key]===v))
     if ((patch||remove||create)&&["tags","task_tags","tasks","projects","notes"].includes(table)){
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
  for (const width of [1440, 390, 320]) {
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
          ".tr-root,.tr-row,.tr-main,.tr-tools,.zt-dialog,.tr-dialog",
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


    await page.goto(origin+"/?trash-demo=1");
    const root=page.locator(".tr-root");
    const dialog=page.getByRole("dialog");
    await root.getByRole("heading",{name:"Koš"}).waitFor();
    await snap("trash-final");
    await button("Detail · Letní kampaň",root).click();
    await snap("trash-detail-final");
    await button("Obnovit",dialog).click();
    await dialog.getByText("Vybrat fotografie pro kampaň").click();
    await dialog.getByText("Nápady na hlavní slogan").click();
    await button("Obnovit",dialog).click();
    await dialog.waitFor({state:"detached"});
    assert.equal(await root.locator(".tr-row").count(),5);
    await root.getByRole("button",{name:/Obnovené/}).click();
    assert.equal(await root.locator(".tr-row").count(),3);
    await root.locator(".tr-row").filter({hasText:"Nápady na hlavní slogan"}).getByRole("button",{name:"Vrátit",exact:true}).click();
    await button("Vrátit do koše",dialog).click();
    await dialog.waitFor({state:"detached"});
    assert.equal(await root.locator(".tr-row").count(),2);
    await root.getByRole("button",{name:/Vše/}).click();
    await root.getByLabel("Hledat v koši").fill("napady");
    assert.equal(await root.locator(".tr-row").count(),1);
    // Verify real route, mocked Supabase writes. App may redirect initial admin
    // route during role loading, so navigate via pathname hash after login.
    await page.goto(origin+"/#tags");
    await page.locator(".tg-main").first().waitFor();
    await page.evaluate(()=>location.hash="#admin");
    await page.getByRole("button",{name:/Koš/}).first().click();
    await root.getByText("Úkol z koše",{exact:true}).waitFor();
    await button("Detail · Úkol z koše",root).click();
    await button("Obnovit",dialog).click();
    await button("Obnovit",dialog).click();
    await dialog.waitFor({state:"detached"});
    await root.getByRole("button",{name:/Obnovené/}).click();
    await root.getByText("Úkol z koše",{exact:true}).waitFor();
    const writes=await page.evaluate(()=>window.writes);
    const taskWrite=writes.find(w=>w.table==="tasks"&&w.patch?.status==="todo");
    assert.equal(taskWrite.filters.workspace_id,"demo");
    assert.equal(taskWrite.filters.status,"deleted");
    await context.close();
    console.log(width,"OK");
  }
  assert.deepEqual(errors,[]);
}finally{await browser?.close();await server.close()}
