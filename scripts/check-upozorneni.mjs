// Upozornění, nabídka Více a piktogramy projektů. Data jsou vymyšlená, síť je zakázaná.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";
import zaklad from "./ukladani-fixture.mjs";

const snimky = process.env.ZT_SHOTS;
if (snimky) await mkdir(snimky, { recursive: true });
// Druhý prostor, správce systému; projekt p1 má piktogram v databázi, p2 jen v zařízení.
const fixture = zaklad
  .replace("?false:null", "?true:null")
  .replace("workspaces:[{", 'workspaces:[{id:"ws-b",name:"Dílna",created_at:iso(-80),owner:user.id},{')
  .replace("workspace_members:[{", 'workspace_members:[{workspaces:{id:"ws-b",name:"Dílna",created_at:iso(-80)},user_profiles:{...user,display_name:"Jan Šíma"},workspace_id:"ws-b",user_id:user.id,role:"owner",joined_at:iso(-80)},{')
  .replace('color,status:"active"', 'color,icon:id==="p1"?"house":null,status:"active"');
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, open: false }, cacheDir: "node_modules/.vite-upozorneni", logLevel: "error",
  plugins: [{ name: "fixture", enforce: "pre", load: id => id.split("?")[0].endsWith("/src/supabase.js") ? fixture : undefined }],
});
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });

async function otevri(stranka, { width, height = 844, mode = "light" }) {
  const mobil = width < 768;
  const context = await browser.newContext({ viewport: { width, height }, isMobile: mobil, hasTouch: mobil, serviceWorkers: "block" });
  await context.addInitScript(m => {
    localStorage.setItem("lastWorkspaceId", "ws-a"); localStorage.setItem("mt3:onboarding_done", "1");
    localStorage.setItem("mt3:settings", JSON.stringify({ themeMode: m, accent: "green" }));
    if (!sessionStorage.getItem("start")) { sessionStorage.setItem("start", "1"); localStorage.setItem("zentero.project-icon:p2", "rocket"); }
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
const boxy = l => l.evaluateAll(es => es.map(e => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), b: Math.round(r.bottom), cut: e.scrollWidth > e.clientWidth + 1 }; }));
const stejne = (b, k) => assert.ok(b.every(x => Math.abs(x[k] - b[0][k]) <= 1), `stejné ${k}: ${b.map(x => x[k])}`);
const foto = async (page, n) => { if (snimky) { await page.waitForTimeout(350); await page.screenshot({ path: `${snimky}/${n}.png` }); } };
const chyby = [];

