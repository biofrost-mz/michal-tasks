import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

// První spuštění (etapa 7) s falešnou Supabase, žádná živá data.
// Ověřuje průvodce (kdy se ukáže, přeskočení, uložení, chyby) a kartu První kroky.
const fixture = `

const user = {id:"u-me",email:"test@example.invalid",user_metadata:{display_name:"Jan Šíma"}};
const O=()=>globalThis.__ob||{}; const profile = {...user,display_name:"Jan Šíma",get onboarded_at(){return "onboardedAt" in O()?O().onboardedAt:"2026-01-01";}};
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
const members=[{workspaces:{...spaces[0],created_at:"2026-01-01"},workspace_id:"ws-a",user_id:user.id,get role(){return O().role||"owner";},joined_at:"2026-01-01"},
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
     if((O().empty||O().fresh)&&["projects","notes"].includes(table)) return [];
     if(O().empty&&table==="tasks") return [];
     if(O().fresh&&table==="tasks") return (data.tasks||[]).slice(0,1);
     return data[table]||[];
   };
   return new Proxy({}, {get(target,key,chain){
     if(key==="in") return (k,v)=>{f.in=v;return chain};
     if(key==="then") return async resolve=>{const b=globalThis.__boot||{}; if(table==="tasks"&&b.dataDelay) await new Promise(r=>setTimeout(r,b.dataDelay)); if(b.fail&&table!=="user_profiles") return resolve({data:null,error:{message:"Failed to fetch"}}); if(f.write&&table==="notification_preferences"&&O().failPrefs){O().failPrefs-=1;return resolve({data:null,error:{message:"Failed to fetch"}});} resolve({data:rows(),count:rows().length,error:null});};
     if(key==="maybeSingle"||key==="single")return async()=>{const b=globalThis.__boot||{}; if(table==="user_profiles"&&O().profileError) return {data:null,error:{message:"Failed to fetch"}}; if(b.fail&&table!=="user_profiles") return {data:null,error:{message:"Failed to fetch"}}; return {data:rows()[0]??null,error:null};};
     if(key==="update"||key==="upsert"||key==="insert") return (...args)=>{(O().writes||(globalThis.__ob.writes=[])).push({table,key,args:JSON.parse(JSON.stringify(args))});f.write=key;return chain;};
     return ()=>chain;
   }});
 }
};`;

const dir = "scratch/etapa7-prvni-spusteni";
await mkdir(dir, { recursive: true });
const server = await createServer({ server: { host: "127.0.0.1", port: 0, open: false }, logLevel: "error" });
let browser;
const passed = [];
const ok = (name) => { passed.push(name); console.log("✓ " + name); };
const SIZES = [{ name: "desktop", width: 1440, height: 900 }, { name: "iphone", width: 390, height: 844, mobile: true }];
const DAY = 86400000;

