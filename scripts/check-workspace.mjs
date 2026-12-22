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
 rpc:async(method,args)=>method==="create_inbox_webhook_token" && args.p_workspace_id===ws.id?{data:{id:"token",name:args.p_name,created_at:new Date().toISOString(),token:"demo_fake"}}:{data:false},
 from(table) {
   const rows = table==="workspace_members"?[member]:table==="user_profiles"?[profile]:[];
   return new Proxy({}, {get(target,key,chain){
     if(key==="insert" && table==="tasks") return async data=>{window.saved=data;return {error:null}};
     if(key==="update" && table==="user_api_tokens")return data=>{
       const filters={};
       return {eq(k,v){filters[k]=v;return this},select(){return this},async single(){
         if(!data.revoked_at||filters.user_id!==user.id||filters.id!=="token"||filters.workspace_id!==ws.id)throw Error("missing token filter");
         window.revoked=true;
         return {data:{id:"token"},error:null};
       }};
     };
     if(key==="then") return async resolve=>resolve({data:rows,count:1});
     if(key==="maybeSingle"||key==="single")return async()=>({data:rows[0]??null});
     return ()=>chain;
   }});
 }
};`;
const dir = "scratch/etapa2-space";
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

      await page.screenshot({ path: dir + "/" + label + width + ".png" });
      const overflow = await page
        .locator(
          ".sp-root,.sp-layout,.sp-stack,.sp-row,.sp-pair,.zt-dialog,.sp-hero",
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
    await page.goto(origin + "/#workspace-settings");

    const root = page.locator(".sp-root");
    const dialog = page.getByRole("dialog");
    const row = (name) => root.getByRole("button", { name });
    const save = async () => {
      await button("Uložit", dialog).click();
      await dialog.waitFor({ state: "detached" });
    };
    const pick = async (name, option) => {
      await dialog.getByRole("combobox", { name }).click();
      await page.getByRole("option", { name: option, exact: true }).click();
    };
    await root.waitFor();
    await snap("initial");
    if (width === 320) {
      assert.equal(await root.getByText("Osobní tokeny").count(), 0);
      assert.equal(await row(/Nový úkol|Upravit|Nová šablona/).count(), 0);
    } else {
      if (width === 1024) {
        assert.equal(await button("Upravit", root).count(), 0);
        await row(/Opustit prostor/).click();
        await button("Zrušit", dialog).click();
      } else if (width === 1440 || width === 390) {
        await button("Upravit", root).click();
        await button("Kosatec", dialog).click();
        await pick("Vzor", "Oběžnice");
        await dialog.getByLabel("Popis").fill("Návrhy a realizace");
        await snap("identity");
        await save();
        await root.getByText("Návrhy a realizace").waitFor();
      }
      await row(/Výchozí nastavení úkolů/).click();
      await pick("Řešitel", "Já");
      await pick("Priorita", "Vysoká");
      await pick("Termín", "Další pracovní den");
      await pick("Připomínka", "1 hodinu předem");
      await snap("task");
      await save();
      await page.reload();
      await row(/Výchozí nastavení úkolů/).waitFor();
      assert.match(await row(/Výchozí nastavení úkolů/).innerText(), /Vysoká/);
      await row(/Pracovní kalendář/).click();
      for (const day of ["Po", "Út", "St", "Čt", "Pá"])
        await button(day, dialog).click();
      assert(await button("Uložit", dialog).isDisabled());
      await button("St", dialog).click();
      await snap("calendar");
      await save();
      await row(/Personalizace AI/).click();
      await dialog.getByText("Vykání", { exact: true }).click();
      await snap("ai");
      await save();
      await button("Nová šablona", root).click();
      await dialog.getByLabel("Název šablony").fill("Ověření šablony");
      await dialog.getByLabel("Podúkoly").fill("Zkontrolovat\nOdeslat");
      await save();
      await row(/Ověření šablony/).click();
      await button("Použít šablonu", dialog).click();
      await button("Vytvořit úkol", dialog).click();
      await dialog.waitFor({ state: "detached" });
      const task = await page.evaluate(() => window.saved);
      assert.equal(task.title, "Ověření šablony");
      assert.equal(task.priority, "high");
      assert.equal(task.assignee_user_id, "local-test");
      assert.equal(task.subtasks.length, 2);
      assert.equal(new Date(task.due_date).getUTCDay(), 3);
      assert.ok(task.remind_at);
      await button("Náhled", root).click();
      await dialog
        .getByText(/Zkontrolovat/)
        .first()
        .waitFor();
      await snap("export");
      await page.keyboard.press("Escape");
      await button("Nový token", root).click();
      await dialog.getByLabel("Název tokenu").fill("Zkratka");
      await button("Vytvořit token", dialog).click();
      await dialog.getByText(/demo_fake/).waitFor();
      await page.keyboard.press("Escape");
      assert(
        !(await page.evaluate(() =>
          JSON.stringify(localStorage).includes("demo_fake"),
        )),
      );
      await row(/^Zkratka /).click();
      await button("Zrušit token", dialog).click();
      await dialog.waitFor({ state: "detached" });
      assert(await page.evaluate(() => window.revoked));
      if (width === 1440) {
        await row(/Ověření šablony/).click();
        await button("Duplikovat", dialog).click();
        await save();
        await row(/Kopie – Ověření/).click();
        await button("Smazat", dialog).click();
        await button("Smazat", dialog).click();
        await dialog.waitFor({ state: "detached" });
        assert.equal(await row(/Ověření šablony/).count(), 1);
        await page.goto(origin + "/#tasks");
        // Nová stránka Úkoly (etapa 5) má rychlé zadání za plusem; událost ho odkryje.
        await page.locator('input[name="quick-add-task"]').first().waitFor({ state: "attached" });
        const quick = page.locator('input[name="quick-add-task"]:visible').first();
        const revealQuick = async () => {
          if (await quick.count()) return;
          await page.evaluate(() => window.dispatchEvent(new Event("focusQuickAdd")));
          await quick.waitFor();
        };
        await revealQuick();
        await quick.fill("Z šablony");
        await quick.press("Shift+Enter");
        await button(/^Další možnosti/).click();
        await button("Šablona").click();
        await dialog.getByRole("button", { name: "Ověření šablony" }).click();
        const templateTitle=page.locator('input[name="task-title"]');
        assert.equal(await templateTitle.inputValue(),"Ověření šablony");
        await templateTitle.fill("Z šablony");
        await templateTitle.press("Enter");
        await page.waitForFunction(()=>window.saved?.title==="Z šablony");
        assert.equal((await page.evaluate(()=>window.saved)).subtasks.length,2);
        await revealQuick();
        await quick.fill("Rychlé zadání");
        await quick.press("Enter");
        await page.waitForFunction(
          () => window.saved?.title === "Rychlé zadání",
        );
        const fast = await page.evaluate(() => window.saved);
        assert.equal(fast.due_date, task.due_date);
        assert.equal(fast.priority, "high");
        assert.ok(fast.remind_at);
        assert.equal(fast.assignee_user_id, "local-test");
        await quick.fill("Detail úkolu");
        await quick.press("Shift+Enter");
        const title = page.locator('input[name="task-title"]');
        await title.waitFor();
        await button(/^Další možnosti/).click();
        await button(/^Řešitel: Já/).click();
        await dialog.getByRole("option", { name: "Nepřiřazeno" }).click();
        await button(/^Připomínka: /).click();
        await dialog.getByRole("option", { name: "Bez připomínky" }).click();
        await title.press("Enter");
        await page.waitForFunction(
          () => window.saved?.title === "Detail úkolu",
        );
        const manual = await page.evaluate(() => window.saved);
        assert.equal(manual.due_date, task.due_date);
        assert.equal(manual.priority, "high");
        assert.equal(manual.assignee_user_id, undefined);
        assert.equal(manual.remind_at, undefined);
        await page.goto(origin + "/?workspace=0#workspace-settings");
        await page.getByText("Název workspace", { exact: true }).waitFor();
        assert.equal(await root.count(), 0);
      }
    }
    if (width === 1024) {
      await page.goto(origin + "/?workspace=0#workspace-settings");
      await button("Opustit workspace").click();
      await page.getByText("Opravdu chceš opustit tento workspace?").waitFor();
      await button("Zrušit").click();
      await button("Opustit workspace").waitFor();
    }
    await context.close();
    console.log(width, "OK");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
