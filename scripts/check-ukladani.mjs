// „Nic se neztratí“: úkol bez signálu, návrat do aplikace a poznámka upravená na dvou
// zařízeních. Spuštění: npm run test:ukladani (snímky ve scratch/ukladani/).
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";
import fixture from "./ukladani-fixture.mjs";

const dir = "scratch/ukladani";
await mkdir(dir, { recursive: true });
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, open: false },
  logLevel: "error",
  plugins: [{ name: "fixture", enforce: "pre", load(id) { if (id.split("?")[0].endsWith("/src/supabase.js")) return fixture; } }],
});
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });

const errors = [];
const pages = [];
async function open(hash, { width = 390, theme = "light" } = {}) {
  const phone = width < 768;
  const context = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, colorScheme: theme, isMobile: phone, hasTouch: phone, serviceWorkers: "block" });
  await context.addInitScript((mode) => {
    localStorage.setItem("lastWorkspaceId", "ws-a");
    localStorage.setItem("mt3:onboarding_done", "1");
    localStorage.setItem("mt3:settings", JSON.stringify({ themeMode: mode }));
  }, theme);
  await context.route("**/*", (r) => (new URL(r.request().url()).origin === origin ? r.continue() : r.abort()));
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  pages.push(page);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${origin}/${hash}`);
  await page.locator(".boot").waitFor({ state: "detached", timeout: 40_000 });
  return page;
}
const offline = (page, on) => page.evaluate((v) => { window.__net.fail = v ? () => true : null; }, on);
const until = (page, fn, arg) => page.waitForFunction(fn, arg);
const toasts = async (page) => (await page.locator(".toast-item").allInnerTexts()).join(" | ");
// Návrat z pozadí: obnova se spouští nejvýš jednou za 10 s, proto posuneme hodiny.
const comeBack = (page) => page.evaluate(() => {
  const now = Date.now;
  Date.now = () => now() + 15_000;
  document.dispatchEvent(new Event("visibilitychange"));
  Date.now = now;
});
const phoneEdits = (page, patch) => page.evaluate((p) => {
  Object.assign(window.__db.notes.find((n) => n.id === "n2"), p, { updated_at: new Date().toISOString().replace("Z", "123+00:00") });
}, patch);
const serverNote = (page) => page.evaluate(() => window.__db.notes.find((n) => n.id === "n2"));
const noOverflow = async (page) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "stránka přetéká do šířky");

async function newTask(page, title) {
  // Okno nového úkolu patří stránce, takže musí být načtená.
  await page.getByText("Odeslat nabídku").first().waitFor();
  await page.getByRole("button", { name: /^(Přidat|Nový) úkol$/ }).last().click();
  const dialog = page.getByRole("dialog").last();
  await dialog.getByLabel("Název úkolu").fill(title);
  await dialog.getByRole("button", { name: "Založit úkol" }).click();
}

async function openNote(options) {
  const page = await open("#notes", options);
  await page.getByText("Nápady na dárky").first().click();
  await page.locator(".note-ce").waitFor();
  return page;
}
async function type(page, text) {
  await page.locator(".note-ce").click();
  await page.keyboard.press("End");
  await page.keyboard.type(text);
}

const scenarios = {
  async "úkol bez signálu zůstane, přežije zavření aplikace a odešle se"() {
    const page = await open("#tasks");
    await offline(page, true);
    await newTask(page, "Nápad z vlaku");
    const bar = page.getByText("1 úkol čeká na odeslání");
    await bar.waitFor();
    assert.equal(await toasts(page), "", "lištu nemá překrývat další hláška ani falešné „Úkol vytvořen“");
    await noOverflow(page);
    await page.screenshot({ path: `${dir}/ukol-390-light.png` });
    await page.reload();
    await until(page, () => window.__db?.tasks.some((t) => t.title === "Nápad z vlaku"));
    await bar.waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => window.__db.tasks.filter((t) => t.title === "Nápad z vlaku").length), 1);
    await page.getByText("Nápad z vlaku").first().waitFor();
  },

  async "neodeslaný úkol jde odeslat i zahodit ručně"() {
    const page = await open("#tasks", { width: 1440, theme: "dark" });
    await offline(page, true);
    await newTask(page, "První nápad");
    await page.getByText("1 úkol čeká na odeslání").waitFor();
    await newTask(page, "Druhý nápad");
    await page.getByText("2 úkoly čekají na odeslání").waitFor();
    await page.screenshot({ path: `${dir}/ukol-1440-dark.png` });
    await page.getByRole("button", { name: "Zobrazit", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Čeká na odeslání" });
    await dialog.getByRole("listitem").filter({ hasText: "První nápad" }).getByRole("button", { name: "Zahodit" }).click();
    await offline(page, false);
    await dialog.getByRole("button", { name: "Odeslat vše" }).click();
    await until(page, () => window.__db.tasks.some((t) => t.title === "Druhý nápad"));
    assert.equal(await page.evaluate(() => window.__db.tasks.some((t) => t.title === "První nápad")), false);
  },

  async "úpravy, hotovo, smazání i Rychlý seznam bez signálu přežijí zavření a odešlou se"() {
    const page = await open("#tasks");
    await page.getByText("Odeslat nabídku").first().waitFor();
    const complete = (p, title) => p.locator(`button[aria-label^="Stav"][aria-label$="· ${title}"]:visible`).last().click()
      .then(() => p.locator('[role^=menuitem]:visible,[role=option]:visible,[role=radio]:visible').filter({ hasText: "Hotovo" }).first().click());
    await offline(page, true);
    await complete(page, "Zkontrolovat faktury");
    await page.getByText("1 změna čeká na odeslání").waitFor();
    await page.evaluate(() => { location.hash = "#quick-todos"; });
    const input = page.getByRole("textbox").first();
    await input.fill("Koupit pásku");
    await input.press("Enter");
    await page.getByText("2 změny čekají na odeslání").waitFor();
    assert.doesNotMatch(await toasts(page), /nepodařilo|nejde|chyba|spojení/i, "výpadek signálu není chyba");
    await page.getByText("Koupit pásku").first().waitFor();
    await noOverflow(page);
    const overlap = await page.evaluate(() => {
      const bar = document.querySelector(".uns-bar").getBoundingClientRect();
      return [...document.querySelectorAll(".toast-item")].some((t) => t.getBoundingClientRect().bottom > bar.top + 1);
    });
    assert.equal(overlap, false, "hlášky nesmí překrýt lištu");
    await page.screenshot({ path: `${dir}/zmeny-390-light.png` });
    await page.getByRole("button", { name: "Zobrazit", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Čeká na odeslání" });
    assert.deepEqual(await dialog.getByRole("listitem").allInnerTexts().then((t) => t.map((x) => x.replace(/\s+/g, " "))), ["Zkontrolovat faktury Hotovo", "Koupit pásku Nové"]);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${dir}/zmeny-okno-390-light.png` });
    assert.equal(await page.evaluate(() => window.__db.quick_todos.some((q) => q.text === "Koupit pásku")), false);
    await page.reload();
    await until(page, () => window.__db?.quick_todos.some((q) => q.text === "Koupit pásku") && window.__db.tasks.find((t) => t.title === "Zkontrolovat faktury").status === "done");
    await page.locator(".uns-bar").waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => window.__db.quick_todos.filter((q) => q.text === "Koupit pásku").length), 1);
  },

  async "klepnutí na upozornění otevře i úkol, který aplikace ještě nezná"() {
    const page = await open("#notes");
    await page.getByText("Nápady na dárky").first().waitFor();
    await page.evaluate(() => {
      window.__db.tasks.push({ ...window.__db.tasks[1], id: "push1", title: "Zavolat klempíři" });
      navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { type: "OPEN_LINK", url: "/?task=push1" } }));
    });
    await page.getByRole("dialog", { name: "Detail úkolu: Zavolat klempíři" }).waitFor();
  },

  async "obnova dat čekající změnu nepřepíše"() {
    const page = await open("#quick-todos", { width: 1440 });
    await page.getByText("Koupit žárovky").first().waitFor();
    await page.evaluate(() => { window.__net.fail = (op) => op !== "select"; });
    const input = page.getByRole("textbox").first();
    await input.fill("Nabít kolo");
    await input.press("Enter");
    await page.getByText("1 změna čeká na odeslání").waitFor();
    await comeBack(page);
    await page.waitForTimeout(800);
    assert.equal(await page.getByText("Nabít kolo").count() > 0, true);
  },

  async "nevytvořené opakování zůstane v zařízení a doplní se"() {
    const page = await open("#tasks", { width: 1440 });
    await page.evaluate(() => { window.__net.fail = (op, table) => op === "insert" && table === "tasks"; });
    await page.locator('button[aria-label^="Stav"][aria-label$="· Odeslat nabídku"]:visible').last().click();
    await page.locator('[role^=menuitem]:visible,[role=option]:visible,[role=radio]:visible').filter({ hasText: "Hotovo" }).first().click();
    await page.getByText("1 úkol čeká na odeslání").waitFor();
    assert.doesNotMatch(await toasts(page), /Failed to fetch|nepodařilo/);
    await offline(page, false);
    await page.getByRole("button", { name: "Odeslat", exact: true }).click();
    await until(page, () => window.__db.tasks.filter((t) => t.title === "Odeslat nabídku").length === 2);
  },

  async "po návratu do aplikace se změny z telefonu objeví bez načítací obrazovky"() {
    const page = await open("#tasks");
    await page.evaluate(() => {
      window.__db.tasks.push({ ...window.__db.tasks[1], id: "tx", title: "Přidáno na telefonu" });
      window.__loading = 0;
      new MutationObserver(() => { if (document.querySelector(".boot,.sk-line")) window.__loading += 1; }).observe(document.body, { subtree: true, childList: true });
    });
    await comeBack(page);
    await page.getByText("Přidáno na telefonu").first().waitFor();
    assert.equal(await page.evaluate(() => window.__loading), 0);
  },

  async "otevřená poznámka po návratu ukáže novější text a psaní na něj naváže"() {
    const page = await openNote({ width: 1440 });
    await phoneEdits(page, { content: "<p>Z telefonu: lístky.</p>" });
    await comeBack(page);
    await page.locator(".note-ce", { hasText: "Z telefonu" }).waitFor();
    await type(page, " A svíčka.");
    await until(page, () => window.__db.notes.find((n) => n.id === "n2").content.includes("svíčka"));
    assert.match((await serverNote(page)).content, /Z telefonu: lístky\. A svíčka\./);
    assert.equal(await page.getByRole("dialog").count(), 0);
  },

  async "obnova při psaní text neztratí"() {
    const page = await openNote({ width: 1440 });
    await type(page, " Rozepsáno");
    await comeBack(page);
    await page.keyboard.type(" dál");
    await until(page, () => window.__db.notes.find((n) => n.id === "n2").content.includes("Rozepsáno dál"));
    assert.match(await page.locator(".note-ce").innerText(), /Rozepsáno dál/);
    assert.equal(await page.getByRole("dialog").count(), 0);
  },

  async "název z telefonu a text odsud se sloučí"() {
    const page = await openNote({ width: 1440 });
    await phoneEdits(page, { title: "Dárky 2026" });
    await type(page, " Svíčka.");
    await until(page, () => window.__db.notes.find((n) => n.id === "n2").content.includes("Svíčka"));
    assert.equal((await serverNote(page)).title, "Dárky 2026");
    await until(page, () => [...document.querySelectorAll("input")].some((i) => i.value === "Dárky 2026"));
  },
};