try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  const errors = [];

  const open = async (size, ob = {}, { local = {}, query = "" } = {}) => {
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height }, hasTouch: Boolean(size.mobile), isMobile: Boolean(size.mobile),
      deviceScaleFactor: 2, serviceWorkers: "block",
    });
    await context.addInitScript(({ ob, local }) => {
      globalThis.__ob = { writes: [], ...ob };
      if (!sessionStorage.getItem("ob-init")) {
        sessionStorage.setItem("ob-init", "1");
        localStorage.clear();
        localStorage.setItem("lastWorkspaceId", "ws-a");
        localStorage.setItem("mt3:settings", JSON.stringify({ themeMode: "dark" }));
        for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v);
      }
    }, { ob, local });
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/src/supabase.js") return route.fulfill({ contentType: "application/javascript", body: fixture });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.on("pageerror", (e) => errors.push(`${size.name}: ${e.message}`));
    await page.goto(`${origin}/${query}#dashboard`);
    await page.locator(".boot").waitFor({ state: "detached" });
    return { context, page };
  };
  const shot = async (page, name) => { await page.waitForTimeout(350); await page.screenshot({ path: `${dir}/${name}.png` }); };
  const writes = (page) => page.evaluate(() => globalThis.__ob.writes);
  const dialog = (page) => page.getByRole("dialog");

  for (const size of SIZES) {
    const S = size.name;
    // 1) Nový účet: celý průvodce s chybou uložení a novým pokusem
    {
      const { context, page } = await open(size, { onboardedAt: null, failPrefs: 1 });
      await dialog(page).getByRole("heading", { name: "Vítej v Zenteru" }).waitFor();
      assert.equal(await page.evaluate(() => document.activeElement?.id), "ob-ws", "fokus v názvu prostoru");
      await shot(page, `${S}-1-vitej`);
      await page.getByLabel("Název tvého prostoru").fill("  ");
      await page.getByRole("button", { name: "Pokračovat" }).click();
      await page.getByText("Vyplň název prostoru.").waitFor();
      await page.getByLabel("Název tvého prostoru").fill("Domácnost");
      await page.getByText("Světlý", { exact: true }).click();
      await page.waitForFunction(() => document.documentElement.classList.contains("light"), null, { timeout: 5000 });
      await page.getByRole("button", { name: "Pokračovat" }).click();
      await dialog(page).getByRole("heading", { name: "Upozornění e-mailem" }).waitFor();
      const rename = (await writes(page)).find((w) => w.table === "workspaces" && w.key === "update");
      assert.equal(rename?.args?.[0]?.name, "Domácnost");
      ok(`${S}: krok 1 hlídá název, uloží ho a hned ukáže zvolený vzhled`);
      await page.getByRole("switch").nth(1).click();
      await shot(page, `${S}-2-upozorneni`);
      await page.getByRole("button", { name: "Pokračovat" }).click();
      await page.getByText(/se nepodařilo uložit/).waitFor();
      assert.equal(await dialog(page).getByRole("heading", { name: "Upozornění e-mailem" }).count(), 1, "chyba neposunula dál");
      await shot(page, `${S}-2-chyba`);
      await page.getByRole("button", { name: "Zkusit znovu" }).click();
      await dialog(page).getByRole("heading", { name: "Hotovo" }).waitFor();
      const prefs = (await writes(page)).filter((w) => w.table === "notification_preferences").pop();
      assert.equal(prefs.args[0].email_task_reminders, true);
      assert.equal(prefs.args[0].email_daily_digest, false);
      assert.ok(!("push_task_reminders" in prefs.args[0]), "průvodce nemění push bez povolení prohlížeče");
      await page.getByText("E-maily: připomenutí").waitFor();
      await page.getByText("Prostor").first().waitFor();
      await shot(page, `${S}-3-hotovo`);
      ok(`${S}: krok 2 při chybě zůstane s Zkusit znovu, uloží jen e-maily a shrnutí odpovídá`);
      await page.getByRole("button", { name: "Začít" }).click();
      await dialog(page).waitFor({ state: "detached" });
      const ob = (await writes(page)).find((w) => w.table === "user_profiles" && w.key === "update" && w.args[0].onboarded_at);
      assert.ok(ob, "onboarded_at uloženo do profilu");
      await page.locator(".gs-card").waitFor();
      ok(`${S}: Začít uloží dokončení do profilu a ukáže kartu První kroky`);
      await page.reload();
      await page.locator(".boot").waitFor({ state: "detached" });
      await page.waitForTimeout(800);
      assert.equal(await dialog(page).count(), 0, "průvodce se vrátil po obnovení");
      ok(`${S}: po obnovení stránky se průvodce nevrátí`);
      await context.close();
    }
  }

  // 2) Přeskočení klávesou Escape
  {
    const { context, page } = await open(SIZES[0], { onboardedAt: null });
    await dialog(page).waitFor();
    await page.keyboard.press("Escape");
    await dialog(page).waitFor({ state: "detached" });
    assert.ok((await writes(page)).some((w) => w.table === "user_profiles" && w.args[0]?.onboarded_at));
    assert.ok(!(await writes(page)).some((w) => w.table === "notification_preferences"), "přeskočení nic nenastavilo");
    ok("Escape průvodce přeskočí, zapíše dokončení a nic dalšího nemění");
    await context.close();
  }

  // 3) Člen sdíleného prostoru nepřejmenovává cizí prostor
  {
    const { context, page } = await open(SIZES[1], { onboardedAt: null, role: "member" });
    await dialog(page).waitFor();
    assert.equal(await page.getByLabel("Název tvého prostoru").count(), 0);
    await page.getByText(/Jeho název mění vlastník/).waitFor();
    await page.getByRole("button", { name: "Pokračovat" }).click();
    await dialog(page).getByRole("heading", { name: "Upozornění e-mailem" }).waitFor();
    assert.ok(!(await writes(page)).some((w) => w.table === "workspaces"));
    ok("člen sdíleného prostoru nedostane pole pro přejmenování");
    await context.close();
  }

  // 4b) Úplně prázdný prostor: jen uvítání přehledu, bez druhé karty
  {
    // Původní Přehled (?dashboard=0) má uvítání „Pojďme to rozjet“, nový Přehled (etapa 6) „Začít s přehledem“.
    for (const [query, welcome] of [["?dashboard=0", "Pojďme to rozjet"], ["", "Začít s přehledem"]]) {
      const { context, page } = await open(SIZES[0], { onboardedAt: new Date(Date.now() - DAY).toISOString(), empty: true }, { query });
      await page.getByText(welcome).first().waitFor();
      assert.equal(await page.locator(".gs-card").count(), 0);
      await context.close();
    }
    ok("prázdný prostor nemá dvě uvítání najednou (původní i nový Přehled)");
  }

  // 4) Existující účet: bez průvodce i bez karty; chyba profilu: bez průvodce
  {
    const { context, page } = await open(SIZES[0], {});
    await page.waitForTimeout(800);
    assert.equal(await dialog(page).count(), 0);
    assert.equal(await page.locator(".gs-card").count(), 0);
    ok("dávno nastavený účet nevidí průvodce ani kartu");
    await context.close();
    const err = await open(SIZES[0], { onboardedAt: null, profileError: true });
    await err.page.waitForTimeout(800);
    assert.equal(await dialog(err.page).count(), 0);
    ok("když se profil nenačte, průvodce se neukáže");
    await err.context.close();
  }

  // 5) Karta První kroky: prázdný prostor, akce, zavření pro tento účet
  for (const size of SIZES) {
    const recent = new Date(Date.now() - 2 * DAY).toISOString();
    const { context, page } = await open(size, { onboardedAt: recent, fresh: true });
    const card = page.locator(".gs-card");
    await card.waitFor();
    await card.getByText("1 ze 4").waitFor();
    await page.getByText("Pojďme to rozjet").waitFor({ state: "detached" });
    await shot(page, `${size.name}-4-prvni-kroky`);
    await card.getByRole("button", { name: "Založit" }).click();
    await page.waitForFunction(() => location.hash.startsWith("#projects"));
    await page.goto(page.url().replace(/#.*/, "#dashboard"));
    await page.locator(".boot").waitFor({ state: "detached" });
    await page.locator(".gs-card").getByRole("button", { name: "Skrýt První kroky" }).click();
    await page.locator(".gs-card").waitFor({ state: "detached" });
    await page.reload();
    await page.locator(".boot").waitFor({ state: "detached" });
    await page.waitForTimeout(800);
    assert.equal(await page.locator(".gs-card").count(), 0, "karta se po zavření vrátila");
    ok(`${size.name}: karta První kroky počítá vlastní obsah, vede na stránku a zavření vydrží`);
    await context.close();
  }

  assert.deepEqual(errors, [], errors.join("\n"));
  console.log(`\nPrvní spuštění: ${passed.length} kontrol prošlo.`);
} finally {
  await browser?.close();
  await server.close();
}
