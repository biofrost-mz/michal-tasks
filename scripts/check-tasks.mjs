import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

import { fixture } from "./task-fixture.mjs";
import { zobrazeni } from "./ukoly-pomocne.mjs";
const extra = `
data["ws-a"].tasks[0].estimate_minutes=45;
for(let i=0;i<7;i++)data["ws-a"].tasks.push({...data["ws-a"].tasks[0],id:"ex"+i,title:["Schválit fotografie pro web","Připravit návrh nového webu","Vybrat titulní fotografii","Poslat návrh ke schválení","Připravit podklady pro tisk","Potvrdit termín tisku","Kontrola nemovitosti"][i],starred:i===1,due_date:i===0?"2020-01-01":today,status:["waiting","doing","todo","done"][i%4],priority:["medium","high","low"][i%3],assignee_user_id:user.id});
`;
const dir = "scratch/etapa5-tasks";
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
  for (const width of process.env.DETAIL_WIDTH
    ? [Number(process.env.DETAIL_WIDTH)]
    : [
        1440,
        1024,
        768,
        390,
        320,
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
    page.setDefaultTimeout(16000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(origin + "/#tasks", {
      waitUntil: "domcontentloaded",
      timeout: 90000,
    });
    await page.locator(".boot").waitFor({ state: "detached" });
    await page.locator(".mu-page [data-task]").first().waitFor();
    const snap = async (mode) => {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: dir + "/" + mode + width + ".png",
      });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        mode + " overflow",
      );
    };
    await snap("list");
    assert(!(await page.locator("input:focus").count()));
    const row = page.locator('[data-task="t1"]');
    if (width !== 320) {
      await zobrazeni(page, "Tabulka");
      await row.getByRole("button", { name: /^Stav / }).click();
      await page.getByRole("option", { name: "Dělám" }).click();
      await page.waitForFunction(() =>
        window.writes.some((w) => w.patch.status === "doing"),
      );
    } else {
      await zobrazeni(page, "Tabulka");
      assert(await row.getByRole("button", { name: /^Stav / }).isDisabled());
    }
    await row.locator("[data-cell=steps] button").click();
    await page.locator(".tc-steps-list label").first().waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await zobrazeni(page, "Karty");
    await snap("cards");
    // Karty vedle sebe jsou stejně vysoké a nic v nich není uříznuté napůl.
    const karty = await page.locator(".mu-card").evaluateAll((nodes) => nodes.map((n) => {
      const r = n.getBoundingClientRect(), meta = n.querySelector(".mu-meta").getBoundingClientRect();
      return { top: Math.round(r.top), vyska: Math.round(r.height), napul: [...n.querySelectorAll(".mu-meta > *")].some((e) => { const b = e.getBoundingClientRect(); return b.top < meta.bottom - 1 && (b.bottom > meta.bottom + 1 || b.right > meta.right + 1); }) };
    }));
    assert(karty.length && karty.every((k) => karty.every((d) => d.top !== k.top || d.vyska === k.vyska)), "karty v řadě lícují");
    assert(!karty.some((k) => k.napul), "údaje na kartě nejsou uříznuté");
    await zobrazeni(page, "Tabulka");
    await page.getByRole("columnheader", { name: "Název" }).getByRole("button").click();
    assert.equal(await page.getByRole("columnheader", { name: "Název" }).getAttribute("aria-sort"), "ascending");
    await snap("table");
    await page.getByRole("button", { name: /^Filtry/ }).click();
    await page.getByRole("dialog", { name: "Filtry a zobrazení" }).waitFor();
    await snap("filters");
    await page.keyboard.press("Escape");
    const modal = page.getByRole("dialog");
    await modal.waitFor({ state: "detached" });
    if (width === 1440) {
      await page.getByRole("button", { name: "Seznam", exact: true }).click();
      await page.evaluate(() => window.dispatchEvent(new CustomEvent("focusQuickAdd")));
      await page.waitForFunction(
        () => document.activeElement?.name === "quick-add-task",
      );
      await page.getByRole("button", { name: "Skrýt rychlé přidání" }).click();
      await page.getByRole("button", { name: "Nový úkol" }).first().click();
      await page.locator(".nt-root .zt-dialog").waitFor();
      await page.keyboard.press("Escape");
      await page.locator(".nt-root .zt-dialog").waitFor({ state: "detached" });
      await page.getByRole("button", { name: /^Filtry/ }).click();
      await modal.getByRole("button", { name: "Pohledy", exact: true }).or(modal.getByRole("radio", { name: "Pohledy" })).first().click();
      await modal.getByLabel("Název pohledu").fill("Týmový pohled");
      await modal.getByRole("button", { name: "Uložit", exact: true }).click();
      await page.reload();
      await page.locator(".mu-page [data-task]").first().waitFor();
      await page.getByRole("button", { name: /^Filtry/ }).click();
      await modal.getByRole("button", { name: "Pohledy", exact: true }).or(modal.getByRole("radio", { name: "Pohledy" })).first().click();
      await modal.getByRole("button", { name: "Týmový pohled" }).click();
      await page.getByRole("button", { name: "Vybrat", exact: true }).click();
      await page.locator(".mu-row input[type=checkbox]").first().check();
      await page.locator(".mu-row input[type=checkbox]").nth(1).check();
      await page.getByRole("button", { name: /Upravit výběr/ }).click();
      await modal.getByRole("button", { name: "Priorita" }).click();
      await page.getByRole("option", { name: "Nízká" }).click();
      await page.waitForFunction(
        () =>
          window.writes.filter(
            (w) =>
              w.patch.priority === "low" && w.filters.workspace_id === "ws-a",
          ).length === 2,
      );
    }
    assert.deepEqual(errors, []);
    await context.close();
    console.log(width, "OK");
  }
} finally {
  await browser?.close();
  await server.close();
}
