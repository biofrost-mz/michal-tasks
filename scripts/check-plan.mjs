import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

import { fixture } from "./task-fixture.mjs";
import appPackage from "../package.json" with { type: "json" };
const APP_VERSION = appPackage.version;
const stress = process.env.PLAN_STRESS === "1";
const extra = `
window.inserts=[]
const day=i=>{const d=new Date();d.setDate(d.getDate()+i);return d.toLocaleDateString('sv-SE')}
const space=data["ws-a"]
space.projects=["Studio Forma","Edice Sever","Kavárna Vlnka","Zentero"].map((name,i)=>({...space.projects[0],name,id:"p"+(i+1),description:"[color:"+["#00855d","#7552cf","#c36028","#2869ce"][i]+"]"}))
const titles=["Mobilní verze","Návrh obálky","Focení menu","Testování","Revize návrhu","Kontrola sazby","Výběr fotek","Kalendář","Předání webu","Odeslat do tisku","Nové menu","Úprava ikon","Doplnit reference","Podklady k tisku","Ověřit notifikace","Schválit ceník"]
space.tasks=titles.map((title,i)=>({...space.tasks[0],title,id:"t"+i,project_id:"p"+(i%4+1),due_date:i===15?"2020-01-01":i===12?day(5):null,estimate_minutes:i===14?null:[120,90,180,60,90,60,60,60,60,60,90,60,45,60,0,45][i],status:i===0?"doing":i===3?"done":i===4?"waiting":"todo"}))
const dates=Object.fromEntries([0,0,1,0,1,4,4,1,5,6,6,5].map((n,i)=>["t"+i,{date:day(n)}]))
if (${stress}) {
  const names=["Osobní","Web Nimbus","Marketing Q1","Fotografie","CRM","Retail studio","Vizuální identita","Spolupráce","Interní projekty","Videoprodukce","Obsah a blog","Domov"];
  const colors=["#cc477b","#157d83","#b07b08","#a45a79","#526aca","#5c8e32","#a655d7","#3a9172","#527695","#a66c23","#4e8094","#73913c"];
  names.forEach((name,i)=>space.projects.push({...space.projects[0],name,id:"p"+(i+5),description:"[color:"+colors[i]+"]"}));
  const actions=["Připravit návrh","Doplnit reference","Prověřit mobilní verzi","Domluvit schůzku","Zkontrolovat podklady","Ověřit přístupnost","Zpracovat připomínky","Předat klientovi","Připravit rozpočet","Zkontrolovat výstup","Doplnit dokumentaci","Poslat ke schválení","Vyhodnotit výsledky","Navrhnout další kroky"];
  for(let i=16;i<72;i++){
    const p=space.projects[(i-4)%16];
    space.tasks.push({...space.tasks[0],id:"t"+i,title:actions[(i-16)%actions.length]+" · "+p.name,project_id:p.id,estimate_minutes:i%2?null:30+(i%4)*15,due_date:i%5===0?day(-1):i%3===0?day(i%11):null,status:i%9===0?"waiting":i%7===0?"doing":"todo",priority:i%4===0?"high":"medium"});
    if(i<20) dates["t"+i]={date:day(2+i%3)};
  }
}
const initial={dates,capacity:360,exceptions:Object.fromEntries([0,1,4,5,6].map(i=>[day(i),{minutes:i===0?240:360}]))}
const original=supabase.from
supabase.from=(table)=>{
 if(table!=="personal_work_plans")return new Proxy(original(table),{get(target,key){if(key==="insert")return row=>{window.inserts.push({table,row});return {error:null}};return target[key]}})
 let payload,owner,rev
 const chain={select(){return chain},match(v){owner=v;return chain},eq(k,v){rev=v;return chain},insert(v){owner=payload=v;return chain},update(v){payload=v;return chain},async maybeSingle(){
 if(!owner?.workspace_id||owner.user_id!==user.id)throw Error("scope")
 const key="plan-"+owner.workspace_id
 const old=JSON.parse(localStorage.getItem(key))||(owner.workspace_id==="ws-a"?{revision:"original",plan:initial}:null)
 if(!payload)return {data:old}
 if(window.reject||old&&rev!==old.revision)return {data:null}
 localStorage.setItem(key,JSON.stringify(payload));return {data:payload}
 }}
 return chain
}
`;
const dir = "scratch/etapa6-plan";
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
  for (const [width, legacy] of process.env.DETAIL_WIDTH
    ? [[Number(process.env.DETAIL_WIDTH), false]]
    : [
        [1440, false],
        [1024, false],
        [768, false],
        [390, false],
        [320, false],
        [1440, true],
      ]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      colorScheme: width === 390 ? "dark" : "light",
      hasTouch: width < 768,
      serviceWorkers: "block",
    });
    await context.addInitScript((version) => {
      localStorage.setItem("lastWorkspaceId", "ws-a");
      localStorage.setItem("mt3:onboarding_done", "1");
      localStorage.setItem("zentero:seen-version", version);
    }, APP_VERSION);
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/src/supabase.js")
        return route.fulfill({
          contentType: "application/javascript",
          body: fixture + extra,
        });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(origin + (legacy ? "/?nav=0#timeline" : "/#timeline"), {
      waitUntil: "domcontentloaded",
      timeout: 90000,
    });
    await page.locator(".boot").waitFor({ state: "detached" });
    await page.locator(".zp-ui .block").first().waitFor();
    const snap = async (mode) => {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: dir + "/" + mode + width + (legacy ? "-legacy" : "") + ".png",
      });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        mode + " overflow",
      );
    };

    const root = page.locator(".zp-root");
    const click = (name) =>
      root.getByRole("button", { name, exact: true }).first().click();
    const modal = root.getByRole("dialog");
    const saved = () =>
      page.evaluate(() => JSON.parse(localStorage.getItem("plan-ws-a"))?.plan);
    await snap(stress ? "stress-plan" : "plan");
    const isMobile = width < 768;
    const showSummary = async () => {
      if (
        isMobile &&
        (await root
          .locator(".pv-week-summary")
          .getAttribute("aria-expanded")) === "false"
      )
        await root.locator(".pv-week-summary").click();
    };
    const showBacklog = async () => {
      if (isMobile)
        await root
          .locator(".pv-switch")
          .getByRole("button", { name: /Bez plánu/ })
          .click();
    };
    const showSchedule = async () => {
      if (isMobile) await click("Rozvrh");
    };
    if (stress) {
      await showBacklog();
      assert.equal(await root.locator(".pv-backlog-row").count(), 56);
      await snap("stress-backlog");
      if (width !== 320) {
        await root.getByRole("checkbox").first().click();
        await snap("stress-selection");
        await root
          .locator(".pv-batch")
          .getByRole("button", { name: "Plánovat" })
          .click();
        await snap("stress-batch");
        await modal.getByRole("button", { name: "Přidat · 1" }).click();
        await modal.waitFor({ state: "detached" });
        assert.equal(Object.keys((await saved()).dates).length, 17);
      }
      assert.deepEqual(errors, []);
      console.log(width, "stress OK");
      await context.close();
      continue;
    }
    if (width === 320) {
      assert.equal(
        await root
          .getByRole("button", { name: "Nový úkol", exact: true })
          .count(),
        0,
      );
      assert.equal(
        await root.getByRole("button", { name: "Přidat ze zásobníku" }).count(),
        0,
      );
      await showBacklog();
      assert.equal(await root.getByRole("checkbox").count(), 0);
      await snap("readonly");
    } else {
      if (isMobile) {
        await root.locator(".pv-completed").click();
        await root.locator('.agenda [data-task-id="t3"]').waitFor();
        await root.locator(".pv-completed").click();
        await click("Přidat ze zásobníku");
        await modal.getByRole("button", { name: "Všechny úkoly" }).click();
        await modal
          .getByLabel("Hledat úkol pro tento den")
          .fill("Doplnit reference");
        await modal.getByRole("button", { name: /Doplnit reference/ }).click();
        await modal.getByText(/Překročení kapacity/).waitFor();
        await snap("fill");
        await modal.getByRole("button", { name: "Přidat · 1" }).click();
        await modal.waitFor({ state: "detached" });
        assert((await saved()).dates.t12);
        await click("Vrátit rozvržení");
        assert(!(await saved()).dates.t12);
        await click("Přesunout Návrh obálky");
        await modal.locator(".pv-options.days button").nth(1).click();
        await modal.getByText(/Překročení kapacity/).waitFor();
        await page.keyboard.press("Escape");
        await modal.waitFor({ state: "detached" });
      }
      await showSummary();
      await click("Vyrovnat plán");
      await snap("balance");
      await click("Použít přesuny · 1");
      await modal.waitFor({ state: "detached" });
      assert.notEqual(
        (await saved()).dates.t1.date,
        (await saved()).dates.t0.date,
      );
      await click("Vrátit rozvržení");
      assert.equal(
        (await saved()).dates.t1.date,
        (await saved()).dates.t0.date,
      );
      await showBacklog();
      await click("Navrhnout rozvrh");
      await snap("suggest");
      await modal.getByRole("button", { name: /Použít návrh/ }).click();
      await modal.waitFor({ state: "detached" });
      assert((await saved()).dates.t12);
      assert(!(await saved()).dates.t14);
      assert(!(await saved()).dates.t15);
      await click("Vrátit rozvržení");
      await showSchedule();
      await showSummary();
      await root.locator(".pv-metric").first().click();
      await modal.locator(".usage").first().click();
      await snap("day");
      await click("8 h");
      await click("Uložit a přidat úkol");
      await modal.getByLabel("Název úkolu").waitFor();
      await snap("edit");
      await modal.getByLabel("Název úkolu").fill("Nový plán");
      await click("Uložit");
      await modal.waitFor({ state: "detached" });
      const inserted = await page.evaluate(
        () => window.inserts.find((w) => w.table === "tasks").row,
      );
      assert.equal(inserted.workspace_id, "ws-a");
      assert.equal(inserted.due_date, null);
      assert((await saved()).dates[inserted.id]);
      if (!isMobile) await click("Agenda");
      await snap("second");
      await showSummary();
      await click("30 dní");
      await click("Vpřed");
      await click("Dnes");
      await click("7 dní");
      await showBacklog();
      const search = root.getByLabel("Hledat v zásobníku");
      await search.fill("notifikace");
      await root
        .getByRole("checkbox", { name: "Vybrat Ověřit notifikace" })
        .click();
      await root
        .locator(".pv-batch")
        .getByRole("button", { name: "Odhad" })
        .click();
      await modal.getByRole("button", { name: "45 min", exact: true }).click();
      await click("Uložit");
      await modal.waitFor({ state: "detached" });
      assert(
        await page.evaluate(() =>
          window.writes.some(
            (w) =>
              w.table === "tasks" &&
              w.filters.id === "t14" &&
              w.patch.estimate_minutes === 45,
          ),
        ),
      );
      await click("Zrušit výběr");
      await search.fill("");
      await showSchedule();
      if (width === 1440) {
        await click("Projekty");
        await root
          .locator('.pv-backlog-row[data-task-id="t12"]')
          .dragTo(root.locator('.cell[data-p="0"]').first());
        await page.waitForFunction(
          () => JSON.parse(localStorage.getItem("plan-ws-a")).plan.dates.t12,
        );
        assert.equal(
          await page.evaluate(
            () =>
              window.writes.filter((w) => w.patch?.due_date !== undefined)
                .length,
          ),
          0,
        );
        await page.reload();
        await root.locator(".pv-day-column [data-task-id=t12]").waitFor();
        await page.evaluate(() => (window.reject = true));
        await root
          .locator(".pv-day-column [data-task-id=t12] .pv-title")
          .click();
        await click("Bez plánu");
        await click("Uložit");
        await modal.getByRole("alert").waitFor();
        assert((await saved()).dates.t12);
        if (!legacy) {
          await page.evaluate(() => (window.reject = false));
          await click("Načíst znovu");
          await page.locator(".zs-space-btn").click();
          await page
            .getByRole("dialog", { name: "Pracovní prostory" })
            .getByRole("button", { name: /Domácnost/ })
            .click();
          await page
            .getByRole("button", { name: /Domácnost/ })
            .first()
            .waitFor();
          await page.goto(origin + "/#timeline");
          await root
            .getByText("Koupit mléko", { exact: true })
            .first()
            .waitFor();
          assert.equal(await root.locator('[data-task-id="t12"]').count(), 0);
          await snap("empty");
          await click("Navrhnout rozvrh");
          await modal.waitFor();
          await page.keyboard.press("Escape");
          await root.locator(".pv-metric").first().click();
          await modal.locator(".usage").first().click();
          await click("8 h");
          await click("Uložit den");
          await modal.waitFor({ state: "detached" });
          assert.deepEqual(
            await page.evaluate(
              () => JSON.parse(localStorage.getItem("plan-ws-b")).plan.dates,
            ),
            {},
          );
          assert((await saved()).dates.t12);
        }
      }
    }
    assert.deepEqual(errors, []);
    console.log(width, legacy ? "legacy" : "pilot", "OK");
    await context.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
