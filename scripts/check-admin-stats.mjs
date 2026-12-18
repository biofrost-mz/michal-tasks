import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

// Statistiky Administrace (etapa 8) s falešnou Supabase. Žádná živá data.
// Ověřuje: přístup jen pro správce i při přímém otevření, shodu grafů s detailem,
// filtr projektu, porovnání, K řešení, CSV a rozložení na šířkách 320–1440.
const fixture = (admin) => `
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
 auth:{getSession:async()=>({data:{session:{user}}}),getUser:async()=>({data:{user}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 channel(){return {on(){return this},subscribe(){return this}}}, removeChannel(){},
 storage:{from(){return {createSignedUrl:async()=>({data:{signedUrl:"about:blank"},error:null}),createSignedUrls:async(p)=>({data:p.map(()=>({signedUrl:"about:blank"})),error:null}),remove:async()=>({})}}},
 functions:{invoke:async()=>({data:null,error:null})},
 rpc:async(name)=>({data:name==="current_user_is_system_admin"?${admin}:false,error:null}),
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
     if(key==="then") return async resolve=>resolve({data:rows(),count:rows().length,error:null});
     if(key==="maybeSingle"||key==="single")return async()=>({data:rows()[0]??null,error:null});
     return ()=>chain;
   }});
 }
};`;

