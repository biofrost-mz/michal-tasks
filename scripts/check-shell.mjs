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
    tasks:[{id:"t1",title:"Odeslat nabídku",status:"todo",priority:"high",due_date:today,workspace_id:"ws-a",owner:user.id,position:0},
           {id:"t2",title:"Zkontrolovat faktury",status:"todo",priority:"medium",workspace_id:"ws-a",owner:user.id,position:1}],
    quick_todos:[{id:"q1",text:"Zavolat účetní",done:false,workspace_id:"ws-a",owner:user.id}],
  },
  "ws-b": {
    projects:[], tasks:[{id:"t9",title:"Koupit mléko",status:"todo",priority:"low",workspace_id:"ws-b",owner:user.id,position:0}], quick_todos:[],
  },
};
const members = spaces.map(ws=>({workspaces:{...ws,created_at:"2026-01-01"},workspace_id:ws.id,user_id:user.id,role:ws.id==="ws-a"?"owner":"member",joined_at:"2026-01-01"}));
export const supabase = {
 auth:{getSession:async()=>({data:{session:{user}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 channel(){return {on(){return this},subscribe(){return this}}}, removeChannel(){},
 rpc:async()=>({data:false}),
 from(table) {
   const f={};
   const rows=()=>{
     if(table==="workspace_members") return f.workspace_id?members.filter(m=>m.workspace_id===f.workspace_id).map(m=>({...m,user_profiles:profile})):members;
     if(table==="user_profiles") return [profile];
     const ws=f.workspace_id; return ws&&data[ws]?.[table]?data[ws][table]:[];
   };
   return new Proxy({}, {get(target,key,chain){
     if(key==="eq") return (k,v)=>{f[k]=v;return chain};
     if(key==="then") return async resolve=>resolve({data:rows(),count:rows().length,error:null});
     if(key==="maybeSingle"||key==="single")return async()=>({data:rows()[0]??null,error:null});
     return ()=>chain;
   }});
 }
};`;

const dir = "scratch/etapa3-shell";
await mkdir(dir, { recursive: true });
const server = await createServer({ server: { host: "127.0.0.1", port: 0, open: false }, logLevel: "error" });
let browser;
const results = [];
const ok = (name) => { results.push(name); };
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  const errors = [];
  for (const width of [1440, 1240, 900, 768, 767, 390, 320]) {
    const mobile = width < 768;
    const context = await browser.newContext({
      viewport: { width, height: 900 }, colorScheme: width === 390 ? "dark" : "light",
      hasTouch: mobile, serviceWorkers: "block",
    });
    await context.addInitScript(() => {
      localStorage.setItem("lastWorkspaceId", "ws-a");
      localStorage.setItem("onboardingDone", "1");
    });
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/src/supabase.js")
        return route.fulfill({ contentType: "application/javascript", body: fixture });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(16000);
    page.setDefaultNavigationTimeout(45000);
    page.on("console", (m) => {
      if (m.type() === "error" && !m.text().includes("Failed to load resource")) errors.push(`${width}: ${m.text().slice(0, 300)}`);
    });
    page.on("pageerror", (e) => errors.push(`${width}: ${e.message}`));
    const overflow = () => page.evaluate(() => {
      const bad = [...document.querySelectorAll(".zs-rail,.zs-top,.zs-mtop,.zs-dock,.zs-pop,.zs-sheet")]
        .filter((e) => e.getBoundingClientRect().right > innerWidth + 1 || (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== "auto"))
        .map((e) => e.className);
      return { bad, doc: document.documentElement.scrollWidth > innerWidth + 1 };
    });
    const snap = async (label) => {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(320); // doběh animace nabídek
      await page.screenshot({ path: `${dir}/${label}${width}.png` });
      const o = await overflow();
      assert.deepEqual(o, { bad: [], doc: false }, `${label}${width} přetéká ${JSON.stringify(o)}`);
    };

    await page.goto(origin + "/#dashboard");
    await page.locator(".splash-overlay").waitFor({ state: "detached" }).catch(() => {});
    const top = page.locator(mobile ? ".zs-mtop" : ".zs-top");
    await top.waitFor();
    await page.getByRole("button", { name: /Studio Forma/ }).first().waitFor();
    await snap("dashboard");
    ok(`${width}: obal se vykreslí bez přetečení`);

    // Navigace
    if (!mobile) {
      const nav = page.getByRole("navigation", { name: "Hlavní navigace" });
      await nav.getByRole("button", { name: /Úkoly/ }).click();
      await page.waitForFunction(() => location.hash.startsWith("#tasks"), null, { timeout: 4000 }).catch(async (e) => {
        console.log("hash:", await page.evaluate(() => location.hash), errors);
        await page.screenshot({ path: `${dir}/fail${width}.png` });
        throw e;
      });
      assert.equal(await nav.getByRole("button", { name: /Úkoly/ }).getAttribute("aria-current"), "page");
      if (width >= 1024) assert.match(await nav.getByRole("button", { name: /Úkoly/ }).innerText(), /2/);
      else assert.equal(await page.locator(".zs-rail").evaluate((e) => e.getBoundingClientRect().width), 76, "tablet má úzký panel");
      ok(`${width}: panel přepne stránku a označí aktivní položku`);
      await page.evaluate(() => document.activeElement?.blur()); // Úkoly si fokusují pole pro rychlé přidání
      await page.keyboard.press("g");
      await page.keyboard.press("n");
      await page.waitForFunction(() => location.hash.startsWith("#notes"));
      ok(`${width}: zkratka g n otevře poznámky`);
    } else {
      const dock = page.getByRole("navigation", { name: "Rychlá navigace" });
      await dock.getByRole("button", { name: "Úkoly" }).click();
      await page.waitForFunction(() => location.hash.startsWith("#tasks"));
      await dock.getByRole("button", { name: "Více" }).click();
      const sheet = page.getByRole("dialog", { name: "Více" });
      await sheet.waitFor();
      await snap("more");
      await sheet.getByRole("button", { name: /Poznámky/ }).click();
      await page.waitForFunction(() => location.hash.startsWith("#notes"));
      await sheet.waitFor({ state: "detached" });
      assert.equal(await dock.getByRole("button", { name: "Více" }).getAttribute("aria-current"), "page");
      ok(`${width}: mobilní lišta a nabídka Více přepínají stránky`);
      const dockBox = await page.locator(".mobile-nav-surface").boundingBox();
      assert.ok(dockBox.height >= 44 && dockBox.y + dockBox.height <= 900 + 1 && dockBox.y + dockBox.height >= 900 - 40, `lišta musí být dole a celá vidět ${JSON.stringify(dockBox)}`);
      assert.equal(await page.locator(".zs-dock").evaluate((e) => getComputedStyle(e).position), "fixed");
      ok(`${width}: mobilní lišta je celá v okně`);
    }

    // Přepnutí prostoru
    await page.getByRole("button", { name: /Studio Forma/ }).first().click();
    const menu = page.getByRole("dialog", { name: "Pracovní prostory" });
    await menu.waitFor();
    await snap("space");
    await menu.getByRole("button", { name: /Domácnost/ }).click();
    await page.getByRole("button", { name: /Domácnost/ }).first().waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem("lastWorkspaceId")), "ws-b");
    ok(`${width}: přepínač prostoru přepne a uloží volbu`);
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press("g");
    await page.keyboard.press("t");
    await page.waitForFunction(() => location.hash.startsWith("#tasks"));
    await page.getByText("Koupit mléko").first().waitFor();
    assert.equal(await page.getByText("Odeslat nabídku").count(), 0, "úkol z jiného prostoru nesmí být vidět");
    ok(`${width}: po přepnutí jsou vidět jen data nového prostoru`);

    // Escape zavře nabídku a vrátí fokus
    const spaceBtn = page.getByRole("button", { name: /Domácnost/ }).first();
    await spaceBtn.click();
    await menu.waitFor();
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "detached" });
    assert.ok(await spaceBtn.evaluate((el) => el === document.activeElement), "fokus se má vrátit na přepínač");
    ok(`${width}: Escape zavře nabídku a vrátí fokus`);

    if (!mobile) {
      await page.getByRole("button", { name: "Účet a nastavení" }).click();
      const um = page.getByRole("dialog", { name: "Účet a nastavení" });
      await um.waitFor();
      await snap("user");
      await um.getByRole("button", { name: /Klávesové zkratky/ }).waitFor();
      await page.keyboard.press("Escape");
      ok(`${width}: nabídka účtu se otevře a zavře`);
    }
    await context.close();
  }
  assert.deepEqual(errors, [], "chyby v konzoli:\n" + errors.join("\n"));
  for (const r of results) console.log("✓", r);
  console.log(`\nObal etapy 3: ${results.length} kontrol prošlo.`);
} finally {
  await browser?.close();
  await server.close();
}