async function projdi(width, mode) {
  const mobil = width < 768;
  const page = await otevri("notifications", { width, mode, height: width === 320 ? 640 : 844 });
  const radek = page.locator(".zn-row-main", { hasText: "Zkontrolovat faktury" });
  await radek.waitFor();
  assert.ok(await radek.locator(".zn-row-meta svg").count(), "řádek má piktogram projektu");

  // Piktogram vybraný dřív jen v tomto zařízení se přenese do databáze.
  await page.waitForFunction(() => window.__db.projects.find(p => p.id === "p2").icon === "rocket");
  await page.waitForFunction(() => localStorage.getItem("zentero.project-icon:p2") === null);
  assert.ok(await radek.locator("svg.lucide-rocket").count(), "přenesený piktogram je hned vidět");

  if (mobil) {
    const nastroje = await boxy(page.locator(".zn-toolbar > *")); stejne(nastroje, "y"); stejne(nastroje, "h");
    const karty = await boxy(page.locator(".zn-tab")); stejne(karty, "w"); assert.ok(karty.every(k => !k.cut), "popisky záložek se vejdou");
  }
  await foto(page, `seznam-${width}-${mode}`);
  await radek.click();
  const detail = page.getByRole("dialog", { name: "Zkontrolovat faktury" });
  const [zpet] = await boxy(detail.getByRole("button", { name: "Zavřít detail" }));
  assert.ok(zpet.w >= 44 && zpet.h >= 44);
  const akce = await boxy(detail.locator(".zn-btn-tile"));
  assert.equal(akce.length, 3); stejne(akce, "y"); stejne(akce, "w"); stejne(akce, "h");
  assert.ok(akce.every(a => a.h >= 44 && !a.cut));
  assert.ok(await detail.locator("svg.lucide-rocket").count(), "detail má piktogram projektu");
  await detail.getByRole("button", { name: "Posunout" }).click();
  const barvy = await detail.locator(".zt-cal").evaluate(k => { const b = e => getComputedStyle(e); return { dnes: b(k.querySelector("[aria-current=date]")).color, text: b(k).color, ram: b(k.querySelector(".zt-cal-presets button")).borderTopColor }; });
  assert.notEqual(barvy.dnes, barvy.text, "dnešek je zvýrazněný barvou"); assert.notEqual(barvy.ram, barvy.text, "rámeček volby je jemný");
  await foto(page, `detail-${width}-${mode}`);
  await detail.getByRole("group", { name: "Nový termín" }).getByRole("button", { name: /Zítra/ }).click();
  await detail.waitFor({ state: "detached" });
  await page.waitForFunction(() => { const d = new Date(); d.setDate(d.getDate() + 1); return window.__db.tasks.find(t => t.id === "t1").due_date === `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; });

  // Vrátit obnoví termín i upozornění.
  await page.locator(".toast-item").getByRole("button", { name: "Vrátit" }).click();
  await radek.waitFor();
  assert.notEqual(await page.evaluate(() => window.__db.tasks.find(t => t.id === "t1").due_date), await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }));

  // Odložení na vlastní den; stav se uloží k účtu, ne jen do zařízení.
  await radek.click();
  await detail.getByRole("button", { name: "Odložit" }).click();
  await detail.getByRole("button", { name: /Jiný den/ }).click();
  const kalendar = detail.locator(".zt-cal");
  assert.ok(await kalendar.locator("[aria-current=date]").isDisabled(), "odložit jde nejdřív na zítra");
  await kalendar.getByRole("button", { name: "Další měsíc" }).click();
  await foto(page, `odlozit-${width}-${mode}`);
  await kalendar.locator(".zt-cal-grid button:not([data-outside])", { hasText: /^15$/ }).click();
  await detail.waitFor({ state: "detached" });
  await radek.waitFor({ state: "detached" });
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForFunction(() => window.__db.user_preferences?.some(r => r.key === "notifications:ws-a" && Object.values(r.value).some(s => s.snoozedUntil > Date.now() + 864e5)));

  if (mobil) {
    await page.getByRole("navigation", { name: "Rychlá navigace" }).getByRole("button", { name: "Více" }).click();
    const more = page.getByRole("dialog", { name: "Více" });
    await page.waitForTimeout(350);
    const dlazdice = await boxy(more.locator(".zs-more-tiles button"));
    assert.equal(dlazdice.length, 6); stejne(dlazdice, "w"); stejne(dlazdice, "h"); assert.ok(dlazdice.every(d => !d.cut));
    const [telo] = await boxy(more.locator(".zs-more-body")), [lista] = await boxy(page.locator(".mobile-nav-surface"));
    assert.ok(telo.b <= lista.y + 1, `obsah nabídky končí nad lištou (${telo.b} / ${lista.y})`);
    await foto(page, `vice-${width}-${mode}`);
    await more.getByRole("button", { name: /Přepnout/ }).click();
    await more.getByRole("button", { name: /Dílna/ }).waitFor();
    await more.getByRole("button", { name: "Odhlásit se" }).scrollIntoViewIfNeeded();
    await more.getByRole("switch", { name: "Tmavý režim" }).click();
    await more.locator(`[role="switch"][aria-checked="${mode === "light"}"]`).waitFor();
    const zavrit = more.getByRole("button", { name: "Zavřít" });
    const [cil] = await boxy(zavrit);
    assert.ok(cil.w >= 44 && cil.h >= 44);
    await zavrit.click();
    await more.waitFor({ state: "hidden" });
  }
  await page.getByRole("button", { name: "Nastavení upozornění" }).click();
  await page.locator('.ws-settings-tabs [aria-current="page"]', { hasText: "Upozornění" }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, "nic nepřetéká do strany");
  assert.deepEqual(page.chyby, []);
  await page.context().close();
}

// Piktogram zvolený v úpravě projektu musí skončit v databázi, ne v zařízení.
async function piktogram() {
  const page = await otevri("projects", { width: 1280 });
  await page.getByRole("button", { name: /Upravit · Práce/ }).first().click();
  const okno = page.getByRole("dialog");
  await okno.getByRole("button", { name: "Kompas" }).click();
  await okno.getByRole("button", { name: "Uložit" }).click();
  await page.waitForFunction(() => window.__db.projects.find(p => p.id === "p3").icon === "compass");
  assert.equal(await page.evaluate(() => localStorage.getItem("zentero.project-icon:p3")), null);
  await page.context().close();
}

const ukoly = [["320 světlý", () => projdi(320, "light")], ["390 světlý", () => projdi(390, "light")], ["390 tmavý", () => projdi(390, "dark")], ["1440 světlý", () => projdi(1440, "light")], ["1440 tmavý", () => projdi(1440, "dark")], ["uložení piktogramu", piktogram]];
await Promise.all([0, 1].map(async () => {
  for (let u = ukoly.shift(); u; u = ukoly.shift()) {
    try { await u[1](); console.log(`OK  ${u[0]}`); } catch (e) { chyby.push(u[0]); console.error(`CHYBA  ${u[0]}\n  ${e.message}`); }
  }
}));
await browser.close();
await server.close();
if (chyby.length) { console.error(`Neprošlo: ${chyby.join(", ")}`); process.exit(1); }
