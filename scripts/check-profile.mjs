import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

// Only the isolated Playwright context receives this module. No requests to a live account.
const fixture = `
const user = {id:"local-test",email:"test@example.invalid",user_metadata:{display_name:"Staré jméno"}};
const profile = {...user,display_name:localStorage.getItem("mock-name")||(innerWidth===1024?null:"Jan Šíma"),onboarded_at:"2026-01-01"};
const ws = {id:"demo",name:"Studio Forma"};
const member = {workspaces:ws,workspace_id:ws.id,user_id:user.id,role:innerWidth===320?"viewer":"owner"};
export const supabase = {
 auth:{resetPasswordForEmail:async(email,options)=>{window.resetCall={email,options};return {error:null}},getSession:async()=>({data:{session:{user}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 channel(){return {on(){return this},subscribe(){return this}}}, removeChannel(){},
 rpc:async()=>({data:false}),
 from(table) {
   const rows = table==="workspace_members"?[member]:table==="user_profiles"?[profile]:[];
   return new Proxy({}, {get(target,key,chain){
     if(key==="update"&&table==="user_profiles")return data=>({
       eq:(field,id)=>({is:async(column,value)=>{
         if(field!=="id"||id!==user.id||column!=="display_name"||value!==null) throw Error("missing profile filter");
         if(profile.display_name===null)profile.display_name=data.display_name;
         return {error:null};
       }})
     });
     if(key==="upsert"&&table==="user_profiles")return async data=>{
       if(data.display_name){
         if(window.failSave)return {error:{message:"test"}};
         localStorage.setItem("mock-name",data.display_name);
         profile.display_name=data.display_name;
       }
       return {error:null};
     };
     if(key==="then") return async resolve=>resolve({data:rows,count:1});
     if(key==="maybeSingle"||key==="single")return async()=>({data:rows[0]??null});
     return ()=>chain;
   }});
 }
};`;
const dir = "scratch/etapa2";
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
      colorScheme: width === 390 || width === 1024 ? "dark" : "light",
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
    const snap = async (label) => {
      await page.locator(".splash-overlay").waitFor({ state: "detached" });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(200);
      await page.screenshot({ path: dir + "/" + label + width + ".png" });
      const overflow = await page
        .locator(
          ".pf-root, .pf-layout,.pf-card,.pf-actions,.pf-days,.zt-dialog,.pf-row,.pf-statuses",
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
      assert.deepEqual(overflow, [], label + width + JSON.stringify(overflow));
    };
    await page.goto(origin + "/#user-profile");
    const name = page.getByLabel("Zobrazované jméno");
    await name.waitFor();
    assert.equal(
      await name.inputValue(),
      width === 1024 ? "Staré jméno" : "Jan Šíma",
    );
    await snap("initial");
    await button("Ilustrace 1").click();
    await button("Kosatec").click();
    await name.fill("   ");
    assert(await button("Uložit").isDisabled());
    await name.fill("Eva Černá");
    await page.getByLabel("Pozice v týmu").fill("Designérka");
    await button("Soustředím se").click();
    await page
      .getByRole("combobox", { name: "Platnost stavu a vzkazu" })
      .click();
    await page.getByRole("option", { name: "30 minut" }).click();
    await page.getByLabel("Krátký vzkaz").fill("Píšu zadání");
    await page.getByRole("button", { name: /^Pracovní doba/ }).click();
    await button("Pátek").click();
    await page.getByLabel("Konec", { exact: true }).fill("08:00");
    assert(await button("Použít").isDisabled());
    await page.getByLabel("Konec", { exact: true }).fill("15:00");
    await snap("hours");
    await button("Použít").click();
    await page.getByRole("button", { name: /^Údaje v náhledu/ }).click();
    await page.getByRole("switch", { name: "E-mail" }).click();
    await button("Použít").click();
    assert.equal(
      await page.locator(".pf-card").getByText("test@example.invalid").count(),
      0,
    );
    if (await button("Náhled").isVisible()) {
      await button("Náhled").click();
      await snap("preview");
      await page.keyboard.press("Escape");
    }
    if (width === 1440) {
      await page.evaluate(() => (window.failSave = true));
      await button("Uložit").click();
      await page.getByText(/Jméno se nepodařilo/).waitFor();
      await page.evaluate(() => (window.failSave = false));
    }
    if (width === 390) {
      await page.evaluate(() => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) {
          if (k.startsWith("zentero.profile.")) {
            Storage.prototype.setItem = original;
            throw Error("quota");
          }
          return original.call(this, k, v);
        };
      });
      await button("Uložit").click();
      await page.getByText(/Jméno je uložené/).waitFor();
    }
    await button("Uložit").click();
    await page.getByText("Profil uložen.", { exact: true }).waitFor();
    await page.reload();
    await name.waitFor();
    assert.equal(await name.inputValue(), "Eva Černá");
    assert.equal(
      await page.getByLabel("Krátký vzkaz").inputValue(),
      "Píšu zadání",
    );
    assert.equal(await button("Kosatec").getAttribute("aria-pressed"), "true");
    assert.equal(
      await page.locator(".pf-card").getByText("test@example.invalid").count(),
      0,
    );
    await snap("saved");
    assert.match(
      await page
        .getByRole("combobox", { name: "Platnost stavu a vzkazu" })
        .innerText(),
      /Do /,
    );
    await button("Odhlásit se").click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Zrušit" })
      .click();
    await page
      .getByRole("radio", { name: "Úkol", exact: true })
      .locator("..")
      .click();
    await page.getByText("Doladit návrh webu", { exact: true }).waitFor();
    await button("Výchozí profil").click();
    await button("Zrušit").click();
    assert.equal(await button("Kosatec").getAttribute("aria-pressed"), "true");
    await page.getByRole("button", { name: /^Obnovit heslo/ }).click();
    assert.equal(await page.evaluate(() => window.resetCall), undefined);
    await button("Odeslat odkaz").click();
    await page.getByText("Odkaz pro obnovu hesla byl odeslán.").waitFor();
    assert.deepEqual(await page.evaluate(() => window.resetCall), {
      email: "test@example.invalid",
      options: { redirectTo: origin + "?reset=1" },
    });
    if (width === 1440) {
      await page.goto(origin + "/?profile=0#user-profile");
      await button("Účet").waitFor();
      assert.equal(await page.locator(".pf-root").count(), 0);
    }
    await context.close();
    console.log(width, "OK");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
