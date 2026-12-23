import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

// Only the isolated Playwright context receives this module. No requests to a live account.
const fixture = `
const user = {id:"local-test",email:"test@example.invalid",user_metadata:{display_name:"Staré jméno"}};
const profile = {...user,display_name:localStorage.getItem("mock-name")||(innerWidth===1024?null:"Jan Šíma"),onboarded_at:"2026-01-01"};
const ws = {id:"demo",name:"Studio Forma"};
const member = {workspaces:ws,workspace_id:ws.id,user_id:user.id,role:innerWidth===320?"viewer":innerWidth===1024?"member":"owner"};
export const supabase = {
 auth:{resetPasswordForEmail:async(email,options)=>{window.resetCall={email,options};return {error:null}},getSession:async()=>({data:{session:{user}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 channel(){return {on(){return this},subscribe(){return this}}}, removeChannel(){},
 rpc:async()=>({data:false}),
 from(table) {
   if(table==="notification_preferences")return {
     select(){return this},eq(field,id){if(field!=="user_id"||id!==user.id)throw Error("wrong account");return this},
     async single(){return window.failLoad?{error:{code:"offline"}}:{data:JSON.parse(localStorage.getItem("mock-prefs"))}},
     async limit(){return {error:innerWidth===390?null:{code:"42703"}}},
     async upsert(data,options){
       if(data.user_id!==user.id||options.onConflict!=="user_id")throw Error("wrong account");
       if(window.failSave)return {error:{message:"test"}};
       window.patch=data;
       localStorage.setItem("mock-prefs",JSON.stringify({...JSON.parse(localStorage.getItem("mock-prefs")),...data}));
       return {error:null};
     }
   };
   const rows = table==="workspace_members"?[member]:table==="user_profiles"?[profile]:[];
   return new Proxy({}, {get(target,key,chain){
     if(key==="then") return async resolve=>resolve({data:rows,count:1});
     if(key==="maybeSingle"||key==="single")return async()=>({data:rows[0]??null});
     return ()=>chain;
   }});
 }
};`;
const dir = "scratch/etapa2-alerts";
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
      await page.locator(".boot").waitFor({ state: "detached" });
      await page.evaluate(() => document.fonts.ready);

      await page.waitForTimeout(180);
      await page.screenshot({ path: dir + "/" + label + width + ".png" });
      const overflow = await page
        .locator(
          ".dn-root,.dn-layout,.dn-between,.dn-flow,.dn-matrix,.dn-delivery,.dn-interval,.dn-days,.dn-lock,.zt-dialog,.dn-mail",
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

    const toggle = (name) => page.getByRole("switch", { name, exact: true });
    const root = page.locator(".dn-root");
    const dig = toggle("Denní souhrn · E-mail");
    const privacy = toggle("Skrýt obsah push");
    const tab = async () => {
      await button("Upozornění", page.locator(".ws-settings-tabs")).click();
      await root.waitFor();
    };
    const ready = async () => {
      await page.waitForFunction(
        () =>
          document.querySelector('[aria-label="Skrýt obsah push"]')
            ?.disabled === false,
      );
    };
    const radio = async (text) =>
      root.locator(".zt-segments label").filter({ hasText: text }).click();
    await page.goto(origin + "/#workspace-settings");
    if (width === 1440) {
      await page.evaluate(() => (window.failLoad = true));
      await tab();
      await button("Zkusit znovu").waitFor();
      assert.equal(await root.getByRole("switch").count(), 0);
      await page.evaluate(() => (window.failLoad = false));
      await button("Zkusit znovu").click();
    } else await tab();
    await ready();
    await snap("initial");
    if (width === 1440 || width === 390) {
      await page.evaluate(() => (window.failSave = true));
      await dig.click();
      await root.getByRole("alert").waitFor();
      assert.equal(await dig.getAttribute("aria-checked"), "true");
      await page.evaluate(() => (window.failSave = false));
    }
    await dig.click();
    await page.waitForFunction(
      () => window.patch?.email_daily_digest === false,
    );
    assert.deepEqual(
      await page.evaluate(() => Object.keys(window.patch).sort()),
      ["email_daily_digest", "updated_at", "user_id"],
    );
    // Na telefonu jsou přepínače před ukázkou, ukázka nesmí být nad nimi.
    if (width < 768) assert(await root.locator(".dn-matrix").evaluate((el) => el.getBoundingClientRect().top < document.querySelector(".dn-preview").getBoundingClientRect().top));
    await snap("mail");
    await privacy.click();
    await root.getByText("Nové upozornění").waitFor();
    await page.reload();
    await tab();
    await ready();
    assert.equal(await dig.getAttribute("aria-checked"), "false");
    assert.equal(await privacy.getAttribute("aria-checked"), "true");
    // Hodinu souhrnu nastavení nabídne, až ji server po migraci umí.
    const hour = root.getByRole("combobox", { name: "Čas souhrnu", exact: true });
    if (width === 390) {
      await page.evaluate(() => localStorage.setItem("mock-prefs", JSON.stringify({ ...JSON.parse(localStorage.getItem("mock-prefs")), email_daily_digest: true, digest_email_sent_on: null })));
      await page.reload(); await tab(); await ready();
      await hour.click();
      await page.getByRole("option", { name: "18:00", exact: true }).click();
      await page.waitForFunction(() => window.patch?.digest_hour === 18);
      await hour.scrollIntoViewIfNeeded();
      await snap("hour");
      await dig.click();
      await page.waitForFunction(() => window.patch?.email_daily_digest === false);
    } else assert.equal(await hour.count(), 0);
    await radio("E-mail");
    await root.locator(".dn-mail").waitFor();
    await snap("preview");
    await button("Výchozí").click();
    await button("Obnovit").click();
    await button("Vrátit obnovu").waitFor();
    assert.equal(await dig.getAttribute("aria-checked"), "true");
    assert.equal(await privacy.getAttribute("aria-checked"), "true");
    await button("Vrátit obnovu").click();
    await button("Vrátit obnovu").waitFor({ state: "detached" });
    assert.equal(await dig.getAttribute("aria-checked"), "false");
    if (width === 1440 || width === 320) {
      await page.goto(origin + "/?delivery-demo=1");
      await ready();
      await button("Odběr je aktivní").click();
      await button("Prohlížeč blokuje push", page.getByRole("dialog")).click();
      assert(await toggle("Push na tomto zařízení").isDisabled());
      await button("Prohlížeč blokuje push").click();
      await button(
        "Připojeno k jinému prostoru",
        page.getByRole("dialog"),
      ).click();
      await toggle("Push na tomto zařízení").click();
      await button("Přepnout prostor").click();
      assert.equal(
        await toggle("Push na tomto zařízení").getAttribute("aria-checked"),
        "true",
      );
    }
    await context.close();
    console.log(width, "OK");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
