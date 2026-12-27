import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

import { fixture } from "./task-fixture.mjs";
import { planFixture } from "./plan-fixture.mjs";
import appPackage from "../package.json" with { type: "json" };
const APP_VERSION = appPackage.version;
const stress = process.env.PLAN_STRESS === "1";
const extra = planFixture({ stress });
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
    await page.goto(origin + "/#timeline", {
      waitUntil: "domcontentloaded",
      timeout: 90000,
    });
    await page.locator(".boot").waitFor({ state: "detached" });
    await page.locator(".zp-ui .block").first().waitFor();
    const snap = async (mode) => {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        animations: "disabled",
        path: dir + "/" + mode + width + ".png",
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
    await click("Historie plánu");
    await modal.getByText(/Zatím tu nejsou/).waitFor();
    await page.keyboard.press("Escape");
    const isMobile = width < 768;
    const showBacklog = async () => {
      if (isMobile)
        await root
          .locator(".pv-switch")
          .getByRole("button", { name: /Bez plánu/ })
          .click();
    };
    const showSchedule = async () => {
      if (isMobile) await root.locator(".pv-switch").getByRole("button", { name: "Den", exact: true }).click();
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
        await root.getByRole("button", { name: "Doplnit den" }).count(),
        0,
      );
      await showBacklog();
      assert.equal(await root.getByRole("checkbox").count(), 0);
      await snap("readonly");
    } else {
      if (isMobile) {
        await root.locator(".pv-completed").click();
        await root.locator('.pv-flow [data-task-id="t3"]').waitFor();
        await root.locator(".pv-completed").click();
        await root.locator(".pv-switch").getByRole("button", { name: "Agenda" }).click();
        await showSchedule();
        await root.locator(".pv-day-strip button").nth(2).click();
        await click("Doplnit den");
        await modal.getByRole("button", { name: "Všechny úkoly" }).click();
        await modal
          .getByLabel("Hledat úkol pro tento den")
          .fill("Doplnit reference");
        await modal.getByRole("button", { name: /Doplnit reference/ }).click();
        await snap("fill");
        await modal.getByRole("button", { name: "Přidat · 1" }).click();
        await modal.waitFor({ state: "detached" });
        assert((await saved()).dates.t12);
        await click("Vrátit rozvržení");
        assert(!(await saved()).dates.t12);
        await root.locator(".pv-day-strip button").first().click();
        await click("Možnosti · Návrh obálky");
        await modal.getByRole("button", { name: "Jiný den a čas" }).click();
        await modal.locator(".pv-options.days button").nth(1).click();
        await modal.getByText(/Překročení kapacity/).waitFor();
        await page.keyboard.press("Escape");
        await modal.waitFor({ state: "detached" });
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
      await showBacklog();
      await click("Navrhnout rozvrh");
      const proposal = modal.locator(".schedule-day .proposal").first();
      await proposal.waitFor();
      await modal.getByText(/^Zbývá /).first().waitFor();
      await snap("suggest");
      const remaining = await modal.locator(".schedule-day header strong").first().innerText();
      await proposal.click();
      assert.notEqual(await modal.locator(".schedule-day header strong").first().innerText(),remaining);
      await proposal.click();
      assert.equal(await modal.locator(".schedule-day header strong").first().innerText(),remaining);
      if (width === 1440) {
        await page.evaluate(() => {
          const saved = JSON.parse(localStorage.getItem("plan-ws-a"));
          saved.revision = crypto.randomUUID();
          saved.plan.capacity = 300;
          localStorage.setItem("plan-ws-a", JSON.stringify(saved));
        });
        await modal.getByRole("button", { name: /Použít návrh/ }).click();
        await modal.getByText(/Plán se mezitím změnil/).waitFor();
        assert.equal((await saved()).capacity, 300);
        assert(!(await saved()).dates.t12);
        await click("Načíst znovu");
        await click("Navrhnout rozvrh");
        await proposal.waitFor();
      }
      await modal.getByRole("button", { name: /Použít návrh/ }).click();
      await modal.waitFor({ state: "detached" });
      assert((await saved()).dates.t12);
      assert(!(await saved()).dates.t14);
      assert(!(await saved()).dates.t15);
      await click("Vrátit rozvržení");
      await showSchedule();
      await root.locator(".pv-load").click();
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
      if (!isMobile) await click("4 týdny");
      await click("Vpřed");
      await click("Dnes");
      if (!isMobile) await click("7 dní");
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
      await click("Historie plánu");
      await modal.locator(".pv-history article").first().waitFor();
      await snap("history");
      await page.keyboard.press("Escape");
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
        {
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
          await root.locator(".pv-load").click();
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
    console.log(width, "OK");
    await context.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