const dir = "scratch/etapa8-admin";
await mkdir(dir, { recursive: true });
const server = await createServer({ server: { host: "127.0.0.1", port: 0, open: false }, logLevel: "error" });
let browser;
const passed = [];
const ok = (name) => passed.push(name);
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  const errors = [];

  const open = async (width, admin, hash = "admin") => {
    const mobile = width < 768;
    const context = await browser.newContext({
      viewport: { width, height: 900 }, colorScheme: width === 390 ? "dark" : "light",
      hasTouch: mobile, serviceWorkers: "block", acceptDownloads: true,
    });
    await context.addInitScript(() => {
      localStorage.setItem("lastWorkspaceId", "ws-a");
      localStorage.setItem("onboardingDone", "1");
      localStorage.setItem("mt3:onboarding_done", "1");
    });
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/src/supabase.js") return route.fulfill({ contentType: "application/javascript", body: fixture(admin) });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(16000);
    page.setDefaultNavigationTimeout(45000);
    page.on("console", (m) => {
      if (m.type() === "error" && !m.text().includes("Failed to load resource")) errors.push(`${width}: ${m.text().slice(0, 300)}`);
    });
    page.on("pageerror", (e) => errors.push(`${width}: ${e.message}`));
    await page.goto(`${origin}/#${hash}`);
    await page.locator(".splash-overlay").waitFor({ state: "detached" }).catch(() => {});
    return { context, page };
  };

  // 1) Přímé otevření bez oprávnění správce
  {
    const { context, page } = await open(1240, false);
    await page.waitForTimeout(1200);
    assert.equal(await page.locator(".as-root").count(), 0, "neadmin vidí statistiky");
    assert.ok(!/#admin\b/.test(page.url()) || (await page.getByText("Přístup odepřen").count()) > 0, "neadmin zůstal na #admin bez zámku");
    ok("neadmin: #admin neotevře statistiky");
    await page.goto(`${origin}/#admin-users`);
    await page.waitForTimeout(800);
    assert.equal(await page.getByRole("heading", { name: /uživatel/i }).count(), 0);
    ok("neadmin: #admin-users neotevře správu účtů");
    await context.close();
  }

  // 2) Export diagnostiky: bez obsahu AI zadání a bez textů; žádná hláška při otevření
  {
    const { context, page } = await open(1240, true);
    await page.locator(".as-root").waitFor();
    await page.waitForTimeout(1500);
    assert.equal(await page.getByText("Databázové spojení OK").count(), 0, "hláška o latenci při otevření");
    ok("otevření Administrace bez hlášky o latenci");
    await page.evaluate(() => {
      localStorage.setItem("zentero:ai_history", JSON.stringify([
        { id: "h1", functionName: "ai-task-assist", status: "success", durationMs: 900, summary: "ODPOVED-AI-TAJNA", metadata: { inputPreview: "ZADANI-AI-TAJNE" } },
        { id: "h2", functionName: "ai-task-assist", status: "error", error: "chyba ZADANI-AI-TAJNE" },
      ]));
      localStorage.setItem("mt3:system_errors", JSON.stringify([{ id: 1, type: "x", message: "verify?token_hash=TOKEN-TAJNY", timestamp: "t", url: "https://a.cz/?invite=POZVANKA-TAJNA" }]));
    });
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export diagnostiky" }).click()]);
    const json = await readFile(await download.path(), "utf8");
    const data = JSON.parse(json);
    for (const secret of ["ZADANI-AI-TAJNE", "ODPOVED-AI-TAJNA", "TOKEN-TAJNY", "POZVANKA-TAJNA", "Úkol a1", "Web Forma", "Brief webu", "Fotografie.jpg", "Zavolat účetní"]) {
      assert.ok(!json.includes(secret), `export obsahuje ${secret}`);
    }
    assert.equal(data.counts.attachments, 3);
    assert.equal(data.counts.attachmentBytes, 5 * 1048576 + 1048576 + 204800);
    assert.equal(data.counts.tasks, 13);
    assert.deepEqual(data.ai.byFunction["ai-task-assist"], { success: 1, warning: 0, error: 1, other: 0 });
    ok("export diagnostiky bez AI zadání, textů a tokenů; přílohy ze skutečné tabulky");
    await page.getByRole("button", { name: /Diagnostika systému/ }).click();
    await page.getByText("6,2 MB").or(page.getByText("6.20 MB")).first().waitFor();
    await page.getByRole("button", { name: "Testovat" }).click();
    await page.getByText("Databázové spojení OK").waitFor();
    ok("Diagnostika: přílohy ze skutečné tabulky, ruční test latence ohlásí výsledek");
    await context.close();
  }

  for (const width of [1440, 1240, 900, 768, 390, 320]) {
    const { context, page } = await open(width, true);
    const root = page.locator(".as-root");
    await root.waitFor();
    const dlg = page.locator("dialog.as-dialog[open]");
    const found = async () => (await dlg.locator(".as-found").innerText()).match(/Zobrazeno (\d+) z (\d+)/).slice(1).map(Number);
    const closeDlg = async () => { await page.keyboard.press("Escape"); await dlg.waitFor({ state: "detached" }).catch(() => {}); await page.locator("dialog.as-dialog[open]").waitFor({ state: "hidden" }); };
    const metric = (name) => root.locator(".as-metric", { hasText: name });
    const value = async (name) => Number(await metric(name).locator("b").innerText());

    // Karty: smazané se nepočítají, archivovaný projekt ano
    assert.equal(await value("Úkoly"), 13);
    assert.equal(await value("Projekty"), 3);
    assert.equal(await value("Poznámky"), 2);
    assert.equal(await value("Přílohy"), 3);
    ok(`${width}: karty ze skutečné struktury dat`);

    await metric("Úkoly").click();
    assert.deepEqual(await found(), [13, 13]);
    await dlg.getByRole("textbox", { name: "Hledat v seznamu" }).fill("ukol a");
    assert.deepEqual(await found(), [6, 13]);
    const [download] = await Promise.all([page.waitForEvent("download"), dlg.getByRole("button", { name: "CSV" }).click()]);
    const csv = await readFile(await download.path(), "utf8");
    assert.equal(csv.split("\r\n").length, 7);
    assert.ok(csv.startsWith("\uFEFF") && csv.includes('"Úkol a1"'));
    await dlg.getByRole("button", { name: /Úkol a2/ }).click();
    await dlg.getByText("Vysoká", { exact: true }).waitFor();
    await dlg.getByRole("button", { name: "Zpět na seznam" }).click();
    await closeDlg();
    ok(`${width}: detail karty, hledání bez diakritiky a CSV`);

    // Graf = detail
    const sums = await root.locator(".as-plot button").evaluateAll((bs) => bs.reduce((s, b) => {
      const m = b.getAttribute("aria-label").match(/dokončeno (\d+), vytvořeno (\d+)/);
      return { done: s.done + +m[1], created: s.created + +m[2] };
    }, { done: 0, created: 0 }));
    const legend = async (cls) => Number(await root.locator(`.as-legend .${cls} b`).innerText());
    assert.deepEqual(sums, { done: await legend("done"), created: await legend("created") });
    assert.deepEqual(sums, { done: 4, created: 10 }); // 14 dní: dokončeno a1,a5,b2,d2; vytvořeno bez a6,b3,c1 a smazaného
    assert.equal(await root.locator(".as-legend .done small").innerText(), "+3"); // předchozí období: a6
    await root.locator(".as-plot button").last().click();
    assert.deepEqual(await found(), [5, 5]); // dnes: vytvořeno a1,b4,d2 + dokončeno a1,d2
    await closeDlg();
    await root.getByRole("button", { name: "7 dní" }).click();
    assert.equal(await root.locator(".as-plot button").count(), 7);
    ok(`${width}: součty grafu = legenda = detail dne`);

    // Stav úkolů
    const states = await root.locator(".as-numbers button b").allInnerTexts();
    assert.equal(states.map(Number).reduce((a, b) => a + b, 0), 13);
    assert.match(await root.locator(".as-ring").innerText(), /46 %/); // 6 z 13
    await root.locator(".as-numbers button", { hasText: "Čekám" }).click();
    assert.deepEqual(await found(), [2, 2]);
    await closeDlg();
    await root.locator(".as-warning .late").click();
    assert.deepEqual(await found(), [3, 3]); // a2 (+3), b1 (+6), d1 (+1)
    await closeDlg();
    ok(`${width}: stavy dávají součet a seznamy sedí`);

    // K řešení: sjednocení
    await root.getByRole("button", { name: /K řešení/ }).click();
    assert.equal(await root.locator(".as-badge").innerText(), "6"); // po termínu a2,b1,d1 · dnes/zítra a4,a3 · čekám a4,b3
    await dlg.getByRole("button", { name: /Čekám/ }).click();
    assert.deepEqual(await found(), [2, 2]);
    await closeDlg();
    ok(`${width}: K řešení počítá úkol jednou`);

    // Porovnání → filtr projektu
    await root.getByRole("button", { name: "Porovnat" }).click();
    const ranks = await dlg.locator(".as-rank-count b").allInnerTexts();
    assert.equal(ranks.length, 2, "archivovaný projekt v porovnání");
    await dlg.locator(".as-rank .as-pick", { hasText: "Web Forma" }).click();
    await page.locator("dialog.as-dialog[open]").waitFor({ state: "hidden" });
    assert.match(await root.locator(".as-scope").innerText(), /Web Forma/);
    assert.equal(await value("Úkoly"), 6);
    assert.equal(await value("Řešitelé"), 2);
    assert.equal(await value("Přílohy"), 2); // přes úkol a2 a přímo projekt
    assert.equal(await value("Poznámky"), 1);
    assert.match(await root.locator(".as-proj h2").innerText(), /Úkoly podle řešitele/);
    assert.match(await root.locator(".as-quick small").first().innerText(), /Celý prostor/);
    await snap(page, width, "projekt");
    await root.getByRole("button", { name: "Zrušit filtr projektu" }).click();
    assert.equal(await value("Úkoly"), 13);
    ok(`${width}: porovnání vybere projekt a filtr mění karty`);

    await root.getByRole("button", { name: "14 dní" }).click();
    await snap(page, width, "admin");
    await root.getByRole("button", { name: /K řešení/ }).click();
    await snap(page, width, "kreseni");
    await closeDlg();

    // Otevřít úkol z detailu
    await root.locator(".as-warning .high").click();
    await dlg.getByRole("button", { name: /Úkol a2/ }).click();
    await dlg.getByRole("button", { name: "Otevřít úkol" }).click();
    await page.locator("dialog.as-dialog[open]").waitFor({ state: "hidden" });
    ok(`${width}: z detailu se otevře úkol`);
    await context.close();
  }
  assert.deepEqual(errors, []);
  ok("bez chyb v konzoli");
} finally {
  await browser?.close();
  await server.close();
}

async function snap(page, width, label) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${dir}/${label}${width}.png`, fullPage: label === "admin" });
  const bad = await page.evaluate(() => [...document.querySelectorAll(".as-root, .as-root *, .as-dialog, .as-dialog *")]
    .filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > innerWidth + 1 || r.left < -1); })
    .map((e) => e.className?.baseVal ?? e.className).slice(0, 5));
  assert.deepEqual(bad, [], `${label}${width} přetéká: ${bad.join(", ")}`);
  assert.ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), `${label}${width} vodorovný posuv`);
}

for (const p of passed) console.log(`✓ ${p}`);
console.log(`\nStatistiky Administrace: ${passed.length} kontrol prošlo.`);
