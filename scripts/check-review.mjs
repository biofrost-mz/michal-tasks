import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

import { fixture } from "./task-fixture.mjs";
const extra = `
const a=data["ws-a"]
const day=n=>new Date(Date.now()+n*86400000).toISOString()
a.projects[0].color="#00855d"
a.tasks=["Navrhnout stránku referencí","Získat souhlas s použitím fotek","Připravit šablony pro sociální sítě","Zkontrolovat finální logo","Prověřit starou fotobanku","Odeslat nabídku"].map((title,i)=>({...a.tasks[0],id:"t"+i,title,updated_at:day(-36+i*6),description:"Vybrat ukázky dokončených projektů, připravit texty a navrhnout rozložení pro mobil i desktop.",estimate_minutes:120,subtasks:[{id:"s1",text:"Hotový krok",done:true}],status:i===0?"doing":i===1?"waiting":"todo",due_date:i<2?day(-5).slice(0,10):i===3?day(3).slice(0,10):null}))
supabase.functions={invoke:async(key,{body})=>{window.ai=body;return {data:{result:JSON.stringify([{id:"t0",reason:"Začni výběrem projektů.",verdict:"split"}])}}}}
`;
const dir = "scratch/etapa6-review";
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
        [375, false],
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
          body: fixture.replace("innerWidth===320", "innerWidth===375") + extra,
        });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(origin + (legacy ? "/?nav=0#tasks" : "/#tasks"), {
      waitUntil: "domcontentloaded",
      timeout: 90000,
    });
    await page.locator(".boot").waitFor({ state: "detached" });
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
    const open = () =>
      page.evaluate(() =>
        window.dispatchEvent(new CustomEvent("openWeeklyCleanup")),
      );
    await open();
    const root = page.locator(".zr[data-zt-windows]");
    await root.waitFor();
    if (width === 375) {
      await root.getByText(/právem upravovat/).waitFor();
      assert.equal(await root.locator(".stale").count(), 0);
    } else {
      const click = (name) =>
        root
          .getByRole("button", { name, exact: typeof name === "string" })
          .first()
          .click();
      await root.locator(".stale").first().waitFor();
      assert.equal(await root.locator(".stale").count(), 5);
      await snap("review");
      await click("Plán a souhrn");
      await root.locator(".report").waitFor();
      await snap("report");
      await page.keyboard.press("Escape");
      await click("Projít postupně");
      await root.locator(".reviewSheet").waitFor();
      await click(/Doporučení AI/);
      await root.getByText("Začni výběrem projektů.").waitFor();
      await snap("detail");
      await click("Rozdělit");
      await root.getByLabel("Podúkol 1").fill("Nejdřív fotky");
      await root.getByLabel("Podúkol 2").fill("Potom text");
      await click("Uložit podúkoly");
      const sheet = root.locator(".reviewSheet");
      await sheet.getByText("Získat souhlas s použitím fotek").waitFor();
      const writes = () =>
        page.evaluate(() => window.writes.filter((w) => w.table === "tasks"));
      assert.equal((await writes())[0].patch.subtasks.length, 3);
      assert((await writes())[0].patch.subtasks[0].done);
      await click("Odložit");
      await click("Za týden");
      await snap("date");
      await click("Potvrdit termín");
      await sheet.getByText("Připravit šablony pro sociální sítě").waitFor();
      await click("Ponechat");
      await sheet.getByText("Zkontrolovat finální logo").waitFor();
      await click("Do koše");
      await click("Přesunout do koše");
      await sheet.getByText("Prověřit starou fotobanku").waitFor();
      await click("Dokončit");
      await root.getByText("Revize dokončena").waitFor();
      if (width === 1440 && !legacy) {
        await click("Zavřít");
        await root.waitFor({ state: "detached" });
        await open();
        await root.getByText("Revize dokončena").waitFor();
      }
      await click("Zobrazit historii");
      await root.locator(".stale").first().click();
      await click("Vrátit rozhodnutí");
      await root.locator(".stale").first().waitFor();
      assert.equal((await writes()).at(-1).patch.status, "todo");
      await click(/Historie 4/);
      await root.locator(".stale").first().click();
      await click("Vrátit rozhodnutí");
      await root
        .getByText(/K revizi/)
        .first()
        .waitFor();
      assert.equal((await writes()).at(-1).patch.status, "todo");
      assert.equal((await writes()).length, 6);
      if (width === 1440 && !legacy) {
        assert(
          (await writes()).every((w) => w.filters.workspace_id === "ws-a"),
        );
        await page.evaluate(() => (window.reject = true));
        await click("Dokončit");
        await root.getByRole("alert").waitFor();
        assert.equal(await root.locator(".stale").count(), 2);
        await click("Zavřít");
        await page.evaluate(() => (window.reject = false));
        await page.locator(".zs-space-btn").click();
        await page
          .getByRole("dialog", { name: "Pracovní prostory" })
          .getByRole("button", { name: /Domácnost/ })
          .click();
        await page
          .locator(".zs-space-btn")
          .filter({ hasText: /Domácnost/ })
          .waitFor();
        await open();
        await root.getByText("Revize dokončena").waitFor();
        assert.equal(await root.locator(".stale").count(), 0);
        assert.equal(await root.getByText(/Navrhnout stránku/).count(), 0);
        await click("Zobrazit historii");
        await root.getByText("Zatím bez rozhodnutí").waitFor();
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
