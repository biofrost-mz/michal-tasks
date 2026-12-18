import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

// Only the isolated Playwright context receives this module. No requests to a live account.
const fixture = `
const user = {id:"local-test",email:"test@example.invalid",user_metadata:{display_name:"Staré jméno"}};
const profile = {...user,display_name:localStorage.getItem("mock-name")||(innerWidth===1024?null:"Jan Šíma"),onboarded_at:"2026-01-01"};
const ws = {id:"demo",name:"Studio Forma"};
const member = {workspaces:ws,workspace_id:ws.id,user_id:user.id,role:innerWidth===320?"viewer":innerWidth===1024?"member":innerWidth===768?"admin":"owner"};
const members=[member,{user_id:"eva",role:"member",workspace_id:"demo",joined_at:"2026-03-01"},{user_id:"adam",role:"admin",workspace_id:"demo"},{user_id:"dan",role:"viewer",workspace_id:"demo"}];
const profiles=[profile,{id:"eva",email:"eva@example.invalid",display_name:"Eva Malá"},{id:"adam",display_name:"Adam Starý"},{id:"dan",display_name:"Daniel Černý"}]
const tasks=[{id:"task1",title:"Předat návrh",status:"todo",workspace_id:"demo",assignee_user_id:"eva"},{id:"task2",title:"Doladit výběr",status:"in_progress",workspace_id:"demo",assignee_user_id:"eva"}];
const invites=[]
window.writes=[]
export const supabase = {
 auth:{getSession:async()=>({data:{session:{user}}}),onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},
 channel(){return {on(){return this},subscribe(){return this}}}, removeChannel(){},
 rpc:async(method,args)=>{
   if(method!=="create_workspace_invite")return {data:false}
   invites.push({id:"invite",invited_by:user.id,workspace_id:"demo",role:args.p_role,expires_at:new Date(Date.now()+604800000).toISOString(),created_at:new Date().toISOString()})
   return {data:"fake-private-url"}
 },
 from(table) {
   const rows = table==="workspace_members"?members:table==="user_profiles"?profiles:table==="tasks"?tasks:table==="workspace_invites"?invites:[];
   const filters={}
   const excluded=[]
   let patch,remove
   function result(){
     if (window.newAssignment && table==="tasks" && !patch && filters.assignee_user_id==="eva") {
       tasks.push({...tasks[0],id:"newTask",assignee_user_id:"eva"})
       window.newAssignment=false
     }
     const selected=rows.filter(row=>Object.entries(filters).every(([key,v])=>row[key]===v)&&excluded.every(([key,v])=>row[key]!==v))
     if(patch||remove){
       window.writes.push({table,filters,patch,remove})
       if(table==="tasks"&&(!filters.workspace_id||!filters.assignee_user_id||!["done","deleted"].every(s=>excluded.some(([k,v])=>k==="status"&&v===s))))return {data:[],error:null}
       for(const row of selected)if(remove)rows.splice(rows.indexOf(row),1);else Object.assign(row,patch)
     }
     return {data:selected,count:1,error:null}
   }
   return new Proxy({}, {get(target,key,chain){
     if(key==="neq")return (k,v)=>{excluded.push([k,v]);return chain};
     if(key==="eq")return (k,v)=>{filters[k]=v;return chain};
     if(key==="update")return data=>{patch=data;return chain};
     if(key==="delete")return ()=>{remove=true;return chain};
     if(key==="then")return async resolve=>resolve(result());
     if(key==="maybeSingle"||key==="single")return async()=>({data:result().data[0]??null});
     return ()=>chain;
   }});
 }
};`;
const dir = "scratch/etapa2-team";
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
          ".tm-root,.tm-layout,.tm-actions,.tm-row,.zt-dialog,.tm-split,.tm-header,.tm-person,.tm-card",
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

    const root = page.locator(".tm-root");
    const dialog = page.getByRole("dialog");
    const row = (name) => root.locator(".tm-row").filter({ hasText: name });
    const start = async () => {
      await button("Členové", page.locator(".ws-settings-tabs")).click();
      await row("Eva Malá").waitFor();
    };
    await start();
    await snap("initial");
    await root.getByLabel("Hledat člena").fill("mala");
    assert.equal(await root.locator(".tm-row").count(), 1);
    await row("Eva Malá").click();
    await button("Připnout člena").click();
    await snap("profile");
    if (width === 320 || width === 1024) {
      assert.equal(await button("Změnit roli").count(), 0);
      assert.equal(await button("Pozvat").count(), 0);
      await button("Přehled rolí").click();
      await button("Hotovo", dialog).click();
    } else {
      await button("Změnit roli").click();
      if (width === 768)
        assert.equal(await button("Správce", dialog).count(), 0);
      await button("Pozorovatel", dialog).click();
      assert(await button("Uložit", dialog).isDisabled());
      await button("Rozdělit rovnoměrně", dialog).click();
      await snap("handoff");
      await button("Uložit", dialog).click();
      await dialog.waitFor({ state: "detached" });
      assert.match(await row("Eva Malá").innerText(), /Pozorovatel/);
      const writes = await page.evaluate(() =>
        window.writes.filter((w) =>
          ["workspace_members", "tasks"].includes(w.table),
        ),
      );
      assert.deepEqual(
        writes.map((w) => w.table),
        ["tasks", "tasks", "workspace_members"],
      );
      assert.equal(writes[2].patch.role, "viewer");
      await button("Pozvat").click();
      if (width === 768)
        assert.equal(await button("Správce", dialog).count(), 0);
      await button("Vytvořit odkaz").click();
      await button("Hotovo", dialog).waitFor();
      assert.match(
        await dialog.getByLabel("Odkaz", { exact: true }).inputValue(),
        /fake-private-url/,
      );
      await button("Hotovo", dialog).click();
      await root
        .locator(".zt-segments label")
        .filter({ hasText: "Pozvánky" })
        .click();
      await row("Pozvánka").first().click();
      await dialog.getByLabel("Název pozvánky").fill("Externí tým");
      await button("Uložit název").click();
      await row("Externí tým").waitFor();
      assert(
        !(await page.evaluate(() =>
          JSON.stringify(localStorage).includes("fake-private-url"),
        )),
      );
      await row("Externí tým").click();
      await button("Zrušit pozvánku").click();
      await button("Zrušit odkaz").click();
      await root.getByText("Zatím tu nejsou žádné pozvánky.").waitFor();
    }
    if (width === 1440) {
      // A new task arrives on the server after the form was opened.
      await page.reload();
      await start();
      await row("Eva Malá").click();
      await button("Změnit roli").click();
      await button("Pozorovatel", dialog).click();
      await button("Rozdělit rovnoměrně", dialog).click();
      await page.evaluate(() => {
        window.newAssignment = true;
      });
      await button("Uložit", dialog).click();
      await dialog.getByText(/Předáno 2 z 2 úkolů/).waitFor();
      await dialog.getByText(/Přístup zůstal stejný/).waitFor();
      assert.equal(
        await page.evaluate(() =>
          window.writes.some((w) => w.table === "workspace_members"),
        ),
        false,
      );
      await snap("interrupted");
      await button("Obnovit seznam", dialog).click();
      await dialog.waitFor({ state: "detached" });
      await root
        .locator("h4")
        .filter({ hasText: /Otevřené úkoly\s*1/ })
        .waitFor();
    }
    await page.goto(origin + "/?team-demo=1");
    await row("Eva Malá").click();
    await button("Předat úkoly").click();
    await button("Rozdělit rovnoměrně").click();
    await snap("split");
    await button("Předat (5)").click();
    await dialog.waitFor({ state: "detached" });
    await button("Filtr a řazení").click();
    await dialog.getByRole("combobox", { name: "Role", exact: true }).click();
    await page
      .getByRole("option", { name: "Pozorovatel", exact: true })
      .click();
    await button("Použít", dialog).click();
    assert.equal(await root.locator(".tm-row").count(), 1);
    await button("Zrušit filtr").click();
    if (width === 1440) {
      await row("Daniel Černý").click();
      await button("Odebrat člena").click();
      await button("Odebrat", dialog).click();
      await row("Daniel Černý").waitFor({ state: "detached" });
      await page.goto(origin + "/?team=0#workspace-settings");
      await button("Členové", page.locator(".ws-settings-tabs")).click();
      await page.getByText("Tým workspace", { exact: true }).waitFor();
      assert.equal(await root.count(), 0);
    }
    await context.close();
    console.log(width, "OK");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
