// Moje úkoly: hlavní plocha, záložky, čtyři zobrazení, plánování a rychlé okno. Data jsou vymyšlená, síť je zakázaná, čas je pevný.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";
import { fixture } from "./task-fixture.mjs";
import { planFixture } from "./plan-fixture.mjs";
import appPackage from "../package.json" with { type: "json" };

const dir = "scratch/moje-ukoly";
await mkdir(dir, { recursive: true });
const data = fixture + planFixture({ extraPlan: "dates.t10={date:day(-1)};dates.t2={date:day(0)};" });
const server = await createServer({ server: { host: "127.0.0.1", port: 0, open: false }, cacheDir: "node_modules/.vite-moje-ukoly", logLevel: "error" });
await server.listen();
const origin = new URL(server.resolvedUrls.local[0]).origin;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });

async function otevri(width, mode, body = data) {
  const mobil = width < 768;
  const context = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: mode, hasTouch: mobil, isMobile: mobil, serviceWorkers: "block", reducedMotion: "reduce" });
  await context.clock.install({ time: new Date("2026-12-23T10:20:00") });
  await context.addInitScript(v => { localStorage.setItem("lastWorkspaceId", "ws-a"); localStorage.setItem("mt3:onboarding_done", "1"); localStorage.setItem("zentero:seen-version", v); }, appPackage.version);
  await context.route("**/*", r => {
    const url = new URL(r.request().url());
    if (url.origin !== origin) return r.abort();
    return url.pathname === "/src/supabase.js" ? r.fulfill({ contentType: "application/javascript", body }) : r.continue();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.chyby = [];
  page.on("pageerror", e => page.chyby.push(e.message));
  await page.goto(`${origin}/#tasks`, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.locator(".boot").waitFor({ state: "detached", timeout: 40000 });
  await page.locator(".mu-group").first().waitFor();
  return page;
}
const D = n => { const d = new Date("2026-12-23T12:00:00"); d.setDate(d.getDate() + n); return d.toLocaleDateString("sv-SE"); };
const snimek = (page, name) => page.screenshot({ path: `${dir}/${name}.png` });

for (const [width, mode] of [[390, "dark"], [390, "light"], [1440, "light"], [1440, "dark"]]) {
  const page = await otevri(width, mode), mobil = width < 768, n = `${width}-${mode}`;
  for (const [key, label] of [["seznam", "Seznam"], ["karty", "Karty"], ["nastenka", "Nástěnka"], ["tabulka", "Tabulka"]]) {
    if (mobil) { await page.locator(".mu-view").click(); await page.waitForTimeout(200); if (key === "seznam") await snimek(page, `${n}-okno-zobrazeni`); await page.getByRole("dialog").getByRole("option", { name: label, exact: true }).click(); await page.getByRole("dialog").waitFor({ state: "detached" }); }
    else await page.locator(".mu-views").getByRole("button", { name: label, exact: true }).click();
    await page.waitForTimeout(250);
    await snimek(page, `${n}-${key}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${key} nepřetéká`);
  }
  assert.deepEqual(page.chyby, []);
  await page.context().close();
}

// Ovládání: rychlé okno, celý detail, plánování, dokončení, přetažení a vrácení.
for (const [width, mode] of [[390, "dark"], [1440, "light"]]) {
  const page = await otevri(width, mode), mobil = width < 768;
  const okno = name => page.getByRole("dialog", { name }), ukol = name => page.locator(".mu-page [data-task]").filter({ hasText: name }).first();
  const plan = fn => page.waitForFunction(f => { const d = JSON.parse(localStorage.getItem("plan-ws-a"))?.plan.dates; return d && new Function("d", `return ${f}`)(d); }, fn);
  const zpet = async text => { await page.locator(".fb-toast", { hasText: text }).last().getByRole("button", { name: "Vrátit" }).click(); };
  const zobrazeni = async label => {
    if (!mobil) return page.locator(".mu-views").getByRole("button", { name: label, exact: true }).click();
    await page.locator(".mu-view").click(); await okno("Zobrazení").getByRole("option", { name: label, exact: true }).click(); await okno("Zobrazení").waitFor({ state: "detached" });
  };
  // Rychlý pohled a celý detail.
  await ukol("Návrh obálky").locator(".mu-main").click();
  const rychle = mobil ? okno("Úkol") : page.locator(".mu-panel");
  await rychle.getByRole("heading", { name: "Návrh obálky" }).waitFor();
  await page.waitForTimeout(250);
  await snimek(page, `ovladani-${width}-rychle`);
  await rychle.getByRole("button", { name: "Dělám", exact: true }).click();
  await rychle.locator('[aria-pressed=true]', { hasText: "Dělám" }).waitFor();
  await rychle.getByRole("button", { name: /^Priorita/ }).click();
  await page.getByRole("option", { name: "Nízká" }).click();
  await rychle.getByRole("button", { name: "Priorita · Nízká" }).waitFor();
  await rychle.getByRole("button", { name: /Poznámky/ }).click();
  const detail = page.getByRole("dialog", { name: /^Detail úkolu/ });
  await detail.getByText("Přílohy", { exact: true }).waitFor();
  await snimek(page, `ovladani-${width}-poznamky`);
  await detail.getByRole("radio", { name: "Více" }).check({ force: true });
  await detail.getByText("Opakování", { exact: true }).waitFor();
  await snimek(page, `ovladani-${width}-vice`);
  await detail.getByRole("radio", { name: "Úkol", exact: true }).check({ force: true });
  await snimek(page, `ovladani-${width}-detail`);
  // Den práce změněný v detailu se hned ukáže i na stránce pod ním.
  await detail.getByRole("button", { name: /^V plánu/ }).click();
  await okno("Naplánovat").getByRole("option", { name: "Zítra" }).click();
  await detail.getByRole("button", { name: /^V plánu · čt/i }).waitFor();
  await detail.getByRole("button", { name: "Zavřít detail úkolu" }).click();
  await detail.waitFor({ state: "detached" });
  await page.locator(".mu-group[aria-label=Zítra]").getByText("Návrh obálky").waitFor();
  // Nedokončené na dnes a vrácení.
  await page.getByRole("button", { name: "Na dnes", exact: true }).click();
  await plan(`d.t10.date==="${D(0)}"`);
  await zpet("· Dnes");
  await plan(`d.t10.date==="${D(-1)}"`);
  // Přidání na dnešek rovnou naplánuje den.
  await page.getByRole("button", { name: "Přidat na dnes" }).click();
  await page.getByLabel("Název nového úkolu").fill("Zkušební úkol");
  await page.keyboard.press("Enter");
  await page.locator(".mu-group").filter({ hasText: "Dnes ještě" }).getByText("Zkušební úkol").waitFor();
  await page.keyboard.press("Escape");
  // Dokončení a vrácení.
  await ukol("Kalendář").getByRole("button", { name: /Označit jako hotové/ }).click();
  await page.getByText(/Zbývá podúkolů: 9\b/).waitFor();
  await page.getByRole("button", { name: "Přesto dokončit" }).click();
  await page.locator(".mu-tabs").getByRole("button", { name: /Hotovo/ }).filter({ hasText: "2" }).waitFor();
  await zpet("Hotovo");
  await page.locator(".mu-tabs").getByRole("button", { name: /Hotovo/ }).filter({ hasText: "1" }).waitFor();
  // Soustředění běží, i když se stránka přepne.
  await page.locator(".mu-hero .mu-go").click();
  await page.locator(".mu-hero").getByText(/^2[45]:/).waitFor();
  await page.locator(".mu-hero .mu-go").click();
  // Tabulka: řazení a změna stavu.
  await zobrazeni("Tabulka");
  await page.getByRole("columnheader", { name: "Název" }).getByRole("button").click();
  const nazvy = await page.locator(".mu-table tbody .mu-main").allTextContents();
  assert.deepEqual(nazvy, [...nazvy].sort((a, b) => a.localeCompare(b, "cs")), "tabulka je seřazená podle názvu");
  // Nástěnka: přetažení mezi sloupci a vrácení.
  await zobrazeni("Nástěnka");
  if (!mobil) {
    const karta = page.locator("[data-column=todo] [data-task]").first(), id = await karta.getAttribute("data-task"), cil = await page.locator("[data-column=waiting]").boundingBox();
    const z = await karta.boundingBox();
    await page.mouse.move(z.x + 150, z.y + 60); await page.mouse.down(); await page.mouse.move(z.x + 200, z.y + 80, { steps: 4 }); await page.mouse.move(cil.x + 100, cil.y + 220, { steps: 8 });
    await snimek(page, `ovladani-${width}-tazeni`);
    await page.mouse.up();
    await page.locator(`[data-column=waiting] [data-task="${id}"]`).waitFor();
    await snimek(page, `ovladani-${width}-pusteno`);
    await zpet("Čekám");
    await page.locator(`[data-column=todo] [data-task="${id}"]`).waitFor();
  }
  await zobrazeni("Seznam");
  if (mobil) {
    await page.locator(".mu-group").last().scrollIntoViewIfNeeded();
    await page.locator(".mu-mini[data-on]").waitFor({ state: "attached" });
    await page.waitForTimeout(250);
    await snimek(page, `ovladani-${width}-prouzek`);
  }
  assert.deepEqual(page.chyby, []);
  await page.context().close();
  console.log(width, "ovládání OK");
}

// Telefon s dlouhými názvy: nic nepřetéká, tlačítka jdou trefit prstem, karta jde přetáhnout a okna sedí.
{
  const dlouhy = `
data["ws-a"].tasks.forEach((t,i)=>{if(i%2)t.title="Připravit podklady pro tisk výroční zprávy a poslat je ke schválení celému týmu "+i;t.workspace_id="ws-a";});`;
  const page = await otevri(375, "light", data + dlouhy);
  const male = () => page.evaluate(() => [...document.querySelectorAll(".mu-page button")].filter(e => e.offsetParent && !e.closest("[inert]")).map(e => [e.getAttribute("aria-label") || e.textContent, Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => h < 44));
  for (const label of ["Seznam", "Karty", "Tabulka", "Nástěnka"]) {
    await page.locator(".mu-view").click();
    await page.getByRole("dialog").getByRole("option", { name: label, exact: true }).click();
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await page.waitForTimeout(200);
    await snimek(page, `dlouhe-375-${label}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, `${label} nepřetéká`);
    assert.deepEqual(await male(), [], `${label}: plochy pro prst`);
  }
  // Přetažení prstem: podržet, přejet na okraj další kolony a pustit.
  const cdp = await page.context().newCDPSession(page);
  const prst = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const karta = page.locator("[data-column=todo] [data-task]").first(), id = await karta.getAttribute("data-task"), k = await karta.boundingBox();
  await prst("touchStart", k.x + 120, k.y + 40);
  await page.waitForTimeout(450);
  await page.locator(".mu-lift").waitFor();
  for (let x = k.x + 130; x < 360; x += 20) { await prst("touchMove", x, k.y + 60); await page.waitForTimeout(16); }
  await snimek(page, "tazeni-prstem");
  await prst("touchEnd");
  await page.locator(`[data-column=doing] [data-task="${id}"]`).waitFor();
  // Posouvání prstem kartu nezvedne.
  await prst("touchStart", 150, 600);
  for (let y = 590; y > 400; y -= 20) await prst("touchMove", 150, y);
  assert.equal(await page.locator(".mu-lift").count(), 0, "posun stránky kartu nezvedne");
  await prst("touchEnd");
  await page.locator(".mu-view").click(); await page.getByRole("dialog").getByRole("option", { name: "Karty", exact: true }).click(); await page.getByRole("dialog").waitFor({ state: "detached" });
  // Okna: den práce, filtry, výběr více úkolů.
  await page.evaluate(() => document.querySelector(".mu-page").closest("main, .main, [class*=scroll]")?.scrollTo(0, 0));
  await page.locator(".mu-card .mu-when").first().click();
  await page.getByRole("dialog", { name: "Naplánovat" }).waitFor(); await page.waitForTimeout(250); await snimek(page, "okno-naplanovat");
  await page.keyboard.press("Escape"); await page.getByRole("dialog").waitFor({ state: "detached" });
  await page.getByRole("button", { name: "Filtry", exact: true }).click(); await page.waitForTimeout(250); await snimek(page, "okno-filtry");
  await page.keyboard.press("Escape"); await page.getByRole("dialog").waitFor({ state: "detached" });
  await page.locator(".mu-view").click(); await page.getByRole("button", { name: "Vybrat více úkolů" }).click();
  await page.locator(".mu-tick input").nth(0).check(); await page.locator(".mu-tick input").nth(1).check();
  await snimek(page, "vyber");
  await page.getByRole("button", { name: "Upravit výběr · 2" }).click(); await page.waitForTimeout(250); await snimek(page, "okno-hromadne");
  await page.getByRole("dialog").getByRole("button", { name: "Naplánovat" }).click();
  await page.getByRole("dialog", { name: "Naplánovat" }).getByRole("option", { name: "Zítra" }).click();
  await page.waitForFunction(d => Object.values(JSON.parse(localStorage.getItem("plan-ws-a")).plan.dates).filter(e => e.date === d).length >= 2, D(1));
  assert.deepEqual(page.chyby, []);
  await page.context().close();
  console.log("375 dlouhé názvy, prst a okna OK");
}
await browser.close(); await server.close();
