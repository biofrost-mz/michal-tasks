// Jednotný kalendář: stejný vzhled a chování na všech místech, kde se vybírá datum. Data jsou vymyšlená, síť je zakázaná.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";
import fixture from "./ukladani-fixture.mjs";

const snimky = process.env.ZT_SHOTS;
if (snimky) await mkdir(snimky, { recursive: true });
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, open: false }, cacheDir: "node_modules/.vite-kalendar", logLevel: "error",
  plugins: [{ name: "fixture", enforce: "pre", load: id => id.split("?")[0].endsWith("/src/supabase.js") ? fixture : undefined }],
});
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });

async function otevri(stranka, width, mode) {
  const mobil = width < 768;
  const context = await browser.newContext({ viewport: { width, height: width === 320 ? 640 : 844 }, isMobile: mobil, hasTouch: mobil, serviceWorkers: "block" });
  await context.addInitScript(m => {
    localStorage.setItem("lastWorkspaceId", "ws-a"); localStorage.setItem("mt3:onboarding_done", "1");
    localStorage.setItem("mt3:settings", JSON.stringify({ themeMode: m, accent: "green" }));
  }, mode);
  await context.route("**/*", r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.chyby = [];
  page.on("pageerror", e => page.chyby.push(e.message));
  await page.goto(`${origin}/#${stranka}`);
  await page.locator(".boot").waitFor({ state: "detached", timeout: 40000 });
  return page;
}

// Celý kalendář je vidět, sedm stejných sloupců, na telefonu dny na prst. Vybere 15. den příštího měsíce.
async function zkontroluj(page, nazev) {
  const k = page.locator(".zt-cal:visible");
  await k.waitFor();
  await page.waitForTimeout(350);
  if (snimky) await page.screenshot({ path: `${snimky}/${nazev}.png` });
  const m = await k.evaluate(e => {
    const box = n => { const r = n.getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
    return { cely: box(e), dny: [...e.querySelectorAll(".zt-cal-grid button")].map(box), volby: [...e.querySelectorAll(".zt-cal-presets button")].map(n => ({ ...box(n), cut: n.scrollWidth > n.clientWidth + 1 })), sirka: innerWidth, vyska: innerHeight };
  });
  assert.ok(m.cely.x >= 0 && m.cely.r <= m.sirka + 1 && m.cely.y >= 0, "kalendář nepřetéká");
  assert.ok(m.cely.b <= m.vyska + 1, `kalendář se vejde na výšku (${m.cely.b}/${m.vyska})`);
  assert.equal(m.dny.length % 7, 0);
  assert.ok(m.dny.every(d => Math.abs(d.w - m.dny[0].w) < 1 && Math.abs(d.h - m.dny[0].h) < 1), "dny jsou stejně velké");
  assert.ok(m.dny.every((d, i) => Math.abs(d.x - m.dny[i % 7].x) < 1), "dny lícují ve sloupcích");
  if (m.sirka < 768) assert.ok(m.dny[0].h >= 44, "den je dost velký na prst");
  assert.ok(m.volby.every(v => !v.cut), "rychlé volby se vejdou");
  await k.getByRole("button", { name: "Další měsíc" }).click();
  await k.locator(".zt-cal-grid button:not([data-outside])", { hasText: /^15$/ }).click();
}

const mista = {
  async projekt(page, nazev) {
    await page.locator(".pj-title").first().click();
    const pole = page.locator(".pj-add .zt-date");
    await pole.click();
    await zkontroluj(page, nazev);
    await page.waitForFunction(() => /15\. \d/.test(document.querySelector(".pj-add .zt-date").textContent));
    // Zrušit datum jde ze stejného místa.
    await pole.click();
    await page.locator(".zt-cal").getByRole("button", { name: "Bez termínu" }).click();
    await page.waitForFunction(() => document.querySelector(".pj-add .zt-date").textContent === "Termín");
  },
  async "novy-ukol"(page, nazev) {
    await page.getByRole("button", { name: "Nový úkol" }).first().click();
    const okno = page.getByRole("dialog");
    await okno.getByRole("button", { name: /^Termín/ }).first().click();
    await zkontroluj(page, nazev);
    await okno.getByRole("button", { name: /^Termín: .*15\. \d/ }).waitFor();
  },
  async pripominka(page, nazev) {
    await page.getByRole("button", { name: "Nový úkol" }).first().click();
    const okno = page.getByRole("dialog");
    const dalsi = okno.getByRole("button", { name: /Další možnosti/ }), pripominka = okno.getByRole("button", { name: /^Připomínka/ });
    await dalsi.or(pripominka).first().waitFor();
    if (!await pripominka.count()) await dalsi.click();
    await pripominka.first().click();
    await okno.getByLabel("Vlastní datum").click();
    await zkontroluj(page, nazev);
    await okno.getByLabel("Čas").fill("09:30");
    await okno.getByRole("button", { name: "Nastavit" }).click();
    await okno.getByRole("button", { name: /^Připomínka: .*15\. \d.*9:30/ }).waitFor();
  },
};
const stranky = { projekt: "projects", "novy-ukol": "dashboard", pripominka: "dashboard" };

async function klavesnice() {
  const page = await otevri("projects", 1280, "light");
  await page.locator(".pj-title").first().click();
  const pole = page.locator(".pj-add .zt-date");
  await pole.focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement?.getAttribute("aria-current") === "date");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.locator(".zt-cal").waitFor({ state: "detached" });
  await page.waitForFunction(() => document.activeElement?.matches(".pj-add .zt-date"), null, { timeout: 3000 });
  await page.keyboard.press("Enter");
  await page.locator(".zt-cal").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".zt-cal").waitFor({ state: "detached" });
  assert.deepEqual(page.chyby, []);
  await page.context().close();
}

const ukoly = [["klávesnice", klavesnice]];
for (const [width, mode] of [[320, "light"], [390, "dark"], [1280, "light"]]) {
  for (const misto of Object.keys(mista)) ukoly.push([`${misto} ${width} ${mode}`, async () => {
    const page = await otevri(stranky[misto], width, mode);
    await mista[misto](page, `${misto}-${width}-${mode}`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, "nic nepřetéká do strany");
    assert.deepEqual(page.chyby, []);
    await page.context().close();
  }]);
}
const chyby = [];
await Promise.all([0, 1].map(async () => {
  for (let u = ukoly.shift(); u; u = ukoly.shift()) {
    try { await u[1](); console.log(`OK  ${u[0]}`); } catch (e) { chyby.push(u[0]); console.error(`CHYBA  ${u[0]}\n  ${e.message}`); }
  }
}));
await browser.close();
await server.close();
if (chyby.length) { console.error(`Neprošlo: ${chyby.join(", ")}`); process.exit(1); }
