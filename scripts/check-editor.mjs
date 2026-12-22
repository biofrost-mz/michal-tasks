// Editor poznámek: psaní, nabídka „/“, seznamy, vkládání, HTML a to, že otevření starou poznámku nezmění.
// Spuštění: npm run test:editor (snímky ve scratch/editor/).
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";
import fixture from "./ukladani-fixture.mjs";

const dir = "scratch/editor";
await mkdir(dir, { recursive: true });
const STARA = '<div>První řádek</div><div data-type="todo" class="done"><input type="checkbox" checked=""><span>Hotové</span></div><div data-type="todo"><input type="checkbox"><span>Čeká</span></div><div class="callout"><span class="callout-icon">🔥</span><div>Pozor</div></div><table><tbody><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></tbody></table>';
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, open: false }, logLevel: "error",
  // Editor se načítá až s poznámkou; bez předpřípravy by Vite stránku uprostřed testu obnovil.
  optimizeDeps: { include: ["@tiptap/core", "@tiptap/react", "@tiptap/pm/state", "@tiptap/starter-kit", "@tiptap/extension-table", "@tiptap/extension-image", "@tiptap/extension-link", "@tiptap/extensions"] },
  plugins: [{ name: "fixture", enforce: "pre", load(id) { if (id.split("?")[0].endsWith("/src/supabase.js")) return `${fixture}\nwindow.__db.notes[1].content=${JSON.stringify(STARA)};`; } }],
});
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
const sirky = process.env.EDITOR_WIDTH ? [Number(process.env.EDITOR_WIDTH)] : [1280, 390, 320];
try {
  for (const width of sirky) {
    const phone = width < 768;
    const context = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone, serviceWorkers: "block", acceptDownloads: true, colorScheme: width === 390 ? "dark" : "light" });
    await context.addInitScript((theme) => {
      localStorage.setItem("lastWorkspaceId", "ws-a"); localStorage.setItem("mt3:onboarding_done", "1");
      localStorage.setItem("mt3:settings", JSON.stringify({ themeMode: theme }));
    }, width === 390 ? "dark" : "light");
    await context.route("**/*", (r) => (new URL(r.request().url()).origin === origin ? r.continue() : r.abort()));
    const page = await context.newPage(), errors = [];
    page.setDefaultTimeout(15_000);
    page.on("pageerror", (e) => errors.push(e.message));
    const text = page.locator(".note-ce"), key = (k) => page.keyboard.press(k), type = (t) => page.keyboard.type(t, { delay: 4 });
    const tool = (name) => page.getByRole("toolbar", { name: "Formátování textu" }).getByRole("button", { name, exact: typeof name === "string" });
    const saved = (id) => page.evaluate((x) => window.__db.notes.find((n) => n.id === x).content, id);
    const zapisy = () => page.evaluate(() => window.__net.calls.filter((c) => c.table === "notes" && c.op !== "select").length);
    const ulozeno = (id, část) => page.waitForFunction(([x, y]) => window.__db.notes.find((n) => n.id === x).content.includes(y), [id, část]);
    await page.goto(`${origin}/#notes`, { timeout: 90_000 });
    await page.locator(".boot").waitFor({ state: "detached", timeout: 60_000 });

    // 1. Otevření a kliknutí starou poznámku nepřepíše.
    await page.getByText("Nápady na dárky").first().click();
    await text.getByText("Čeká").waitFor();
    await text.getByText("Čeká").click();
    assert.equal(await text.locator('input[type="checkbox"]').count(), 2);
    assert.equal(await text.locator(".callout-icon").innerText(), "🔥");
    await page.waitForTimeout(1200);
    assert.equal(await zapisy(), 0, "otevření a kliknutí nic neukládá");
    await page.screenshot({ path: `${dir}/stara-${width}.png` });
    if (process.env.EDITOR_MERIT) console.log(await page.evaluate(() => {
      const l = document.querySelector(".ne-bar .nl-format, .ne-dock .nl-format"), c = document.querySelector(".note-ce input:checked"), st = getComputedStyle(c, "::after");
      return JSON.stringify({ sw: l.scrollWidth, cw: l.clientWidth, deti: [...l.children].map((e) => [e.className.slice(0, 12), Math.round(e.getBoundingClientRect().width)]), after: [st.content, st.width, st.height, st.backgroundColor, st.maskImage.slice(0, 60), st.display, st.position, st.transform], box: [getComputedStyle(c).display, getComputedStyle(c).appearance] });
    }));
    if (!phone) assert.ok(await page.evaluate(() => { const l = document.querySelector(".ne-bar .nl-format"); return l.scrollWidth <= l.clientWidth + 1; }), "lišta se vejde celá");
    if (phone) {
      const [lista, okno] = [await tool("Tučně").boundingBox(), page.viewportSize()];
      assert.ok(lista.height >= 44 && lista.y > okno.height / 2, "lišta je na telefonu dole a má 44 px");
      assert.ok(await page.evaluate(() => document.querySelector(".ne-dock .nl-format").scrollWidth <= document.querySelector(".ne-dock .nl-format").clientWidth + 1), "lišta se na telefon vejde celá");
      assert.equal(await page.locator(".nl-editor-foot").count(), 0);
    }

    // 2. Zaškrtnutí se uloží a původní podoba je v historii.
    await text.locator('input[type="checkbox"]').nth(1).click();
    await page.waitForFunction(() => (window.__db.notes.find((n) => n.id === "n2").content.match(/ checked/g) || []).length === 2);
    assert.match(await saved("n2"), /callout-icon/);
    const verze = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("zentero.notes")).map((k) => JSON.parse(localStorage[k]).versions?.n2)[0]);
    assert.ok(verze?.[0]?.keep && verze[0].content.includes("<div>První řádek</div>"), "původní podoba zůstala v historii");
    await page.getByRole("button", { name: "Otevřít seznam poznámek" }).click();

    // 3. Psaní: „/“, Enter, zkratky Markdownu, zapnutý stav v liště.
    await page.getByText("Schůzka s řemeslníkem").first().click();
    // Klepnutí za konec věty (klávesa End v mobilní emulaci kurzor neposune).
    const veta = await text.getByText("Probrat rozpočet").boundingBox();
    await page.mouse.click(veta.x + veta.width - 4, veta.y + veta.height / 2); await key("Enter"); await type("/úkol");
    await page.getByRole("menu", { name: "Vložit" }).getByRole("menuitem", { name: "Úkolový seznam" }).waitFor();
    await page.screenshot({ path: `${dir}/nabidka-${width}.png` });
    const box = await page.locator(".ne-menu").boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= page.viewportSize().height, "nabídka je celá na obrazovce");
    await key("Enter"); await type("První bod"); await key("Enter"); await type("Druhý bod"); await key("Enter"); await key("Enter");
    assert.equal(await text.locator('[data-type="todo"]').count(), 2, "Enter založí další bod, na prázdném seznam ukončí");
    await type("## Další"); assert.equal(await text.locator("h2").count(), 2, "## udělá nadpis");
    await key("Enter");
    await tool("Tučně").click(); await type("tučné");
    assert.equal(await tool("Tučně").getAttribute("aria-pressed"), "true", "lišta ukazuje zapnuté tučné");
    await tool("Tučně").click(); assert.equal(await tool("Tučně").getAttribute("aria-pressed"), "false");
    await key("Enter"); await type("/zzz"); assert.equal(await page.locator(".ne-menu").count(), 0);
    for (let i = 0; i < 4; i++) await key("Backspace");
    await ulozeno("n1", "<strong>tučné</strong>");

    // 4. Tabulka a odkaz z lišty.
    await tool("Vložit").click(); await page.getByRole("menuitem", { name: "Tabulka" }).click();
    await type("Položka"); await key("Tab"); await type("Cena");
    assert.equal(await text.locator("th").count(), 3);
    await tool("Tabulka").click(); await page.getByRole("menuitem", { name: "Přidat řádek" }).click();
    assert.equal(await text.locator("tr").count(), 4);
    if (phone) assert.ok(await page.evaluate(() => { const l = document.querySelector(".ne-dock .nl-format"); return l.scrollWidth <= l.clientWidth + 1; }), "lišta se vejde i v tabulce");
    await page.screenshot({ path: `${dir}/psani-${width}.png` });
    if (!phone) {
      await text.getByText("Probrat rozpočet").dblclick();
      await tool("Odkaz").click();
      const okno = page.getByRole("dialog", { name: "Odkaz" });
      await okno.getByLabel("Adresa").fill("javascript:alert(1)"); await okno.getByRole("button", { name: "Uložit" }).click();
      await okno.getByText("Zadej adresu webu").waitFor();
      await okno.getByLabel("Adresa").fill("priklad.cz"); await okno.getByRole("button", { name: "Uložit" }).click();
      await ulozeno("n1", 'href="https://priklad.cz"');
      await tool("Zarovnat vlevo").click(); await page.getByRole("menuitem", { name: "Zarovnat na střed" }).click();
      await ulozeno("n1", "text-align: center");
    }

    if (phone) {
      // Klepnutí na odkaz nabídne otevření, protože na telefonu není ⌘.
      await text.getByText("Další").click(); await key("Enter");
      await tool("Vložit").click(); await page.getByRole("menuitem", { name: "Odkaz" }).click();
      const okno = page.getByRole("dialog", { name: "Odkaz" });
      await okno.getByLabel("Adresa").fill("priklad.cz"); await okno.getByLabel("Text odkazu").fill("Můj odkaz"); await okno.getByRole("button", { name: "Uložit" }).click();
      await okno.waitFor({ state: "detached" });
      await text.getByText("Můj odkaz").tap();
      assert.equal(await okno.getByRole("link", { name: "Otevřít odkaz" }).getAttribute("href"), "https://priklad.cz");
      await okno.getByRole("button", { name: "Odebrat" }).waitFor();
      await page.waitForTimeout(400); await page.screenshot({ path: `${dir}/odkaz-${width}.png` });
      await okno.getByRole("button", { name: "Zavřít" }).first().click();
      await okno.waitFor({ state: "detached" }); await text.getByText("Můj odkaz").waitFor();
      await text.getByText("Další").click();
    }

    // 5. Čisté vložení z webu.
    await text.evaluate((el) => {
      const data = new DataTransfer();
      data.setData("text/html", '<div style="color:red;font-family:Arial"><h3 class="x">Z webu</h3><span style="font-weight:700">důležité</span><script>window.__zle=1</scr' + 'ipt></div>');
      data.setData("text/plain", "Z webu důležité");
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    });
    await ulozeno("n1", "Z webu");
    assert.doesNotMatch(await saved("n1"), /Arial|script|class="x"/);

    // 6. HTML: přečíst, upravit, upozornit na odstraněné, stáhnout.
    if (phone) { await page.getByRole("button", { name: "Možnosti poznámky" }).click(); await page.getByRole("dialog").getByRole("button", { name: "HTML kód" }).click(); }
    else await tool("HTML kód").click();
    const zdroj = page.getByRole("dialog", { name: "HTML kód" }), kod = zdroj.getByLabel("HTML kód poznámky");
    assert.match(await kod.inputValue(), /\n/);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${dir}/html-${width}.png` });
    await kod.fill('<h2>Z kódu</h2>\n<p onclick="x()">Text</p>\n<iframe src="https://x.cz"></iframe>');
    await zdroj.getByText("<iframe>").waitFor();
    const [soubor] = await Promise.all([page.waitForEvent("download"), zdroj.getByRole("button", { name: "HTML", exact: true }).click()]);
    assert.match(soubor.suggestedFilename(), /\.html$/);
    await zdroj.getByRole("button", { name: "Použít" }).click();
    await page.waitForFunction(() => window.__db.notes.find((n) => n.id === "n1").content === "<h2>Z kódu</h2><p>Text</p>");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nic nepřetéká");
    assert.deepEqual(errors, []);
    await context.close();
    console.log(width, "OK");
  }
} finally { await browser.close(); await server.close(); }
