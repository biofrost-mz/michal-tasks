// Plán · časová osa dne, nedokončené z minula, pořadí a pevný začátek. Data jsou vymyšlená, síť je zakázaná, čas je pevný.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";
import { fixture } from "./task-fixture.mjs";
import { planFixture } from "./plan-fixture.mjs";
import appPackage from "../package.json" with { type: "json" };

const dir = "scratch/plan-den";
await mkdir(dir, { recursive: true });
const data = fixture + planFixture({ extraPlan: "dates.t10={date:day(-1)};dates.t11={date:day(-2),locked:true};dates.t2={date:day(0)};" });
const server = await createServer({ server: { host: "127.0.0.1", port: 0, open: false }, cacheDir: "node_modules/.vite-plan-den", logLevel: "error" });
await server.listen();
const origin = new URL(server.resolvedUrls.local[0]).origin;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });

async function otevri(width, mode) {
  const mobil = width < 768;
  const context = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: mode, hasTouch: mobil, isMobile: mobil, serviceWorkers: "block", reducedMotion: "reduce" });
  await context.clock.install({ time: new Date("2026-12-23T10:20:00") });
  await context.addInitScript(v => { localStorage.setItem("lastWorkspaceId", "ws-a"); localStorage.setItem("mt3:onboarding_done", "1"); localStorage.setItem("zentero:seen-version", v); }, appPackage.version);
  await context.route("**/*", r => {
    const url = new URL(r.request().url());
    if (url.origin !== origin) return r.abort();
    return url.pathname === "/src/supabase.js" ? r.fulfill({ contentType: "application/javascript", body: data }) : r.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.chyby = [];
  page.on("pageerror", e => page.chyby.push(e.message));
  await page.goto(`${origin}/#timeline`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.locator(".boot").waitFor({ state: "detached", timeout: 40000 });
  await page.locator(".pv-hero").waitFor();
  return page;
}
const D = n => { const d = new Date("2026-12-23T12:00:00"); d.setDate(d.getDate() + n); return d.toLocaleDateString("sv-SE"); };

for (const [width, mode] of [[390, "dark"], [320, "light"], [1440, "light"]]) {
  const page = await otevri(width, mode), mobil = width < 768;
  const root = page.locator(".zp-root"), okno = root.getByRole("dialog"), tl = name => root.getByRole("button", { name, exact: true }).first();
  const dates = () => page.evaluate(() => JSON.parse(localStorage.getItem("plan-ws-a"))?.plan.dates);
  const ulozeno = fn => page.waitForFunction(([f]) => { const p = JSON.parse(localStorage.getItem("plan-ws-a"))?.plan.dates; return p && new Function("d", `return ${f}`)(p); }, [fn]);
  const poradi = () => root.locator(".pv-slot [data-task-id]").evaluateAll(l => l.map(e => e.dataset.taskId));
  const vratit = async () => { await tl("Vrátit rozvržení").click(); await root.locator(".zp-toast").waitFor({ state: "detached" }); };
  const nabidka = async (nazev, volba) => { await tl(`Možnosti · ${nazev}`).click(); await okno.getByRole("button", { name: volba, exact: true }).click(); await okno.waitFor({ state: "detached" }); };
  if (!mobil) await root.locator(".toolbar").getByRole("button", { name: "Den", exact: true }).click();
  await root.locator(".pv-flow").waitFor();
  await page.screenshot({ path: `${dir}/den-${width}.png` });
  const m = await page.evaluate(() => {
    const box = e => e.getBoundingClientRect(), all = s => [...document.querySelectorAll(s)].filter(e => e.offsetParent);
    return { presah: document.documentElement.scrollWidth - innerWidth, osa: box(document.querySelector(".pv-flow")).top,
      karty: all(".pv-slot .pv-flow-card").map(e => [Math.round(box(e).left), Math.round(box(e).right)].join()),
      nastroje: all(".pv-flow-tools").map(e => [...e.children].map(c => { const s = box(c.querySelector("svg")); return s.top + s.height / 2; })) };
  });
  assert.ok(m.presah <= 1, "stránka nepřetéká");
  assert.equal(new Set(m.karty).size, 1, "úkoly lícují");
  assert.ok(m.nastroje.every(n => Math.abs(n[0] - n.at(-1)) < 2), `ikony úkolu jsou v jedné výšce ${JSON.stringify(m.nastroje)}`);
  if (width === 390) assert.ok(m.osa < 600, `rozvrh začíná na první obrazovce (${m.osa})`);
  await root.getByText(/Nedokončené/).waitFor();
  if (width === 320) { // prostor jen pro čtení
    for (const nazev of ["Na dnes", "Rozložit", "Přidat úkol", "Doplnit den"]) assert.equal(await root.getByRole("button", { name: nazev }).count(), 0, `${nazev} jen pro editora`);
    assert.equal(await root.getByRole("button", { name: /^Možnosti ·/ }).count(), 0);
    assert.deepEqual(page.chyby, []); await page.context().close(); console.log(width, "jen čtení OK"); continue;
  }
  // Časy vycházejí z teď a z odhadů: 2 h a 1 h 30 min (nejdřív rozdělaný úkol).
  assert.deepEqual(await root.locator(".pv-slot > time b").allTextContents(), ["10:20", "12:20", "13:50"]);
  assert.equal((await poradi())[0], "t0", "rozdělaný úkol je první");
  // Nedokončené: na dnes, vrátit, rozložit. Den bez kapacity se přeskočí.
  await tl("Na dnes").click();
  await ulozeno(`d.t10.date==="${D(0)}" && d.t11.date==="${D(0)}" && !d.t11.locked`);
  assert.equal(await root.getByText(/Nedokončené/).count(), 0);
  await vratit();
  await ulozeno(`d.t10.date==="${D(-1)}"`);
  if (mobil) await root.locator(".pv-carried-head").click();
  await page.screenshot({ path: `${dir}/minula-${width}.png` });
  await tl("Rozložit").click();
  await ulozeno(`d.t10.date>="${D(0)}" && d.t11.date>"${D(0)}"`);
  await vratit();
  // Pořadí přes nabídku, čas se přepočítá.
  const pred = await poradi();
  await nabidka("Mobilní verze", "Níž");
  await ulozeno("d.t0.order===1");
  assert.deepEqual(await poradi(), [pred[1], pred[0], pred[2]]);
  await vratit();
  // Přetažení úchytem: poslední úkol na začátek.
  // Vyšší karty mohou mít poslední úchyt pod spodní navigací.
  await root.locator(".pv-slot .pv-grip").last().evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const uchyt = await root.locator(".pv-slot .pv-grip").last().boundingBox(), cil = await root.locator(".pv-slot .pv-flow-card").first().boundingBox();
  const x = uchyt.x + uchyt.width / 2, y = uchyt.y + uchyt.height / 2, kam = cil.y + 8;
  if (mobil) {
    const cdp = await page.context().newCDPSession(page), bod = yy => [{ x, y: yy }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: bod(y) });
    for (let i = 1; i <= 12; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: bod(y + (kam - y) * i / 12) }); await page.clock.runFor(16); }
    await page.screenshot({ path: `${dir}/tazeni-${width}.png` });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, kam + 40, { steps: 6 }); await page.mouse.move(x, kam, { steps: 6 });
    await page.screenshot({ path: `${dir}/tazeni-${width}.png` });
    await page.mouse.up();
  }
  await ulozeno(`d.${pred[2]}.order===0`);
  assert.deepEqual(await poradi(), [pred[2], pred[0], pred[1]]);
  await page.clock.runFor(100);
  await vratit();
  // Pevný začátek
  await tl("Možnosti · Návrh obálky").click();
  await okno.getByRole("button", { name: "Jiný den a čas" }).click();
  await okno.getByLabel("Začátek", { exact: true }).last().fill("17:00");
  await page.screenshot({ path: `${dir}/zacatek-${width}.png` });
  await okno.getByRole("button", { name: "Uložit" }).click();
  await ulozeno("d.t1.at===1020");
  assert.equal(await root.locator(".pv-slot[data-fixed] > time b").textContent(), "17:00");
  await root.getByText(/^Volno /).first().waitFor();
  // Zítra jedním klepnutím, začátek zůstane.
  await nabidka("Návrh obálky", "Na zítra");
  await ulozeno(`d.t1.date==="${D(1)}" && d.t1.at===1020`);
  if (mobil) { // přejetí prstem na další den a zpět
    const cdp = await page.context().newCDPSession(page);
    const prejed = async (od, dx) => {
      const yy = (await root.locator(".pv-flow").boundingBox()).y + 30;
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: od, y: yy }] });
      for (let i = 1; i <= 6; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: od + dx * i / 6, y: yy }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    };
    await prejed(300, -180);
    await root.locator(`.pv-flow[data-day="${D(1)}"]`).waitFor();
    await prejed(100, 180);
    await root.locator(`.pv-flow[data-day="${D(0)}"]`).waitFor();
  }
  assert.equal(await page.evaluate(() => window.writes.filter(w => w.table === "tasks").length), 0, "rozvrh nemění samotné úkoly");
  assert.ok(await dates());
  assert.deepEqual(page.chyby, []);
  await page.context().close();
  console.log(width, "OK");
}
await browser.close();
await server.close();
process.exit(0);