for (const [choice, options] of [["Ponechat obě", { width: 390 }], ["Použít moji", { width: 1440, theme: "dark" }], ["Použít novější", { width: 390, theme: "dark" }]]) {
  scenarios[`střet poznámky: ${choice}`] = async () => {
    const page = await openNote(options);
    await phoneEdits(page, { content: "<p>Z telefonu: lístky do divadla.</p>" });
    await type(page, " Svíčka.");
    const dialog = page.getByRole("dialog", { name: "Poznámka se změnila i jinde" });
    await dialog.waitFor();
    assert.match((await serverNote(page)).content, /^<p>Z telefonu/);
    await noOverflow(page);
    await page.locator(".toast-item").first().waitFor({ state: "detached" });
    await page.screenshot({ path: `${dir}/stret-${options.width}-${options.theme || "light"}.png` });
    await dialog.getByRole("button", { name: choice }).click();
    await dialog.waitFor({ state: "detached" });
    const mine = choice === "Použít moji";
    if (mine) await until(page, () => window.__db.notes.find((n) => n.id === "n2").content.includes("Svíčka"));
    else await page.locator(".note-ce", { hasText: "Z telefonu" }).waitFor();
    const copies = await page.evaluate(() => window.__db.notes.filter((n) => n.title === "Nápady na dárky (moje verze)" && n.content.includes("Svíčka")).length);
    assert.equal(copies, choice === "Ponechat obě" ? 1 : 0);
    // Další psaní po rozhodnutí se zase normálně ukládá a odchod nic nepřepíše.
    await type(page, " Potom.");
    await until(page, () => window.__db.notes.find((n) => n.id === "n2").content.includes("Potom"));
    assert.equal((await serverNote(page)).content.includes("Z telefonu"), !mine);
    assert.equal(await page.getByRole("dialog").count(), 0);
  };
}

let failed = 0;
try {
  // Vite při prvním otevření připravuje závislosti a stránku může sám obnovit.
  // Zahřejeme všechna použitá místa, scénáře pak běží po čtyřech.
  const warm = await Promise.all([open("#tasks"), open("#notes")]);
  await warm[0].getByText("Odeslat nabídku").first().waitFor();
  await warm[0].getByRole("button", { name: "Přidat úkol" }).last().click();
  await warm[1].getByText("Nápady na dárky").first().click();
  await Promise.all(warm.map((page) => page.waitForLoadState("networkidle")));
  await Promise.all(warm.map((page) => page.context().close()));
  const queue = Object.entries(scenarios);
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [name, run] = next;
      try { await run(); console.log(`✓ ${name}`); } catch (e) {
        failed += 1;
        await Promise.all(pages.filter((p) => !p.isClosed()).map((p, i) => p.screenshot({ path: `${dir}/chyba-${failed}-${i}.png` }).catch(() => {})));
        console.error(`✗ ${name}\n  ${e.message.split("\n").slice(0, 6).join("\n  ")}`);
      }
    }
  }));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
if (failed) process.exit(1);
console.log(`Hotovo: ${Object.keys(scenarios).length} scénářů.`);
