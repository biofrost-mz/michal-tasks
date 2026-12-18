import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

// Oznámení a potvrzení v novém stylu (etapa 9). Vývojová stránka ?feedback-demo=1,
// bez dat. API useToast/useConfirm je stejné jako dřív.
const dir = "scratch/etapa9-oznameni";
await mkdir(dir, { recursive: true });
const server = await createServer({ server: { host: "127.0.0.1", port: 0, open: false }, logLevel: "error" });
const passed = [];
const ok = (n) => { passed.push(n); console.log("✓ " + n); };
let browser;
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  const errors = [];
  for (const v of [
    { name: "desktop-tmavy", width: 1280, height: 800, theme: "dark", accent: "amber" },
    { name: "iphone-svetly", width: 390, height: 844, mobile: true, theme: "light", accent: "sky" },
  ]) {
    const context = await browser.newContext({ viewport: { width: v.width, height: v.height }, isMobile: !!v.mobile, hasTouch: !!v.mobile, deviceScaleFactor: 2 });
    await context.addInitScript((s) => localStorage.setItem("mt3:settings", JSON.stringify(s)), { themeMode: v.theme, accent: v.accent });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`${origin}/?feedback-demo=1`);
    const btn = (n) => page.getByRole("button", { name: n, exact: true });

    await btn("toast-success").click();
    await btn("toast-error").click();
    const items = page.locator(".toast-item");
    await items.nth(1).waitFor();
    assert.equal(await page.locator(".toast-item.success [role=status]").innerText(), "Úkol uložen");
    assert.equal(await page.locator(".toast-item.error [role=alert]").innerText(), "Nepodařilo se uložit změny");
    const look = await page.locator(".toast-item.success .zt-notice").evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, radius: cs.borderRadius, mode: el.closest("[data-zt]")?.dataset.mode, accent: el.closest("[data-zt]")?.dataset.accent, svg: !!el.querySelector("svg") };
    });
    assert.equal(look.mode, v.theme === "dark" ? "dark" : "light");
    assert.equal(look.accent, v.accent === "sky" ? "blue" : v.accent);
    assert.equal(look.radius, "16px");
    assert.ok(look.svg, "ikona Lucide místo znaku");
    assert.equal(look.bg, v.theme === "dark" ? "rgb(27, 37, 33)" : "rgb(255, 255, 255)");
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${dir}/${v.name}-oznameni.png` });
    ok(`${v.name}: oznámení v novém stylu podle motivu a akcentu, chyba jako alert`);
    await items.first().waitFor({ state: "detached", timeout: 8000 });
    await items.first().waitFor({ state: "detached", timeout: 8000 });

    await btn("confirm-delete").click();
    const dialog = page.getByRole("dialog", { name: "Potvrdit akci" });
    await dialog.waitFor();
    await dialog.getByText("Smazat projekt Web Forma?", { exact: false }).waitFor();
    const danger = await dialog.getByRole("button", { name: "Smazat" }).evaluate((el) => el.className);
    assert.match(danger, /btn--danger/);
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${dir}/${v.name}-potvrzeni.png` });
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    assert.equal(await page.locator("[data-result]").innerText(), "false");
    await btn("confirm-delete").click();
    await page.getByRole("dialog").getByRole("button", { name: "Smazat" }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    assert.equal(await page.locator("[data-result]").innerText(), "true");
    ok(`${v.name}: potvrzení je dialog, Escape zruší, Smazat potvrdí`);

    await btn("confirm-primary").click();
    const primary = await page.getByRole("dialog").getByRole("button", { name: "Obnovit" }).evaluate((el) => el.className);
    assert.match(primary, /btn--primary/);
    await page.getByRole("dialog").getByRole("button", { name: "Zrušit" }).click();
    assert.equal(await page.locator("[data-result]").innerText(), "false");
    await page.waitForFunction(() => document.activeElement?.textContent === "confirm-primary", null, { timeout: 3000 });
    ok(`${v.name}: vlastní akce má hlavní tlačítko, Zrušit vrátí fokus`);
    await context.close();
  }
  assert.deepEqual(errors, [], errors.join("\n"));
  console.log(`\nOznámení a potvrzení: ${passed.length} kontrol prošlo.`);
} finally {
  await browser?.close();
  await server.close();
}
