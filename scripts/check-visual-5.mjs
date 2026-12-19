import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

import { fixture } from "./task-fixture.mjs";
import { extra } from "./project-chat-fixture.mjs";
const dir = "scratch/audit5/" + (process.env.AUDIT_RUN || "after");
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

  const failures = [];
  for (const [width, height] of [
    [320, 568],
    [390, 760],
    [768, 900],
    [1024, 768],
    [1440, 900],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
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
          body:
            fixture.replace("innerWidth===320", "false") +
            extra +
            `
const long="KontrolaPodkladůProProsincovouKampaň".repeat(3)
space.projects[0].name="Web Forma a nová vizuální identita studia"
space.tasks[0].title="Odeslat návrh kampaně ke schválení klientovi"
space.tasks[0].subtasks[1].text=long
space.tasks[0].waiting_for=long
space.tasks[2].waiting_for="Stará překážka"
space.tasks.push({...space.tasks[0],id:"t4",title:long,status:"todo"})
`,
        });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const go = async (route) => {
      await page.goto(origin + "/#" + route, { timeout: 90000 });
      await page.locator(".boot").waitFor({ state: "detached" });
    };
    const snap = async (mode) => {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      await page.screenshot({ path: dir + "/" + mode + width + ".png" });
      const problems = await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            "main, [role=dialog],.pj-page, .tc-entry, .pc-main, .td-hero, .pj-lane, .pj-row, .pj-tile,.pj-card, .td-sub-row, .pc-stream, .pc-bottom, .td-body, .pj-jumps, .pc-prompts, .tc-meta",
          ),
        ]
          .filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 2)
          .map((e) => [e.className, e.scrollWidth - e.clientWidth]),
      );
      if (problems.length) failures.push({ width, mode, problems });
      console.log(width, mode, problems);
      if (mode === "chat" || mode === "empty") {
        const visible = await page
          .locator('.pc-bottom button[type="submit"]')
          .evaluate((el) => {
            const rect = el.getBoundingClientRect();
            const dock = document.querySelector(".zs-dock");
            return (
              rect.bottom <=
                (dock?.getBoundingClientRect().top || innerHeight) &&
              rect.right <= innerWidth &&
              rect.top > 0
            );
          });
        if (!visible)
          failures.push({
            width,
            mode,
            issue: "Odeslání mimo viditelnou plochu",
          });
      }
    };
    await go("tasks");
    const row = page.locator('[data-task="t1"]');
    await row.waitFor();
    await snap("tasks");
    await row.locator(".tc-title").click();
    const drawer = page.getByRole("dialog", { name: /Detail úkolu:/ });
    await drawer.waitFor();
    await snap("detail");
    const title = drawer.getByPlaceholder("Název úkolu");
    if (
      !(await title.evaluate(
        (el) =>
          el.scrollHeight <= el.clientHeight + 1 &&
          el.scrollWidth <= el.clientWidth + 1,
      ))
    )
      failures.push({ width, issue: "Oříznutý nadpis detailu" });
    await title.fill("Nový návrh\npro klienta");
    await title.press("Enter");
    await page.waitForFunction(() =>
      window.writes.some((w) => w.patch.title === "Nový návrh pro klienta"),
    );
    await drawer.getByRole("button", { name: "Zavřít detail úkolu" }).click();
    await page.locator(".tc-modes button").nth(1).click();
    await snap("cards");
    await go("projects");
    await page.locator(".pj-title").first().waitFor();
    await snap("projects");
    await page.locator(".pj-title").first().click();
    await page.locator(".pj-row").last().waitFor();
    await snap("rows");
    const click = (name) =>
      page
        .locator(".pj-page")
        .getByRole("button", { name, exact: true })
        .first()
        .click();
    await click("Kanban");
    await snap("kanban");
    const jumps = page.locator(".pj-jumps");
    if (await jumps.isVisible()) {
      await jumps.locator("button").last().click();
      await page.waitForFunction(() => {
        const el = document.querySelector(".pj-lanes");
        return el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
      });
    }
    await click("AI chat");
    await page.locator(".pc-question").first().waitFor();
    await click("Nový chat");
    await snap("empty");
    await click("Na co se dnes zaměřit?");
    await click("Odeslat dotaz");
    await page.locator(".pc-response").waitFor();
    await snap("chat");
    assert.deepEqual(errors, []);
    await context.close();
  }
  assert.deepEqual(failures, []);
} finally {
  await browser?.close();
  await server.close();
}
