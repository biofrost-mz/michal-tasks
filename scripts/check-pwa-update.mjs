import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

// Aktualizace PWA (etapa 9): dva produkční buildy za sebou na stejné adrese.
// Otevřená aplikace se po nasazení nesmí sama načíst znovu (rozepsaný text by se
// ztratil). Má nabídnout lištu a novou verzi načíst až po potvrzení.
const root = path.resolve("scratch/pwa-update");
const outA = path.join(root, "a");
const outB = path.join(root, "b");
const shots = path.join(root, "snimky");
await rm(root, { recursive: true, force: true });
await mkdir(shots, { recursive: true });
const build = (out, version) =>
  execFileSync("npx", ["vite", "build", "--outDir", out, "--emptyOutDir", "--logLevel", "error"], {
    stdio: "inherit",
    // Izolovaná data: zástupná adresa Supabase má přednost před .env.local, požadavky mimo server se ruší.
    env: { ...process.env, VITE_APP_VERSION: version, VITE_SUPABASE_URL: "https://example.invalid", VITE_SUPABASE_ANON_KEY: "test-anon-key" },
  });
build(outA, "pwa-test-a");
build(outB, "pwa-test-b");

let current = outA;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon" };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  let file = path.join(current, decodeURIComponent(url.pathname));
  try { if ((await stat(file)).isDirectory()) file = path.join(file, "index.html"); } catch { file = path.join(current, "index.html"); }
  try {
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;

const passed = [];
const ok = (name) => { passed.push(name); console.log("✓ " + name); };
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  for (const size of [{ name: "desktop", width: 1280, height: 800 }, { name: "iphone", width: 390, height: 844, mobile: true }]) {
    current = outA;
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, isMobile: Boolean(size.mobile), hasTouch: Boolean(size.mobile), deviceScaleFactor: 2 });
    await context.route("**/*", (route) => (new URL(route.request().url()).origin === origin ? route.continue() : route.abort()));
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    let loads = 0;
    page.on("load", () => { loads += 1; });
    await page.goto(origin + "/");
    await page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 20000 });
    await page.locator('input[type="email"]').first().waitFor();
    await page.waitForTimeout(500);
    const loadsBefore = loads;
    ok(`${size.name}: verze A je nainstalovaná a stránka se při první instalaci nenačetla znovu (${loadsBefore}× load)`);
    assert.equal(loadsBefore, 1, "první instalace načetla stránku znovu");

    await page.locator('input[type="email"]').first().fill("rozepsano@example.invalid");
    const scriptA = await page.evaluate(() => document.querySelector('script[type="module"][src*="/assets/"]')?.getAttribute("src"));
    current = outB;
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update()));
    await page.getByText("Je dostupná nová verze").waitFor({ timeout: 20000 });
    await page.waitForTimeout(1500);
    assert.equal(loads, loadsBefore, "aplikace se po nasazení sama načetla znovu");
    assert.equal(await page.locator('input[type="email"]').first().inputValue(), "rozepsano@example.invalid");
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(shots, `${size.name}-lista.png`) });
    ok(`${size.name}: nová verze ukáže lištu a rozepsaný text zůstane`);

    await page.getByRole("button", { name: "Aktualizovat" }).click();
    await page.waitForFunction((a) => document.querySelector('script[type="module"][src*="/assets/"]')?.getAttribute("src") !== a, scriptA, { timeout: 20000 });
    await page.locator('input[type="email"]').first().waitFor();
    assert.equal(await page.getByText("Je dostupná nová verze").count(), 0);
    ok(`${size.name}: po potvrzení běží verze B a lišta zmizela`);
    await context.close();
  }
  console.log(`\nAktualizace PWA: ${passed.length} kontrol prošlo.`);
} finally {
  await browser?.close();
  server.close();
}
