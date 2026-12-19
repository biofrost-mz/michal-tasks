import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

import { fixture } from "./task-fixture.mjs";
const extra = `
window.inserts=[]
const day=i=>{const d=new Date();d.setDate(d.getDate()+i);return d.toLocaleDateString('sv-SE')}
const space=data["ws-a"]
space.projects=["Studio Forma","Edice Sever","Kavárna Vlnka","Zentero"].map((name,i)=>({...space.projects[0],name,id:"p"+(i+1),description:"[color:"+["#00855d","#7552cf","#c36028","#2869ce"][i]+"]"}))
const titles=["Mobilní verze","Návrh obálky","Focení menu","Testování","Revize návrhu","Kontrola sazby","Výběr fotek","Kalendář","Předání webu","Odeslat do tisku","Nové menu","Úprava ikon","Doplnit reference","Podklady k tisku","Ověřit notifikace","Schválit ceník"]
space.tasks=titles.map((title,i)=>({...space.tasks[0],title,id:"t"+i,project_id:"p"+(i%4+1),due_date:i===15?"2020-01-01":i===12?day(5):null,estimate_minutes:i===14?null:[120,90,180,60,90,60,60,60,60,60,90,60,45,60,0,45][i],status:i===0?"doing":i===3?"done":i===4?"waiting":"todo"}))
const dates=Object.fromEntries([0,0,1,0,1,4,4,1,5,6,6,5].map((n,i)=>["t"+i,{date:day(n)}]))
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
    await context.addInitScript(() => {
      localStorage.setItem("lastWorkspaceId", "ws-a");
      localStorage.setItem("mt3:onboarding_done", "1");
    });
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
    await snap("plan");
    if (width === 320) {
      assert.equal(
        await root.getByRole("button", { name: "Nový úkol" }).count(),
        0,
      );
      assert.equal(
        await root.getByRole("button", { name: "Rozvrhnout" }).count(),
        0,
      );
      await click("Časová osa");
      await snap("readonly");
    } else {
      if (width === 390) {
        const session = await context.newCDPSession(page);
        const grip = await root
          .locator('[data-task-id="t1"] .handle')
          .boundingBox();
        const target = await root
          .locator(".agenda section")
          .nth(1)
          .boundingBox();
        const touch = (type, x, y) =>
          session.send("Input.dispatchTouchEvent", {
            type,
            touchPoints: type === "touchEnd" ? [] : [{ x, y }],
          });
        await touch(
          "touchStart",
          grip.x + grip.width / 2,
          grip.y + grip.height / 2,
        );
        await touch("touchMove", target.x + 120, target.y + 48);
        await root.locator(".ghost").waitFor();
        await touch("touchEnd");
        // Day two has only 30 minutes left. A 90-minute move needs confirmation.
        await modal.getByText(/nemáš dost volné kapacity/).waitFor();
        await page.keyboard.press("Escape");
        await modal.waitFor({ state: "detached" });
        assert.equal(await saved(), undefined);
      }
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
      await click("Rozvrhnout");
      await snap("suggest");
      await modal.getByText(/Použít návrh/).click();
      await modal.waitFor({ state: "detached" });
      assert((await saved()).dates.t12);
      assert(!(await saved()).dates.t14);
      assert(!(await saved()).dates.t15);
      await click("Vrátit rozvržení");
      await click("Vytížení dní");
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
      await click(width === 390 ? "Časová osa" : "Agenda");
      await snap("second");
      await click("30 dní");
      await click("Vpřed");
      await click("Dnes");
      await click("7 dní");
      if (width === 1440) {
        await click("Časová osa");
        await root
          .locator('.block[data-task-id="t12"]')
          .dragTo(root.locator('.cell[data-p="0"]').first());
        await page.waitForFunction(
          () => JSON.parse(localStorage.getItem("plan-ws-a")).plan.dates.t12,
        );
        assert.equal(await page.evaluate(() => window.writes.length), 0);
        await page.reload();
        await root.locator('.cell[data-p="0"] [data-task-id="t12"]').waitFor();
        await page.evaluate(() => (window.reject = true));
        await root.locator('.cell [data-task-id="t12"]').click();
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
          await click("Vytížení dní");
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
