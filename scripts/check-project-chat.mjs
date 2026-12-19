import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

import { fixture } from "./task-fixture.mjs";
const extra = `
window.inserts=[]
window.requests=[]
const space=data["ws-a"]
space.notes=[{id:"n1",title:"Zápis z konzultace",content:"<b>Ukázat nejlepší realizace.</b>",primary_project_id:"p1",workspace_id:"ws-a"},{id:"n2",title:"Jiný projekt",workspace_id:"ws-a"}]
space.tasks.push({...space.tasks[0],id:"t3",title:"Doladit mobilní verzi",status:"doing",estimate_minutes:45})
space.project_chats=[{id:"m1",role:"user",content:"Jak pokračujeme?",workspace_id:"ws-a",project_id:"p1"},{id:"m2",role:"user",content:"Mimo prostor",workspace_id:"ws-b",project_id:"p1"}]
const original=supabase.from
supabase.from=(table)=>new Proxy(original(table),{get(target,key){if(key==="insert")return row=>{window.inserts.push({table,row});return {error:null,select:()=>({data:[row],error:null})}};return target[key]}})
supabase.functions={invoke:async(name,{body})=>{
 window.requests.push({name,body})
 if(window.failChat)return {error:{status:429}}
 return {data:{reply:["### Co udělat jako první","Dokonči **Doladit mobilní verzi** a pak se vrať k úkolu Odeslat nabídku. Podrobnosti najdeš v poznámce Zápis z konzultace.","### Další kroky","- Otestovat navigaci na telefonu","- Potvrdit rozpočet","- ODESLAT NABIDKU"].join(String.fromCharCode(10)),meta:{model:"Testovací model"}}}
}}
`;
const dir = "scratch/etapa5-chat";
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
    await page.goto(origin + (legacy ? "/?nav=0#projects" : "/#projects"), {
      waitUntil: "domcontentloaded",
      timeout: 90000,
    });
    await page.locator(".boot").waitFor({ state: "detached" });
    await page.locator(".pj-card").first().waitFor();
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

    const click = (name) =>
      root.getByRole("button", { name, exact: true }).first().click();
    const root = page.locator(".pj-page");
    await click("Web Forma");
    await click("AI chat");
    await root.locator(".pc-question").first().waitFor();
    assert(!(await root.getByText("Mimo prostor").count()));
    if (width === 320) {
      assert(!(await root.locator("textarea").count()));
      await snap("reader");
    } else {
      await click("Nový chat");
      await snap("empty");
      await click("Na co se dnes zaměřit?");
      await click("Odeslat dotaz");
      await root.locator(".pc-response").waitFor();
      await snap("chat");
      const request = await page.evaluate(() => window.requests[0]);
      assert.equal(request.name, "gemini-project-chat");
      assert.equal(request.body.projectContext.tasks.length, 2);
      assert.equal(request.body.projectContext.notes.length, 1);
      assert.equal(request.body.messages.length, 0);
      assert.equal(await root.locator(".pc-source").count(), 3);
      await root.locator(".pc-source").first().click();
      await snap("source");
      const modal = page.getByRole("dialog");
      await modal.getByText("Jen tento zdroj").click();
      await click("Další kroky");
      await snap("plan");
      assert.equal(await modal.locator("input:checked").count(), 2);
      await modal.getByLabel("Odhad 1").fill("25");
      await modal.getByRole("button", { name: /Přidat do úkolů/ }).click();
      await modal.waitFor({ state: "detached" });
      const writes = await page.evaluate(() =>
        window.inserts.filter((w) => w.table === "tasks"),
      );
      assert.equal(writes.length, 2);
      assert.equal(writes[0].row.estimate_minutes, 25);
      assert(
        writes.every(
          (w) => w.row.workspace_id === "ws-a" && w.row.project_id === "p1",
        ),
      );
      await click("Další kroky");
      assert.equal(await modal.locator("input:checked").count(), 0);
      await modal.getByText("Zrušit").click();
      await click("Poznámka");
      await modal.getByRole("button", { name: "Uložit poznámku" }).click();
      await modal.waitFor({ state: "detached" });
      await root.getByRole("button", { name: /Podklady · 1/ }).click();
      await snap("scope");
      await modal.getByText(/Použít výběr/).click();
      await root.locator("textarea").fill("Další dotaz");
      await click("Odeslat dotaz");
      await page.waitForFunction(() => window.requests.length === 2);
      const req = await page.evaluate(() => window.requests[1].body);
      assert.equal(req.messages.length, 0);
      assert.equal(req.projectContext.tasks.length, 1);
      assert.equal(req.projectContext.notes.length, 0);
      await page.evaluate(() => (window.failChat = true));
      await root.locator("textarea").fill("Zopakovat po chybě");
      await click("Odeslat dotaz");
      await root.getByText(/Limit zpráv/).waitFor();
      assert.equal(
        await root.locator("textarea").inputValue(),
        "Zopakovat po chybě",
      );
      assert.equal(
        await page.evaluate(
          () =>
            window.inserts.filter((w) => w.table === "project_chats").length,
        ),
        2,
      );
    }
    assert.deepEqual(errors, []);
    await context.close();
    console.log(width, legacy ? "legacy" : "pilot", "OK");
  }
} finally {
  await browser?.close();
  await server.close();
}
