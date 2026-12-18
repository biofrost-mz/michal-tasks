import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

// Only the isolated Playwright context receives this module. No requests to a live account.
const fixture = `
const user = {id:"local-test",email:"test@example.invalid"};
const profile = {...user,display_name:"Test",onboarded_at:"2026-01-01"};
const ws = {id:"demo",name:"Studio Forma"};
const member = {workspaces:ws,workspace_id:ws.id,user_id:user.id,role:innerWidth===320?"viewer":"owner"};
export const supabase = {
 auth:{getSession:async()=>({data:{session:{user}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 channel(){return {on(){return this},subscribe(){return this}}}, removeChannel(){},
 rpc:async()=>({data:false}),
 from(table) {
   const rows = table==="workspace_members"?[member]:table==="user_profiles"?[profile]:[];
   return new Proxy({}, {get(target,key,chain){
     if(key==="then") return async resolve=>resolve({data:rows,count:1});
     if(key==="maybeSingle"||key==="single")return async()=>({data:rows[0]??null});
     return ()=>chain;
   }});
 }
};`;
const dir = "scratch/etapa1";
await mkdir(dir, { recursive: true });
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
  const errors = [];
  for (const width of [1440, 390, 320, 767, 768, 1024]) {
    const context = await browser.newContext({
      viewport: { width, height: 950 },
      colorScheme: "light",
      hasTouch: width < 768,
      serviceWorkers: "block",
    });
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/src/supabase.js")
        return route.fulfill({
          contentType: "application/javascript",
          body: fixture,
        });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(16000);
    page.setDefaultNavigationTimeout(45000);
    page.on("console", (m) => {
      if (m.type() === "error" && !m.text().includes("Failed to load resource"))
        errors.push(m.text().slice(0, 320));
    });
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    const button = (name, p = page) =>
      p.getByRole("button", { name, exact: true });
    const pick = async (name, p = page) =>
      p.getByRole("radio", { name, exact: true }).locator("..").click();
    const profile = () =>
      page.evaluate(() => JSON.parse(localStorage.getItem("mt3:settings")));
    const start = async (p = page) => {
      if (p.url() === origin + "/#workspace-settings") await p.reload();
      else await p.goto(origin + "/#workspace-settings");
      await button("Vzhled", p).click();
      await p.locator(".ap-layout").waitFor();
    };
    const snap = async (name) => {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      await page.screenshot({ path: dir + "/" + name + width + ".png" });
      if (width < 768) {
        assert(
          await page.locator(".ws-tab.active").evaluate((el) => {
            const item = el.getBoundingClientRect(),
              parent = el.parentElement.getBoundingClientRect();
            return (
              item.left >= parent.left - 1 && item.right <= parent.right + 1
            );
          }),
          "active settings tab is clipped",
        );
      }
      const overflow = await page
        .locator(
          ".ws-appearance .ap-root, .ap-options, .ap-group, .ap-preview, .ap-layout, .ap-save, .ap-themes, .ap-entry, .ap-manager, .zt-dialog",
        )
        .evaluateAll((els) =>
          els
            .filter(
              (e) =>
                e.scrollWidth > e.clientWidth + 1 ||
                e.getBoundingClientRect().right > innerWidth + 1,
            )
            .map((e) => [e.className, e.scrollWidth, e.clientWidth]),
        );
      assert.deepEqual(
        overflow,
        [],
        name + width + " overflow " + JSON.stringify(overflow),
      );
    };
    await start();
    await snap("light");
    if ([1440, 390, 320].includes(width)) {
      for (const name of [
        "Solar",
        "Ocean",
        "Midnight",
        "Paper",
        "Peach",
        "Mono",
        "Forest",
      ]) {
        await button(name).click();
        assert.equal(await button(name).getAttribute("aria-pressed"), "true");
      }
      assert.equal(await profile(), null);
      await button("Solar").click();
      const hex = page.getByLabel("Barva HEX");
      await hex.fill("#gg");
      assert(await button("Uložit").isDisabled());
      assert(await button("Uložit jako nový motiv").isDisabled());
      await hex.fill("#3a65EE");
      await page.getByRole("combobox", { name: "Pozadí" }).click();
      await page.getByRole("option", { name: "Studené" }).click();
      await pick("Písmo");
      await page
        .getByRole("slider", { name: "Velikost textu úkolů" })
        .press("End");
      await pick("Povrch");
      await pick("Tečky");
      await page.getByRole("slider", { name: "Intenzita vzoru" }).press("Home");
      await snap("surface");
      await button("Uložit jako nový motiv").click();
      const name = page.getByLabel("Název motivu");
      await name.fill("solar");
      assert(await button("Uložit motiv").isDisabled());
      await name.fill("Můj večer");
      await snap("new-theme");
      await button("Uložit motiv").click();
      await button("Můj večer").waitFor();
      const extra = async () =>
        (await profile())["zentero.ui.v1"]["local-test"];
      assert.equal((await extra()).accent, "green");
      assert.equal((await extra()).themes[0].values.customHex, "#3a65ee");
      await button("Upravit motiv Můj večer").click();
      await name.fill("Soumrak");
      await button("Přejmenovat").click();
      await button("Upravit motiv Soumrak").click();
      await snap("manage");
      await button("Duplikovat").click();
      await button("Uložit motiv").click();
      await button("Upravit motiv Soumrak – kopie").click();
      await button("Upravit vzhled").click();
      await pick("Mřížka");
      await button("Uložit motiv").click();
      await button("Upravit motiv Soumrak – kopie").waitFor();
      assert.deepEqual(
        (await extra()).themes.map((t) => t.values.pattern),
        ["grid", "dots"],
      );
      await button("Uložit").click();
      await page
        .locator("html.dark[data-ui-background=cool][data-ui-pattern=grid]")
        .waitFor();
      await start();
      assert.equal(await hex.inputValue(), "#3a65ee");
      assert.equal((await extra()).size, 125);
      assert.equal((await extra()).intensity, 0);
      await button("Upravit motiv Soumrak – kopie").click();
      await button("Smazat").click();
      await button("Smazat motiv").click();
      await page.getByText("Motiv smazán").waitFor();
      assert.equal((await extra()).themes.length, 1);
      assert.equal((await extra()).pattern, "grid");
      await button("Vrátit").click();
      await button("Soumrak – kopie").waitFor();
      await snap("library");
      await page.evaluate(() => localStorage.removeItem("mt3:settings"));
      await start();
    }
    if (width === 1440) {
      await page.getByRole("radio", { name: "Systém", exact: true }).focus();
      await page.keyboard.press("ArrowLeft");
      await page.locator(".ap-root[data-mode=dark]").waitFor();
      await button("Zrušit").click();
      await page.emulateMedia({ colorScheme: "dark" });
      await page.locator("html.dark .ap-root[data-mode=dark]").waitFor();
      await page.emulateMedia({ colorScheme: "light" });
      await page.locator("html.light .ap-root[data-mode=light]").waitFor();
    }
    assert.equal(await profile(), null);
    await pick("Tmavý");
    await pick("Žlutá");
    await pick("Písmo");
    await pick("Outfit");
    await pick("Kompaktní");
    await page.getByRole("switch", { name: "Omezit průhlednost" }).click();
    assert.equal(await profile(), null);
    assert(await page.locator("html.light .ap-root[data-mode=dark]").count());
    await button("Zrušit").click();
    await pick("Barvy");
    assert(await page.locator(".ap-root[data-mode=light]").count());
    await pick("Tmavý");
    await pick("Žlutá");
    await pick("Písmo");
    await pick("Outfit");
    await pick("Kompaktní");
    await page.getByRole("switch", { name: "Omezit průhlednost" }).click();
    if (width === 390) {
      await page.evaluate(() => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (key === "mt3:settings") {
            Storage.prototype.setItem = original;
            throw new Error("quota");
          }
          return original.call(this, key, value);
        };
      });
      await button("Uložit").click();
      await page.getByText("Vzhled se neuložil").waitFor();
      assert.equal(await profile(), null);
      await snap("error");
      await button("Zkusit znovu").click();
    } else await button("Uložit").click();
    await page.getByText("Vzhled je uložený v tomto prohlížeči.").waitFor();
    const raw = await profile();
    assert.equal(raw.accent, "amber");
    assert.equal(raw["zentero.ui.v1"]["local-test"].font, "outfit");
    await start();
    await page
      .locator(
        "html.dark[data-ui-font=outfit][data-density=compact][data-transparency=reduced] .ap-root[data-accent=yellow]",
      )
      .waitFor();
    await snap("dark");
    await button("Výchozí vzhled").click();
    assert(await page.locator(".ap-root[data-accent=green]").count());
    if (width === 1440) {
      const other = await context.newPage();
      await start(other);
      await pick("Písmo", other);
      await pick("Inter", other);
      await button("Uložit", other).click();
      await button("Přepsat").waitFor();
      await button("Zrušit").click();
      await page.locator(".ap-root[data-font=inter]").waitFor();
      await other.close();
      await page.goto(origin + "/?appearance=0#workspace-settings");
      await button("Aplikace").click();
      await page.getByText("Vizuální režim aplikace").waitFor();
      assert.equal(await button("Vzhled").count(), 0);
      assert.equal(
        (await profile())["zentero.ui.v1"]["local-test"].font,
        "inter",
      );
      await snap("legacy");
    }
    await context.close();
    console.log(width, "OK");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
