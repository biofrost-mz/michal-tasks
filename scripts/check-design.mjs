import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

const dir = "scratch/etapa0";
await mkdir(dir, { recursive: true });
// Izolovaná data: zástupná adresa Supabase (proměnné procesu mají přednost před .env.local).
process.env.VITE_SUPABASE_URL = "https://example.invalid";
process.env.VITE_SUPABASE_ANON_KEY = "test-anon-key";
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
  async function check(width) {
    const page = await browser.newPage({
      viewport: { width, height: width < 600 ? 844 : 980 },
      colorScheme: width === 1240 ? "dark" : "light",
      hasTouch: width < 600,
      reducedMotion: width === 320 ? "reduce" : "no-preference",
    });
    const errors = [];
    page.setDefaultTimeout(15000);
    page.setDefaultNavigationTimeout(45000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error" && !m.text().includes("Failed to load resource"))
        errors.push(m.text());
    });
    await page.route("**/*", (r) => {
      const url = new URL(r.request().url());
      if (url.origin === origin) return r.continue();
      if (url.hostname.endsWith("supabase.co")) errors.push(url.pathname);
      return r.abort();
    });
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    const combo = (name) => page.getByRole("combobox", { name, exact: true });
    const option = (title) =>
      page.getByRole("option", { name: title, exact: true }).click();
    const snap = async (name) => {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(120);
      assert(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth <= innerWidth &&
            [
              ...document.querySelectorAll(
                ".panel,.zt-body,.zt-dialog,.zt-trigger",
              ),
            ].every((e) => e.scrollWidth <= e.clientWidth + 1),
        ),
        name + width + " overflow",
      );
      await page.screenshot({
        path: dir + "/" + name + width + ".png",
        fullPage: name === "system",
      });
    };
    await page.goto(origin + "/?design-system=1");
    await page.getByText("Úprava úkolu", { exact: true }).waitFor();
    await snap("system");
    const field = page.getByRole("textbox", { name: "Název úkolu" });
    const original = await field.inputValue();
    const otherMode = width === 1240 ? "Světlý" : "Tmavý";
    await page.getByText(otherMode, { exact: true }).click();
    assert.equal(await field.inputValue(), original);
    await snap("opposite");
    await page.getByText("Systém", { exact: true }).click();
    await field.fill("");
    await click("Uložit úkol");
    assert.equal(await field.getAttribute("aria-invalid"), "true");
    assert(
      await field.evaluate(
        (e) =>
          document.activeElement === e &&
          !!document.getElementById(e.getAttribute("aria-describedby")),
      ),
    );
    await field.fill("Ověřit zpětnou vazbu");
    await combo("Projekt").click();
    await option("Vizuální identita pro podzimní kampaň a tištěné materiály");
    await page
      .getByRole("switch", { name: "Simulovat chybu při uložení" })
      .click();
    await click("Uložit úkol");
    await page.getByText("Úkol se neuložil").waitFor();
    await snap("error");
    await field.fill("Ověřit nejnovější úpravu");
    await click("Zkusit znovu");
    await page.getByText("Úkol uložen").waitFor();
    await click("Skrýt zprávu");
    await click("Zrušit");
    const dialog = page.getByRole("dialog");
    await dialog.waitFor();
    await page.waitForFunction(
      () => document.activeElement.textContent === "Pokračovat v úpravách",
    );
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    await page.waitForFunction(
      () => document.activeElement.textContent === "Zrušit",
    );
    await click("Zpětná vazba");
    await click("Dnes v 9:00");
    await combo("Čas").click();
    await page.getByRole("listbox").waitFor();
    assert(
      await page.getByRole("listbox").evaluate((e) => !!e.closest("[data-zt]")),
    );
    await snap("dialog");
    await page.keyboard.press("End");
    await page.waitForFunction(
      () =>
        document.activeElement.textContent.includes("16:00") &&
        document.activeElement.getAttribute("role") === "option",
      null,
      { timeout: 1500 },
    );
    await page.keyboard.press("Enter");
    await dialog.getByRole("button", { name: "Uložit", exact: true }).click();
    await click("Vrátit");
    await page.getByText("Původní termín obnoven").waitFor();
    await click("Skrýt zprávu");
    await click("Trvale smazat");
    await dialog.getByRole("button", { name: "Zrušit" }).click();
    await click("Stavy stránky");
    await click("Zkusit znovu");
    await page.getByText("Ověřit nejnovější úpravu").waitFor();
    await click("Zkusit roli čtenáře");
    assert(
      await page
        .getByRole("button", { name: "Zkusit roli čtenáře" })
        .isDisabled(),
    );
    await snap("viewer");
    await combo("Situace").click();
    await option("Bez připojení");
    await page.getByText(/Jsi offline/).waitFor();
    await combo("Situace").click();
    await option("Prázdný výsledek");
    await click("Zrušit filtry");
    await page.getByText("Ověřit nejnovější úpravu").waitFor();
    await combo("Testovací prostor").click();
    await option("Edice Sever");
    await click("Komponenty");
    assert.equal(await field.inputValue(), "Poslat korekturu obálky");
    await combo("Akcent").click();
    await option("Žlutá");
    await page.getByText("Tmavý", { exact: true }).click();
    await combo("Písmo").click();
    await option("Outfit");
    await page.getByText("Kompaktní", { exact: true }).click();
    assert(
      await page
        .locator(
          "[data-zt][data-accent=yellow][data-mode=dark][data-font=outfit][data-density=compact]",
        )
        .count(),
    );
    await snap("dark");
    await click("Porovnat s původním");
    assert.equal(await page.locator("[data-zt]").count(), 0);
    assert.equal(
      await page.evaluate(() =>
        getComputedStyle(document.documentElement).getPropertyValue(
          "--zt-action",
        ),
      ),
      "",
    );
    await click("Zpět na nový vzhled");
    await page.getByRole("button", { name: "Obnovit výchozí vzhled" }).click();
    assert.equal(
      await page.evaluate(() => localStorage.getItem("mt3:settings")),
      null,
    );
    assert.deepEqual(errors, []);
    await page.close();
    console.log(width, "OK");
  }
  for (const width of [390, 1360, 320, 767, 768, 1024, 1240])
    await check(width);
} finally {
  await browser?.close();
  await server.close();
}
