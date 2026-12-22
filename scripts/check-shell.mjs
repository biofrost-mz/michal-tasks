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
    projects:[], tasks:[{id:"t9",title:"Koupit mléko",status:"todo",priority:"low",workspace_id:"ws-b",owner:user.id,position:0},
      {id:"t8",title:"Pomalý úkol",status:"todo",priority:"low",workspace_id:"ws-b",owner:user.id,position:1}], quick_todos:[],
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
     if(f.in&&f.ilike){
       const col=f.ilike?.[0]; const re=f.ilike?new RegExp(f.ilike[1].replace(/^%|%$/g,"").replace(/[.*+?^\${}()|[\]\\]/g,"\\$&"),"i"):null;
       return f.in.flatMap(ws=>data[ws]?.[table]||[]).filter(r=>r.status!=="deleted"&&(!re||re.test(r[col]||"")));
     }
     if(table==="workspace_members") return f.workspace_id?members.filter(m=>m.workspace_id===f.workspace_id).map(m=>({...m,user_profiles:profile})):members;
     if(table==="user_profiles") return [profile];
     const ws=f.workspace_id; return ws&&data[ws]?.[table]?data[ws][table]:[];
   };
   return new Proxy({}, {get(target,key,chain){
     if(key==="eq") return (k,v)=>{f[k]=v;return chain};
     if(key==="in") return (k,v)=>{f.in=v;return chain};
     if(key==="ilike") return (k,v)=>{f.ilike=[k,v];window.searchCalls=(window.searchCalls||0)+1;return chain};
     if(key==="limit"&&f.ilike) return async()=>{ if(/pomal/i.test(f.ilike[1])) await new Promise(r=>setTimeout(r,1500)); return {data:rows(),error:null}; };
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
  for (const width of (process.env.SHELL_WIDTHS ? process.env.SHELL_WIDTHS.split(",").map(Number) : [1440, 1240, 900, 768, 767, 390, 320])) {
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
    // Izolovaný prohlížeč pro vizuální test nastaví běžnou průsvitnost.
    // Systémové nastavení skutečného počítače se nemění.
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setEmulatedMedia", { features: [
      { name: "prefers-color-scheme", value: width === 390 ? "dark" : "light" },
      { name: "prefers-reduced-transparency", value: "no-preference" },
    ] });
    page.setDefaultTimeout(16000);
    page.setDefaultNavigationTimeout(45000);
    page.on("console", (m) => {
      if (m.type() === "error" && !m.text().includes("Failed to load resource")) errors.push(`${width}: ${m.text().slice(0, 300)}`);
    });
    page.on("pageerror", (e) => errors.push(`${width}: ${e.message}`));
    const overflow = () => page.evaluate(() => {
      const bad = [...document.querySelectorAll(".zs-rail,.zs-top,.zs-mtop,.zs-dock,.zs-pop,.zs-sheet,.zs-palette,.zs-notif-page,.zs-notif,.zs-notif-actions")]
        .filter((e) => e.getBoundingClientRect().right > innerWidth + 1 || (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== "auto"))
        .map((e) => e.className);
      return { bad, doc: document.documentElement.scrollWidth > innerWidth + 1 };
    });
    const snap = async (label) => {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(320); // doběh animace nabídek
      await page.locator(".boot").waitFor({ state: "detached" }).catch(() => {});
      await page.screenshot({ path: `${dir}/${label}${width}.png` });
      const o = await overflow();
      assert.deepEqual(o, { bad: [], doc: false }, `${label}${width} přetéká ${JSON.stringify(o)}`);
    };

    await page.goto(origin + "/#dashboard");
    await page.locator(".boot").waitFor({ state: "detached" }).catch(() => {});
    const top = page.locator(mobile ? ".zs-mtop" : ".zs-top");
    await top.waitFor();
    await page.getByRole("button", { name: /Studio Forma/ }).first().waitFor();
    await snap("dashboard");
    ok(`${width}: obal se vykreslí bez přetečení`);
    if (!mobile) {
      const project = page.locator(".zs-rail-projects").getByRole("button", { name: "Web Forma" });
      await project.locator(".zs-project-icon svg").waitFor();
      await project.click();
      await page.waitForFunction(() => location.hash.startsWith("#project-detail"));
      await page.locator(".pj-hero").waitFor();
      const glyph = await project.locator(".zs-project-icon svg").getAttribute("class");
      const cover = await page.locator(".pj-hero .pj-emblem svg").getAttribute("class");
      assert.equal(glyph, cover, "Postranní panel používá piktogram projektu");
      await page.goto(origin + "/#dashboard");
      await page.locator(".zs-top").waitFor();
      ok(`${width}: projektový piktogram je viditelný a odpovídá detailu projektu`);
    }

    // Upozornění: termín dnes (t1) + Rychlý seznam (q1) = 2 nepřečtená
    const bell = page.getByRole("button", { name: /^Upozornění/ }).first();
    assert.equal(await bell.getAttribute("aria-label"), "Upozornění, 2 nepřečtených");
    if (!mobile) {
      await bell.click();
      const peek = page.getByRole("dialog", { name: "Upozornění" });
      await peek.getByText("Odeslat nabídku").waitFor();
      await peek.getByText("1 položka k roztřídění").waitFor();
      await snap("peek");
      await peek.getByRole("button", { name: "Vše přečteno" }).click();
      assert.equal(await bell.getAttribute("aria-label"), "Upozornění");
      await peek.getByRole("button", { name: "Otevřít upozornění" }).click();
    } else {
      await bell.click();
    }
    await page.waitForFunction(() => location.hash.startsWith("#notifications"));
    const npage = page.getByRole("region", { name: "Upozornění" });
    await npage.getByRole("heading", { name: "Upozornění" }).waitFor();
    await snap("notifications");
    await npage.locator(".zn-row-main", { hasText: "Odeslat nabídku" }).click();
    await page.getByRole("dialog", { name: "Odeslat nabídku" }).getByRole("button", { name: "Vyřízeno", exact: true }).click();
    await npage.getByText("Odeslat nabídku").waitFor({ state: "detached" });
    await page.reload();
    await page.getByRole("region", { name: "Upozornění" }).getByText("1 položka k roztřídění").waitFor();
    assert.equal(await page.getByRole("region", { name: "Upozornění" }).getByText("Odeslat nabídku").count(), 0, "vyřízené zůstane skryté po obnovení");
    await page.getByRole("region", { name: "Upozornění" }).locator(".zn-row-main", { hasText: "k roztřídění" }).click();
    const quickDetail = page.getByRole("dialog", { name: /k roztřídění/ });
    await quickDetail.getByRole("button", { name: "Další možnosti" }).click();
    await quickDetail.getByRole("button", { name: "Otevřít Rychlý seznam" }).click();
    await page.waitForFunction(() => location.hash.startsWith("#quick-todos"));
    await page.getByRole("button", { name: "Zpět na Upozornění" }).first().waitFor();
    ok(`${width}: zvonek, náhled, stránka Upozornění, vyřízení a návrat fungují a přežijí obnovení`);
    await page.goto(origin + "/?r=" + Date.now() + "#dashboard");
    await page.getByRole("button", { name: /Studio Forma/ }).first().waitFor();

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
      const activeIcon = nav.getByRole("button", { name: /Úkoly/ }).locator(".zs-nav-icon");
      assert.ok(await activeIcon.isVisible(), "barevná ikona zůstává viditelná i ve sbaleném panelu");
      await snap("active-nav");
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
      assert.equal(dockBox.height, 60, "řádek 44 px a spodní odsazení aspoň 16 px");
      assert.deepEqual([dockBox.x, dockBox.width, dockBox.y + dockBox.height], [0, width, 900], "podklad lišty sahá ke krajům a na dno");
      assert.equal(await page.locator(".zs-dock").evaluate((e) => getComputedStyle(e).position), "fixed");
      const touchTargets = await dock.locator("button").evaluateAll(buttons => buttons.map(button => {
        const { width, height } = button.getBoundingClientRect();
        return { width, height, label: button.getAttribute("aria-label") };
      }));
      assert.ok(touchTargets.every(({width, height, label}) => width >= 44 && height >= 44 && label), "ikony mají přístupný popis a dotykovou plochu alespoň 44 px");
      const povrch = await page.locator(".zs-dock-surface").evaluate(el => { const c = getComputedStyle(el); return [/blur/.test(c.backdropFilter), c.borderTopLeftRadius, c.borderTopWidth]; });
      assert.deepEqual(povrch, [true, "0px", "0px"], "lišta je skleněný pás bez kapsle");
      await snap("compact-dock");
      ok(`${width}: lišta splývá s pozadím a má 44px ovládání`);
      // Bezpečný okraj je uvnitř neprůhledného podkladu lišty; kořen PWA
      // zůstává neprůhledný, s nulovým overdraw.
      const pwa = await page.evaluate(() => {
        const html = document.documentElement;
        html.classList.add("pwa-standalone");
        html.style.setProperty("--safe-area-inset-bottom", "34px");
        const root = getComputedStyle(html);
        const dock = document.querySelector(".zs-dock");
        const surface = document.querySelector(".zs-dock-surface");
        const { bottom, height } = surface.getBoundingClientRect();
        const bg = root.backgroundColor;
        const result = {
          overdraw: root.getPropertyValue("--nav-system-overdraw").trim() || "0px",
          bottom: getComputedStyle(dock).bottom,
          gap: innerHeight - bottom,
          height,
          opaqueRoot: !/rgba\(.*,\s*0(\.\d+)?\)$/.test(bg) && bg !== "transparent",
        };
        html.dataset.transparency = "reduced";
        result.reducedBlur = getComputedStyle(surface).backdropFilter;
        const fallback = getComputedStyle(surface).backgroundColor;
        result.opaqueReduced = !/rgba\(.*,\s*0(\.\d+)?\)$/.test(fallback) && fallback !== "transparent";
        delete html.dataset.transparency;
        html.style.removeProperty("--safe-area-inset-bottom");
        return result;
      });
      assert.deepEqual(pwa, { overdraw: "0px", bottom: "0px", gap: 0, height: 78, opaqueRoot: true, reducedBlur: "none", opaqueReduced: true }, JSON.stringify(pwa));
      ok(`${width}: PWA zachovává bezpečný okraj, neprůhledný kořen a omezení průsvitnosti`);
      await dock.getByRole("button", { name: "Přidat úkol" }).click();
      const addTask = page.getByRole("dialog", { name: "Nový úkol" });
      await addTask.waitFor();
      assert.equal(await page.locator(".zs-dock-surface").isVisible(), false, "lišta se při zakládání úkolu schová");
      await addTask.getByRole("button", { name: "Zavřít" }).click();
      await addTask.waitFor({ state: "detached" });
      ok(`${width}: kulaté plus otevře editor úkolu a lišta se schová`);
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
      assert.equal(await um.getByRole("button", { name: /Klávesové zkratky/ }).count(), 0, "zkratky jen v levém panelu");
      await page.keyboard.press("Escape");
      ok(`${width}: nabídka účtu se otevře a zavře`);
      assert.equal(await page.locator(".shortcuts-fab").count(), 0, "plovoucí tlačítko zkratek v pilotu není");
      assert.equal(await page.locator(".zs-top .zs-search-pill kbd").innerText(), "⌘K", "horní lišta zobrazuje zkratku hledání");
      await page.locator(".zs-rail-bottom").getByRole("button", { name: /zkratky/i }).click();
      const sh = page.getByRole("dialog", { name: "Klávesové zkratky" });
      await sh.locator(".shortcut-helper").getByText("Tým").waitFor();
      assert.ok(await sh.locator("kbd").count() > 10, "zkratky jako kbd");
      assert.equal(await sh.locator(".sh-row", { hasText: "Vyhledávání" }).locator("kbd").innerText(), "/", "klávesa / pro hledání");
      if (width === 1240) { await page.waitForTimeout(300); await page.screenshot({ path: "scratch/etapa9-oznameni/zkratky-1240.png" }); }
      await page.keyboard.press("Escape");
      await sh.waitFor({ state: "detached" });
      ok(`${width}: zkratky jsou jen dole v levém panelu a otevřou přehled`);
    }
    // Hledání (⌘K)
    await page.goto(origin + "/?r=" + Date.now() + "#dashboard");
    await page.getByRole("button", { name: /Studio Forma/ }).first().waitFor().catch(async () => {
      // poslední volba byla Domácnost → přepnout zpět
      await page.getByRole("button", { name: /Domácnost/ }).first().click();
      await page.getByRole("dialog", { name: "Pracovní prostory" }).getByRole("button", { name: /Studio Forma/ }).click();
      await page.getByRole("button", { name: /Studio Forma/ }).first().waitFor();
    });
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press(process.platform === "darwin" ? "Meta+k" : "Control+k");
    const pal = page.getByRole("dialog", { name: "Hledat a příkazy" });
    await pal.waitFor();
    const input = pal.getByRole("combobox", { name: "Hledat" });
    assert.ok(await input.evaluate((el) => el === document.activeElement), "fokus v poli hledání");
    await input.fill("nabid");
    await pal.getByRole("option", { name: /Odeslat nabídku/ }).waitFor();
    await snap("search");
    if (mobile) assert.equal(await page.locator(".zs-dock-surface").isVisible(), false, "lišta se při hledání schová");
    assert.equal(await pal.locator("kbd").count(), 0, "hledání bez klávesových nápověd");
    ok(`${width}: ⌘K otevře hledání a najde text bez diakritiky`);
    await input.fill("#web");
    await pal.getByRole("option", { name: /Web Forma/ }).waitFor();
    await page.keyboard.press("Enter");
    await pal.waitFor({ state: "detached" });
    await page.waitForFunction(() => location.hash.startsWith("#project-detail"));
    const back = page.getByRole("button", { name: "Zpět na Přehled" });
    await back.waitFor();
    await back.click();
    await page.waitForFunction(() => location.hash.startsWith("#dashboard"));
    assert.equal(await back.count(), 0);
    ok(`${width}: skok z hledání nabídne návrat a vrátí na původní stránku`);

    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press("/");
    await pal.waitFor({ timeout: 3000 }).catch(async (e) => { await page.screenshot({ path: `${dir}/slash${width}.png` }); console.log("active:", await page.evaluate(() => document.activeElement?.outerHTML.slice(0, 200))); throw e; });
    await pal.getByRole("group", { name: "Nedávno otevřené" }).getByRole("option", { name: /Web Forma/ }).waitFor();
    ok(`${width}: „/“ otevře hledání s nedávno otevřenými`);
    await input.fill("mléko");
    await pal.getByRole("option", { name: /Koupit mléko/ }).waitFor({ state: "detached", timeout: 600 }).catch(() => {});
    assert.equal(await pal.getByRole("option", { name: /Koupit mléko/ }).count(), 0, "bez Všech prostorů nic z jiného prostoru");
    await pal.getByRole("button", { name: "Hledat ve všech prostorech" }).click();
    const remoteRow = pal.getByRole("group", { name: "V ostatních prostorech" }).getByRole("option", { name: /Koupit mléko/ });
    await remoteRow.waitFor();
    assert.match(await remoteRow.innerText(), /Domácnost/);
    ok(`${width}: Všechny prostory najdou položku v jiném prostoru s jeho názvem`);
    await input.fill("pomal");
    await page.waitForTimeout(450);
    await input.fill("mléko");
    await remoteRow.waitFor();
    await page.waitForTimeout(1700);
    assert.equal(await pal.getByRole("option", { name: /Pomalý úkol/ }).count(), 0, "pozdní odpověď staršího dotazu se zahodí");
    ok(`${width}: pozdní odpověď staršího dotazu se nezobrazí`);
    await remoteRow.click();
    await pal.waitFor({ state: "detached" });
    await page.getByRole("button", { name: /Domácnost/ }).first().waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem("lastWorkspaceId")), "ws-b");
    ok(`${width}: výsledek z jiného prostoru přepne prostor a otevře položku`);
    // Hledání nad otevřeným detailem: Esc zavře nejdřív to, co je nahoře.
    const detail = page.getByRole("dialog", { name: /^Detail úkolu/ });
    await detail.waitFor();
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press(process.platform === "darwin" ? "Meta+k" : "Control+k");
    await pal.waitFor();
    await page.keyboard.press("Escape");
    await pal.waitFor({ state: "detached" });
    assert.equal(await detail.count(), 1, "Esc v hledání nesmí zavřít detail pod ním");
    await page.keyboard.press("Escape");
    await detail.waitFor({ state: "detached" });
    await page.keyboard.press(process.platform === "darwin" ? "Meta+k" : "Control+k");
    await pal.waitFor();
    assert.equal(await pal.getByRole("group", { name: "Nedávno otevřené" }).count(), 0, "nedávné patří jen prostoru, kde vznikly");
    await input.fill("nabid");
    await pal.getByText("Nic nenalezeno").waitFor();
    ok(`${width}: po přepnutí prostoru hledání ani nedávné neukazují data původního prostoru`);
    await page.keyboard.press("Escape");
    await pal.waitFor({ state: "detached" });
    if (width === 390) {
      await page.goto(origin + "/?nav=0#dashboard");
      await page.locator(".mobile-nav-surface").waitFor();
      assert.equal(await page.locator(".zs-dock").count(), 0);
      const legacy = await page.evaluate(() => {
        document.documentElement.classList.add("pwa-standalone");
        const cs = getComputedStyle(document.documentElement);
        return { height: cs.getPropertyValue("--nav-tabs-height").trim(), side: cs.getPropertyValue("--nav-side-gap").trim() };
      });
      assert.deepEqual(legacy, { height: "52px", side: "0px" });
      ok("390: nouzový starý obal zachovává původní PWA rozměry");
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
