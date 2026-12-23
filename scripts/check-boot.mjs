import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

// Vstup do aplikace (etapa 7) s falešnou Supabase, žádná živá data.
// Ověřuje: rychlý start bez umělého čekání a bez blikání přihlašovacího formuláře,
// pomalé ověření přihlášení vs. pomalé načítání dat, chybu s novým pokusem,
// offline bez dat vs. offline s načtenými daty. Snímky = návrh pro desktop i iPhone.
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
 functions:{invoke:async()=>({data:null,error:null})},
 rpc:async(name)=>(globalThis.__boot?.fail&&name!=="current_user_is_system_admin"?{data:null,error:{message:"Failed to fetch"}}:{data:false,error:null}),
 from(table) {
   const f={};
   const rows=()=>{
     if(table==="workspace_members") return members.map(m=>({...m,user_profiles:profiles.find(p=>p.id===m.user_id)}));
     if(table==="user_profiles") return f.in?profiles.filter(p=>f.in.includes(p.id)):[profile];
     if(table==="app_error_logs") return [];
     return data[table]||[];
   };
   return new Proxy({}, {get(target,key,chain){
     if(key==="in") return (k,v)=>{f.in=v;return chain};
     if(key==="then") return async resolve=>{const b=globalThis.__boot||{}; if(table==="tasks"&&b.dataDelay) await new Promise(r=>setTimeout(r,b.dataDelay)); if(b.fail&&table!=="user_profiles") return resolve({data:null,error:{message:"Failed to fetch"}}); resolve({data:rows(),count:rows().length,error:null});};
     if(key==="maybeSingle"||key==="single")return async()=>{const b=globalThis.__boot||{}; if(b.fail&&table!=="user_profiles") return {data:null,error:{message:"Failed to fetch"}}; return {data:rows()[0]??null,error:null};};
     return ()=>chain;
   }});
 }
};`;

const dir = "scratch/etapa7-start";
await mkdir(dir, { recursive: true });
const server = await createServer({ server: { host: "127.0.0.1", port: 0, open: false }, logLevel: "error" });
let browser;
const passed = [];
const ok = (name) => { passed.push(name); console.log("✓ " + name); };
const SIZES = [{ name: "desktop", width: 1440, height: 900 }, { name: "iphone", width: 390, height: 844, mobile: true }];

try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  const errors = [];

  const open = async (size, boot = {}, { theme = "dark", blockApp = false, settings = null } = {}) => {
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height }, hasTouch: Boolean(size.mobile), isMobile: Boolean(size.mobile),
      deviceScaleFactor: 2, serviceWorkers: "block",
    });
    await context.addInitScript(({ boot, theme, settings }) => {
      globalThis.__boot = boot;
      globalThis.__online = boot.offline ? false : true;
      Object.defineProperty(Navigator.prototype, "onLine", { configurable: true, get: () => globalThis.__online });
      localStorage.setItem("lastWorkspaceId", "ws-a");
      localStorage.setItem("mt3:onboarding_done", "1");
      localStorage.setItem("mt3:settings", JSON.stringify(settings || { themeMode: theme }));
      // Záznam všech textů startovací obrazovky (rychlý start nesmí ukázat stav ani formulář).
      globalThis.__seen = new Set();
      new MutationObserver(() => {
        const b = document.querySelector(".boot-status");
        if (b && b.textContent) globalThis.__seen.add(b.textContent);
        if (document.querySelector('input[type="password"]')) globalThis.__seen.add("FORMULÁŘ");
      }).observe(document, { subtree: true, childList: true, characterData: true });
    }, { boot, theme, settings });
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (blockApp && url.pathname === "/src/main.jsx") return; // nikdy neodpoví: zůstane statický start
      if (url.pathname === "/src/supabase.js") return route.fulfill({ contentType: "application/javascript", body: fixture });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.on("pageerror", (e) => errors.push(`${size.name}: ${e.message}`));
    await page.goto(`${origin}/#dashboard`, { waitUntil: blockApp ? "commit" : "load" });
    return { context, page };
  };
  const shot = async (page, name) => { await page.waitForTimeout(450); await page.screenshot({ path: `${dir}/${name}.png` }); };
  const ready = (page) => page.locator(".boot").waitFor({ state: "detached" });

  for (const size of SIZES) {
    // 0) Statický start před načtením JS (stejný vzhled jako React)
    {
      const { context, page } = await open(size, {}, { blockApp: true });
      await page.locator(".boot .boot-logo").waitFor();
      await page.waitForTimeout(400);
      await shot(page, `${size.name}-0-staticky`);
      const bg = await page.evaluate(() => getComputedStyle(document.querySelector(".boot")).backgroundColor);
      assert.equal(bg, "rgb(20, 23, 25)");
      ok(`${size.name}: statický start před JS v tmavém motivu`);
      await context.close();
      const light = await open(size, {}, { blockApp: true, theme: "light" });
      await light.page.locator(".boot .boot-logo").waitFor();
      assert.equal(await light.page.evaluate(() => getComputedStyle(document.querySelector(".boot")).backgroundColor), "rgb(248, 250, 249)");
      await light.page.waitForTimeout(300);
      await shot(light.page, `${size.name}-0-staticky-svetly`);
      ok(`${size.name}: statický start respektuje světlý motiv`);
      await light.context.close();
    }

    // 1) Rychlý start: bez stavu, bez formuláře, bez umělého čekání
    {
      const { context, page } = await open(size);
      const t0 = Date.now();
      await ready(page);
      const seen = await page.evaluate(() => [...globalThis.__seen]);
      assert.ok(!seen.includes("FORMULÁŘ"), "blikl přihlašovací formulář");
      assert.ok(!seen.some((t) => /Ověřuji|Načítám/.test(t)), `rychlý start ukázal stav: ${seen}`);
      await page.waitForTimeout(300);
      await shot(page, `${size.name}-1-pripraveno`);
      ok(`${size.name}: rychlý start bez blikání formuláře a bez stavového textu (${Date.now() - t0} ms po načtení stránky)`);
      await context.close();
    }

    // 2) Pomalé ověření přihlášení
    {
      const { context, page } = await open(size, { sessionDelay: 6000 });
      await page.locator('[data-boot="auth"]').waitFor();
      await page.getByText("Ověřuji přihlášení…").waitFor();
      await page.getByText(/přihlášení trvá déle/).waitFor({ timeout: 8000 });
      await shot(page, `${size.name}-2-pomale-prihlaseni`);
      assert.equal(await page.locator('input[type="password"]').count(), 0);
      await ready(page);
      ok(`${size.name}: pomalé přihlášení má vlastní text a pak doběhne`);
      await context.close();
    }

    // 3) Pomalé načítání dat
    {
      const { context, page } = await open(size, { dataDelay: 6000 });
      await page.locator('[data-boot="data"]').waitFor();
      await page.getByText("Načítám tvůj prostor…").waitFor();
      await page.getByText(/dat trvá déle/).waitFor({ timeout: 8000 });
      await shot(page, `${size.name}-3-pomala-data`);
      await ready(page);
      ok(`${size.name}: pomalé načítání dat se liší od přihlášení`);
      await context.close();
    }

    // 4) Chyba načtení: žádný prázdný prostor, nový pokus
    {
      const { context, page } = await open(size, { fail: true });
      await page.getByText("Data se nepodařilo načíst").waitFor();
      await page.getByText(/Podrobnosti:/).waitFor();
      await shot(page, `${size.name}-4-chyba`);
      assert.equal(await page.locator('[data-boot="error"]').count(), 1);
      await page.evaluate(() => { globalThis.__boot.fail = false; });
      await page.getByRole("button", { name: "Zkusit znovu" }).click();
      await ready(page);
      ok(`${size.name}: chyba načtení nabídne Zkusit znovu a pak načte prostor`);
      await context.close();
    }

    // 5) Offline bez dat: jiný stav než chyba; po připojení se načte samo
    {
      const { context, page } = await open(size, { fail: true, offline: true });
      await page.locator('[data-boot="offline"]').waitFor();
      await page.getByText("Jsi offline").waitFor();
      await shot(page, `${size.name}-5-offline-bez-dat`);
      await page.evaluate(() => { globalThis.__boot.fail = false; globalThis.__online = true; window.dispatchEvent(new Event("online")); });
      await ready(page);
      ok(`${size.name}: offline bez dat má vlastní stav a po připojení se načte samo`);
      await context.close();
    }

    // 6) Offline s načtenými daty: lišta s časem, neslibuje uložení
    {
      const { context, page } = await open(size);
      await ready(page);
      await page.evaluate(() => { globalThis.__online = false; window.dispatchEvent(new Event("offline")); });
      const banner = page.locator(".offline-banner");
      await banner.waitFor();
      const text = await banner.textContent();
      assert.match(text, /Bez připojení · data z \d{1,2}:\d{2} · změny teď nejde uložit/);
      assert.doesNotMatch(text, /uloží/);
      await shot(page, `${size.name}-6-offline-s-daty`);
      ok(`${size.name}: offline s daty ukáže čas dat a neslibuje uložení`);
      await context.close();
    }
  }

  // 7) Zaseknutý start nabídne nové načtení
  {
    const { context, page } = await open(SIZES[1], { sessionDelay: 30000 });
    await page.getByRole("button", { name: "Načíst znovu" }).waitFor({ timeout: 16000 });
    await shot(page, "iphone-7-zaseknuto");
    ok("po 12 s čekání nabídne Načíst znovu");
    await context.close();
  }

  // 7b) Barva startu odpovídá akcentu aplikace (tokeny --zt-action v src/design/tokens.css)
  {
    const tokens = await readFile("src/design/tokens.css", "utf8");
    const pick = (re) => { const m = tokens.match(re); return m ? [m[1], m[2]] : null; };
    const expected = (accent) =>
      pick(new RegExp(`\\[data-accent="${accent}"\\]\\s*\\{\\s*--zt-action:\\s*light-dark\\((#[0-9a-f]{6}),\\s*(#[0-9a-f]{6})\\)`, "i")) ||
      pick(/--zt-action:\s*light-dark\((#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)/i);
    const cases = [
      { name: "bez nastavení = jantarová", settings: {}, accent: "amber", mode: "dark" },
      { name: "uložená modrá (sky) ve světlém", settings: { themeMode: "light", accent: "sky" }, accent: "blue", mode: "light" },
      { name: "zelená nového stylu u účtu", settings: { themeMode: "dark", accent: "emerald", "zentero.ui.v1": { u1: { accent: "green" } } }, accent: "green", mode: "dark" },
      { name: "rozšíření nesouhlasí se starým klíčem", settings: { themeMode: "light", accent: "violet", "zentero.ui.v1": { u1: { accent: "green" } } }, accent: "violet", mode: "light" },
    ];
    for (const c of cases) {
      const { context, page } = await open(SIZES[0], {}, { blockApp: true, settings: c.settings });
      await page.locator(".boot .boot-logo").waitFor();
      const got = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--boot-action").trim().toLowerCase());
      const want = expected(c.accent)[c.mode === "light" ? 0 : 1].toLowerCase();
      assert.equal(got, want, `${c.name}: ${got} ≠ ${want}`);
      await context.close();
    }
    ok("barva startu odpovídá akcentu aplikace (jantarová, modrá, zelená, fialová)");
  }

  // 8) Bez přihlášení: rovnou přihlašovací formulář, žádné načítání dat
  {
    const { context, page } = await open(SIZES[0], { noSession: true });
    await page.locator('input[type="password"], input[type="email"]').first().waitFor();
    assert.equal(await page.locator(".boot").count(), 0);
    ok("bez přihlášení ukáže formulář");
    await context.close();
  }

  assert.deepEqual(errors, [], errors.join("\n"));
  console.log(`\nVstup do aplikace: ${passed.length} kontrol prošlo.`);
} finally {
  await browser?.close();
  await server.close();
}
