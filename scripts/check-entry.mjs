import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";
import { fixture as base } from "./task-fixture.mjs";

const extra = `
data["ws-a"].tags=[{id:"g1",name:"Instagram",color:"#d9480f",workspace_id:"ws-a"}];
for(const month of ["říjen","listopad"])data["ws-a"].tasks.push({
 id:month,title:"Připravit příspěvek na Instagram "+month,status:"done",project_id:"p1",workspace_id:"ws-a",created_by:user.id,
 subtasks:["Připravit grafiku","Napsat text","Naplánovat publikaci"].map((text,id)=>({text,id,done:true}))
});
`;
const dir = "scratch/entry311";
await mkdir(dir, { recursive: true });
process.env.VITE_SUPABASE_URL = "https://example.invalid";
process.env.VITE_SUPABASE_ANON_KEY = "test-anon-key";
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, open: false },
  logLevel: "error",
});
const passed = [];
const ok = (m) => {
  passed.push(m);
  console.log("✓ " + m);
};
let browser;
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({
    executablePath:
      process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
  });
  const errors = [];
  for (const width of [1440, 390, 360]) {
    const touch = width < 768;
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      hasTouch: touch,
      isMobile: touch,
      serviceWorkers: "block",
      colorScheme: width === 390 ? "dark" : "light",
    });
    await context.addInitScript(() =>
      localStorage.setItem("lastWorkspaceId", "ws-a"),
    );
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/src/supabase.js")
        return route.fulfill({
          contentType: "application/javascript",
          body: base + extra,
        });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(16000);
    page.on("pageerror", (e) => errors.push(`${width}: ${e.message}`));
    await page.goto(origin + "/#tasks", {
      waitUntil: "domcontentloaded",
      timeout: 90000,
    });
    await page.locator(".boot").waitFor({ state: "detached" });

    await page.getByText("Zkontrolovat faktury").first().waitFor();
    await page.evaluate(() =>
      window.dispatchEvent(new CustomEvent("openQuickAddModal")),
    );
    const input = page.locator('input[name="task-title"]');
    await input.fill("Připravit příspěvek na Instagram");
    const box = page.locator(".entry-box");
    await box.getByText("Web Forma").waitFor();
    assert.ok(await box.evaluate((e) => e.scrollWidth <= e.clientWidth));
    await page.screenshot({ path: dir + "/" + width + ".png" });
    await box.getByText("Uložit šablonu").click();
    await page
      .getByRole("button", { name: "Uložit", exact: true })
      .last()
      .click();
    await box.getByText("Uložit šablonu").waitFor({ state: "detached" });
    await box.getByText("Pravidlo pro", { exact: false }).click();
    await page
      .getByRole("button", { name: "Uložit", exact: true })
      .last()
      .click();
    await box.getByText("Podle pravidla").waitFor();
    await box.getByText("Použít vše").click();
    await page
      .locator(".nt-root")
      .getByText("Napsat text", { exact: true })
      .first()
      .waitFor();
    assert.equal(await input.inputValue(), "Připravit příspěvek na Instagram");
    await page.goto(origin + "/#workspace-settings");
    await page.reload();
    const settings = page.locator(".sp-root");
    await settings
      .locator(".entry-rule")
      .filter({ hasText: "příspěvek" })
      .waitFor();
    await settings.locator(".entry-rule").click();
    await page
      .getByLabel("Klíčová slova nebo fráze")
      .fill("příspěvek, reklama");
    await page
      .getByRole("button", { name: "Uložit", exact: true })
      .last()
      .click();
    await settings
      .locator(".entry-rule")
      .filter({ hasText: "reklama" })
      .click();
    await page.getByRole("button", { name: "Smazat pravidlo" }).click();
    await settings.locator(".entry-rule").waitFor({ state: "detached" });
    assert.deepEqual(errors, []);
    ok("Návrhy, šablona, pravidlo a přijetí · " + width);
    await context.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
