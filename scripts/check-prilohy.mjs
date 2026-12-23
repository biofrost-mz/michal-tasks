// Přílohy v detailu úkolu: otevření, opakování po chybě a velikost tlačítek. Vymyšlená data.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";
import { fixture } from "./task-fixture.mjs";

const dir = "scratch/prilohy"; await mkdir(dir, { recursive: true });
const withFiles = fixture
  .replace('quick_todos:[{id:"q1"', 'attachments:[{id:"a1",name:"Nabídka s velmi dlouhým názvem souboru pro schválení.pdf",size:52000,mime_type:"application/pdf",storage_path:"local-test/nabidka.pdf",task_id:"t1",workspace_id:"ws-a",owner:user.id,created_at:"2026-01-01"}],quick_todos:[{id:"q1"')
  .replace(" channel(){", ` storage:{from:()=>({createSignedUrl:async(path)=>{window.signs=(window.signs||0)+1;return window.filesDown?{data:null,error:{message:"Object not found"}}:{data:{signedUrl:"https://files.invalid/"+path},error:null}},remove:async()=>({error:null})})},
 channel(){`);
assert(withFiles.includes("storage:{") && withFiles.includes("attachments:["), "testovací data se nepodařilo doplnit");

const server = await createServer({ server: { host: "127.0.0.1", port: 0, open: false }, logLevel: "error" });
let browser;
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: width === 390 ? "dark" : "light", hasTouch: width < 768, serviceWorkers: "block" });
    await context.addInitScript(() => { localStorage.setItem("lastWorkspaceId", "ws-a"); localStorage.setItem("mt3:onboarding_done", "1"); window.filesDown = true; });
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/src/supabase.js") return route.fulfill({ contentType: "application/javascript", body: withFiles });
      return route.continue();
    });
    const page = await context.newPage(); page.setDefaultTimeout(10000);
    const errors = []; page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(origin + "/#tasks", { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.locator(".boot").waitFor({ state: "detached" });
    await page.getByText("Odeslat nabídku", { exact: true }).first().click();
    const drawer = page.getByRole("dialog", { name: /Detail úkolu:/ }); await drawer.waitFor();
    await drawer.locator("button.td-row", { hasText: "Přílohy" }).click();
    const sheet = page.getByRole("dialog", { name: "Přílohy", exact: true });
    await sheet.getByText("Soubor teď nejde otevřít.").waitFor();
    assert.equal(await sheet.getByRole("link").count(), 0);
    await page.evaluate(() => { window.filesDown = false; });
    await sheet.getByRole("button", { name: "Zkusit znovu" }).click();
    const open = sheet.getByRole("link", { name: /^Otevřít soubor Nabídka/ }); await open.waitFor();
    assert.equal(await open.getAttribute("href"), "https://files.invalid/local-test/nabidka.pdf");
    for (const el of [open, sheet.getByRole("button", { name: /^Smazat soubor/ })]) {
      const box = await el.boundingBox(); assert(box.width >= 44 && box.height >= 44, `malé tlačítko ${JSON.stringify(box)}`);
    }
    assert(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), "obsah přetéká");
    await page.screenshot({ path: `${dir}/prilohy-${width}.png` });
    assert.deepEqual(errors, []); await context.close(); console.log(width, "OK");
  }
} finally { await browser?.close(); await server.close(); }
