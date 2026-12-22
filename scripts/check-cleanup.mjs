import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

// Týdenní úklid a AI třídění v novém stylu (etapa 9), falešná Supabase a falešná AI.
const fixture = `

const user = {id:"u-me",email:"test@example.invalid",user_metadata:{display_name:"Jan Šíma"}};
const profile = {...user,display_name:"Jan Šíma",onboarded_at:"2026-01-01"};
const DAY = 86400000;
const at = (d, h = 10) => { const x = new Date(); x.setHours(h, 0, 0, 0); return new Date(x.getTime() - d * DAY).toISOString(); };
const day = (d) => at(d).slice(0, 10);
const local = (d) => { const x = new Date(Date.now() - d * DAY); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); };
const t = (id, project, status, created, extra = {}) => ({ id, title: "Úkol " + id, status, project_id: project, created_at: at(created), completed_at: status === "done" ? at(extra.doneAgo ?? created) : null, workspace_id: "ws-a", owner: user.id, created_by: user.id, position: 0, priority: extra.priority || "medium", due_date: extra.due != null ? local(extra.due) : null, assignee_user_id: extra.who || null });
const tasks = [
  t("a1","p1","done",0,{doneAgo:0,who:"u-me"}), t("a2","p1","todo",1,{due:3,priority:"high",who:"u-eva"}), t("a3","p1","doing",2,{due:-1,who:"u-me"}),
  t("a4","p1","waiting",3,{due:0}), t("a5","p1","done",5,{doneAgo:2,who:"u-eva"}), t("a6","p1","done",16,{doneAgo:15}),
  t("b1","p2","todo",4,{due:6,priority:"high"}), t("b2","p2","done",8,{doneAgo:6}), t("b3","p2","waiting",20), t("b4","p2","todo",0),
  t("c1","p3","done",40,{doneAgo:35}), t("d1",null,"todo",1,{due:1}), t("d2",null,"done",0,{doneAgo:0}),
  {...t("x1","p1","deleted",0)},
];
const data = {
  projects:[{id:"p1",name:"Web Forma",description:"[color:#5ab0ff]",status:"active",workspace_id:"ws-a",owner:user.id,position:0},
            {id:"p2",name:"Kavárna Vlnka s velmi dlouhým názvem projektu",status:"active",workspace_id:"ws-a",owner:user.id,position:1},
            {id:"p3",name:"Podzimní kampaň",status:"archived",workspace_id:"ws-a",owner:user.id,position:2}],
  tasks,
  quick_todos:[{id:"q1",text:"Zavolat účetní",done:false,workspace_id:"ws-a"},{id:"q2",text:"Koupit papír",done:true,workspace_id:"ws-a"},{id:"q3",text:"Vrátit knihu",done:true,workspace_id:"ws-a"}],
  notes:[{id:"n1",title:"Brief webu",content:"<p>Text poznámky</p>",primary_project_id:"p1",workspace_id:"ws-a",status:"draft",tags:["design"]},
         {id:"n2",title:"Menu",content:"Ceník",primary_project_id:"p2",workspace_id:"ws-a",status:"draft",tags:[]}],
  attachments:[
    {id:"f1",name:"Fotografie.jpg",size:5*1048576,task_id:"a2",workspace_id:"ws-a",storage_path:"x/1"},
    {id:"f2",name:"Smlouva.pdf",size:1048576,note_id:"n2",workspace_id:"ws-a",storage_path:"x/2"},
    {id:"f3",name:"Logo.png",size:204800,project_id:"p1",workspace_id:"ws-a",storage_path:"x/3"}],
  tags:[],
};
const spaces=[{id:"ws-a",name:"Studio Forma"}];
const members=[{workspaces:{...spaces[0],created_at:"2026-01-01"},workspace_id:"ws-a",user_id:user.id,role:"owner",joined_at:"2026-01-01"},
               {workspaces:{...spaces[0],created_at:"2026-01-01"},workspace_id:"ws-a",user_id:"u-eva",role:"member",joined_at:"2026-01-01"}];
const profiles=[profile,{id:"u-eva",display_name:"Eva Malá",email:"eva@example.invalid"}];
export const supabase = {
 auth:{getSession:async()=>{const b=globalThis.__boot||{}; if(b.sessionDelay) await new Promise(r=>setTimeout(r,b.sessionDelay)); return {data:{session:b.noSession?null:{user}},error:null};},getUser:async()=>({data:{user}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 channel(){return {on(){return this},subscribe(){return this}}}, removeChannel(){},
 storage:{from(){return {createSignedUrl:async()=>({data:{signedUrl:"about:blank"},error:null}),createSignedUrls:async(p)=>({data:p.map(()=>({signedUrl:"about:blank"})),error:null}),remove:async()=>({})}}},
 functions:{invoke:async(name,opts)=>{(globalThis.__calls||(globalThis.__calls=[])).push({name,body:JSON.parse(JSON.stringify(opts?.body||null))}); const h=globalThis.__ai; return h?h(name,opts?.body):{data:null,error:null};}},
 rpc:async(name)=>(globalThis.__boot?.fail&&name!=="current_user_is_system_admin"?{data:null,error:{message:"Failed to fetch"}}:{data:false,error:null}),
 from(table) {
   const f={};
   const rows=()=>{
     if(table==="workspace_members") return members.map(m=>({...m,user_profiles:profiles.find(p=>p.id===m.user_id)}));
     if(table==="user_profiles") return f.in?profiles.filter(p=>f.in.includes(p.id)):[profile];
     if(table==="app_error_logs") return [];
     if(table==="tasks"&&globalThis.__stale) return (data.tasks||[]).concat(globalThis.__stale);
     return data[table]||[];
   };
   return new Proxy({}, {get(target,key,chain){
     if(key==="update") return (...a)=>{(globalThis.__writes||(globalThis.__writes=[])).push({table,args:JSON.parse(JSON.stringify(a))});return chain;};
     if(key==="in") return (k,v)=>{f.in=v;return chain};
     if(key==="then") return async resolve=>{const b=globalThis.__boot||{}; if(table==="tasks"&&b.dataDelay) await new Promise(r=>setTimeout(r,b.dataDelay)); if(b.fail&&table!=="user_profiles") return resolve({data:null,error:{message:"Failed to fetch"}}); resolve({data:rows(),count:rows().length,error:null});};
     if(key==="maybeSingle"||key==="single")return async()=>{const b=globalThis.__boot||{}; if(b.fail&&table!=="user_profiles") return {data:null,error:{message:"Failed to fetch"}}; return {data:rows()[0]??null,error:null};};
     return ()=>chain;
   }});
 }
};`;
const dir = "scratch/etapa9-uklid";
await mkdir(dir, { recursive: true });
const server = await createServer({ server: { host: "127.0.0.1", port: 0, open: false }, logLevel: "error" });
const passed = [];
const ok = (n) => { passed.push(n); console.log("✓ " + n); };
let browser;
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  const errors = [];
  for (const size of [{ name: "desktop", width: 1440, height: 900 }, { name: "iphone", width: 390, height: 844, mobile: true }]) {
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, isMobile: !!size.mobile, hasTouch: !!size.mobile, deviceScaleFactor: 2, serviceWorkers: "block" });
    await context.addInitScript(() => {
      localStorage.setItem("lastWorkspaceId", "ws-a");
      localStorage.setItem("mt3:onboarding_done:u-me", "2026-01-01T00:00:00.000Z");
      localStorage.setItem("mt3:settings", JSON.stringify({ themeMode: "dark" }));
      const old = (d) => new Date(Date.now() - d * 86400000).toISOString();
      globalThis.__stale = [
        { id: "s1", title: "Objednat servis kotle", status: "todo", created_at: old(30), updated_at: old(30), workspace_id: "ws-a", owner: "u-me", position: 0 },
        { id: "s2", title: "Zrušit staré předplatné", status: "todo", project_id: "p1", created_at: old(60), updated_at: old(60), workspace_id: "ws-a", owner: "u-me", position: 0 },
      ];
      globalThis.__ai = (name, body) => {
        if (body?.action === "cleanup_review") return { data: { result: JSON.stringify([{ id: "s2", verdict: "delete", reason: "Předplatné už nepoužíváš" }, { id: "neznamy", verdict: "done" }]) }, error: null };
        if (body?.action === "triage_inbox") return { data: { result: JSON.stringify([{ id: "s1", suggestedProject: "Web Forma", priority: "high", reason: "Souvisí s domem" }]) }, error: null };
        return { data: null, error: null };
      };
    });
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/src/supabase.js") return route.fulfill({ contentType: "application/javascript", body: fixture });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.on("pageerror", (e) => errors.push(`${size.name}: ${e.message}`));
    // Týdenní revize z etapy 6 je samostatný pilot (test:review); tady se ověřuje úklid bez něj.
    await page.goto(`${origin}/?review=0#dashboard`);
    await page.locator(".boot").waitFor({ state: "detached" });

    // Týdenní úklid
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("openWeeklyCleanup")));
    const wc = page.getByRole("dialog", { name: "Týdenní úklid" });
    await wc.waitFor();
    await wc.getByText("Objednat servis kotle").waitFor();
    await wc.getByText("Zrušit staré předplatné").waitFor();
    assert.equal(await wc.getByText(/[🧹✅☀️😴🗓👍🗑✨]/u).count(), 0, "žádné emoji");
    await wc.getByRole("button", { name: "Doporučení AI" }).click();
    await wc.locator(".wc-tip").getByText("Do koše").waitFor();
    {
      const toastBox = await page.locator(".toast-item").last().boundingBox();
      const actionsBox = await wc.locator(".zt-actions").boundingBox();
      const overlap = toastBox && actionsBox && toastBox.y < actionsBox.y + actionsBox.height && toastBox.y + toastBox.height > actionsBox.y;
      assert.ok(!overlap, "oznámení zakrývá tlačítka dialogu");
    }
    const call = await page.evaluate(() => globalThis.__calls.find((c) => c.body?.action === "cleanup_review"));
    assert.ok(call.body.tasks.every((t) => !("description" in t)), "AI nedostane popis úkolu");
    if (size.mobile) {
      const box = await wc.boundingBox();
      assert.ok(Math.abs(box.x - 8) <= 1 && Math.abs(box.width - size.width + 16) <= 2, `spodní okno má na obou stranách okraj 8 px (${box.x}, ${box.width})`);
    }
    const trashColor = await wc.locator(".wc-trash").first().evaluate((el) => getComputedStyle(el).color);
    const danger = await wc.evaluate((el) => { const p = document.createElement("span"); p.style.color = "var(--zt-danger)"; el.append(p); const c = getComputedStyle(p).color; p.remove(); return c; });
    assert.equal(trashColor, danger, "Do koše v barvě nebezpečí");
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${dir}/${size.name}-uklid.png` });
    ok(`${size.name}: týdenní úklid v novém stylu, doporučení AI jen ke známým úkolům`);

    await wc.getByRole("group", { name: /Objednat servis kotle/ }).getByRole("button", { name: "+7 dní" }).click();
    await wc.getByText("Objednat servis kotle").waitFor({ state: "detached" });
    await page.locator(".toast-item").filter({ hasText: "Odloženo o 7 dní" }).waitFor();
    await wc.getByRole("button", { name: "Ponechat vše" }).click();
    await page.locator(".toast-item").filter({ hasText: "Úkol ponechán" }).waitFor();
    assert.equal(await page.locator(".toast-item").filter({ hasText: "ponechán" }).count(), 1, "jedno oznámení za Ponechat vše");
    await wc.getByText("Čisto").waitFor();
    await page.keyboard.press("Escape");
    await wc.waitFor({ state: "detached" });
    ok(`${size.name}: odložení, Ponechat vše s jedním oznámením, Escape zavře`);

    // AI třídění
    await page.evaluate(() => window.dispatchEvent(new CustomEvent("openAiTriage")));
    const tr = page.getByRole("dialog", { name: "Roztřídit úkoly pomocí AI" });
    await tr.waitFor();
    await tr.getByText("chybí projekt a priorita").first().waitFor();
    await tr.getByRole("button", { name: "Navrhnout pomocí AI" }).click();
    await tr.getByText("Priorita vysoká").waitFor();
    await tr.getByText("Web Forma").waitFor();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${dir}/${size.name}-trideni.png` });
    await page.evaluate(() => { globalThis.__writes = []; });
    await tr.getByRole("button", { name: "Použít vybrané (1)" }).click();
    await tr.waitFor({ state: "detached" });
    await page.locator(".toast-item").filter({ hasText: "Doplněno: 1 úkol" }).waitFor();
    const w = await page.evaluate(() => globalThis.__writes.filter((x) => x.table === "tasks"));
    assert.ok(w.some((x) => x.args[0]?.priority === "high" && x.args[0]?.project_id === "p1"), `zápis úkolu ${JSON.stringify(w)}`);
    ok(`${size.name}: AI třídění v novém stylu doplní vybrané údaje`);
    await context.close();
  }
  assert.deepEqual(errors, [], errors.join("\n"));
  console.log(`\nTýdenní úklid a AI třídění: ${passed.length} kontrol prošlo.`);
} finally {
  await browser?.close();
  await server.close();
}
