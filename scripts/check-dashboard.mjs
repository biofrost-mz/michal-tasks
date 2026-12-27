import { planRpc } from "./plan-rpc-fixture.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

import { fixture } from "./task-fixture.mjs";
const extra = `
window.inserts=[]
const day=i=>{const d=new Date();d.setDate(d.getDate()+i);return d.toLocaleDateString('sv-SE')}
const space=data["ws-a"]
space.projects=["Studio Forma – Individuální ceník a dlouhý název projektu","Edice Sever","Kavárna Vlnka","Zentero"].map((name,i)=>({...space.projects[0],name,id:"p"+(i+1),description:"[color:"+["#00855d","#7552cf","#c36028","#2869ce"][i]+"]"}))
const titles=["Mobilní verze","Návrh obálky","Focení menu","Testování","Revize návrhu","Kontrola sazby","Výběr fotek","Kalendář","Předání webu","Odeslat do tisku","Nové menu","Úprava ikon","Doplnit reference","Podklady k tisku","Ověřit notifikace","Schválit ceník"]
space.tasks=titles.map((title,i)=>({...space.tasks[0],title,id:"t"+i,project_id:"p"+(i%4+1),due_date:i===15?"2020-01-01":i===12?day(5):null,estimate_minutes:i===14?null:[120,90,180,60,90,60,60,60,60,60,90,60,45,60,0,45][i],status:i===0?"doing":i===3?"done":i===4?"waiting":"todo"}))
const dates=Object.fromEntries([0,0,1,0,1,4,4,1,5,6,6,5].map((n,i)=>["t"+i,{date:day(n)}]))
Object.assign(dates,{t13:{date:day(-1)},t14:{date:day(-1)},t15:{date:day(-1)}})
const initial={dates,capacity:360,exceptions:Object.fromEntries([0,1,4,5,6].map(i=>[day(i),{minutes:i===0?240:360}]))}

space.tasks.forEach((task,i)=>{task.subtasks=[];task.waiting_for=i===4?"Na schválení":null;task.priority=["high","medium","low",null][i%4]})
space.tasks[0].subtasks=[{id:"s1",text:"Sjednotit rozestupy",done:true},{id:"s2",text:"Zkontrolovat ovládání",done:false}]
space.tasks[0].starred=true
space.tasks[0].description="Doladit přehled pro mobil i tablet."
space.tasks[3].completed_at=new Date().toISOString()
space.tags=[{id:"web",name:"Web",color:"#3076e6",workspace_id:"ws-a"}]
space.notes=[{id:"n1",title:"Zápis z konzultace",content:"<p>Kontrola návrhu.</p>",workspace_id:"ws-a",updated_at:new Date().toISOString()}]
${planRpc}
const original=supabase.from
supabase.from=(table)=>{
 if(table==="work_plan_events")return {select(){return this},match(v){this.scope=v;return this},order(){return this},limit(n){return {data:events.filter(e=>e.workspace_id===this.scope.workspace_id).slice(0,n)}}}
 if(table!=="personal_work_plans")return new Proxy(original(table),{get(target,key){if(key==="insert")return row=>{window.inserts.push({table,row});return {error:null}};return target[key]}})
 let payload,owner,rev
 const chain={select(){return chain},match(v){owner=v;return chain},eq(k,v){rev=v;return chain},insert(v){owner=payload=v;return chain},update(v){payload=v;return chain},async maybeSingle(){
 if(!owner?.workspace_id||owner.user_id!==user.id)throw Error("scope")
 const key="plan-"+owner.workspace_id
 const old=JSON.parse(localStorage.getItem(key))||(owner.workspace_id==="ws-a"?{revision:"original",plan:initial}:null)
 if(!payload)return {data:old}
 if(window.reject||old&&rev!==old.revision)return {data:null}
 localStorage.setItem(key,JSON.stringify(payload));return {data:payload}
 }}
 return chain
}
`;
const dir = "scratch/etapa6-dashboard";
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
  for (const width of process.env.DETAIL_WIDTH
    ? [Number(process.env.DETAIL_WIDTH)]
    : [
        1440,
        1024,
        768,
        390,
        320,
        375,
      ]) {
    const context = await browser.newContext({
      viewport: { width, height: 900 },
      colorScheme: width === 390 ? "dark" : "light",
      hasTouch: width < 768,
      serviceWorkers: "block",
    });
    await context.addInitScript(() => {
      localStorage.setItem("lastWorkspaceId", "ws-a");
      localStorage.setItem("mt3:onboarding_done", "1");
    });
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/src/supabase.js")
        return route.fulfill({
          contentType: "application/javascript",
          body: fixture.replace("innerWidth===320", "innerWidth===375") + extra,
        });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on(
      "pageerror",
      (e) => console.error(e.message) || errors.push(e.message),
    );
    await page.goto(origin + "/#dashboard", {
      waitUntil: "domcontentloaded",
      timeout: 90000,
    });
    await page.locator(".boot").waitFor({ state: "detached" });
    await page.locator(".zd .banner").first().waitFor();
    const snap = async (mode) => {
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      await page.screenshot({
        path: dir + "/" + mode + width + ".png",
      });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        mode + " overflow",
      );
    };

    const root = page.locator(".zd-page");
    const click = (name) =>
      root
        .getByRole("button", { name, exact: typeof name === "string" })
        .first()
        .click();
    const modal = page.locator(".zd [role=dialog]").last();
    const novy = page.locator(".nt-root .zt-dialog");
    const close = () => page.keyboard.press("Escape");
    await snap("today");
    const advice = root.locator(".load-advice");
    if (width === 375) assert.equal(await advice.count(), 0);
    if (width === 1440 || width === 390) {
      await advice.getByText("Návrh obálky", { exact: true }).waitFor();
      await advice.evaluate((el) => el.scrollIntoView({block:"center",behavior:"instant"}));
      await advice.screenshot({path:dir+"/advice"+width+".png"});
      const writes = await page.evaluate(() => window.writes.length);
      await advice.getByRole("button", { name: /^Přesunout na/ }).click();
      const undo = advice.getByRole("button", { name: "Vrátit", exact: true });
      await undo.waitFor();
      const moved = () => page.evaluate(() => {
        const {dates} = JSON.parse(localStorage.getItem("plan-ws-a")).plan;
        return dates.t1.date > dates.t0.date;
      });
      assert(await moved());
      await undo.click();
      await undo.waitFor({state:"detached"});
      assert(!(await moved()));
      assert.equal(await page.evaluate(() => window.writes.length),writes);
      await advice.getByRole("button", {name:"Skrýt do změny vytížení"}).click();
      await advice.waitFor({state:"detached"});
    }
    if (width !== 375) {
      const quickField = root.getByRole("textbox",{name:"Rychlé přidání"});
      await quickField.focus();
      assert.equal(await root.locator(".quick").evaluate(el=>getComputedStyle(el).outlineStyle),"none");
      await snap("quick-focus");
      const checkFrame = async (label) => {
        const frame = page.getByRole("dialog",{name:label,exact:true});
        await frame.waitFor();
        const dimensions = await frame.evaluate(dialog=>({width:dialog.clientWidth,scrollWidth:dialog.scrollWidth,overflow:getComputedStyle(dialog).overflowX,head:dialog.querySelector(".zt-heading").getBoundingClientRect().toJSON(),frame:dialog.getBoundingClientRect().toJSON(),bodyWidth:dialog.querySelector(".zt-body").clientWidth,bodyScrollWidth:dialog.querySelector(".zt-body").scrollWidth}));
        assert(dimensions.scrollWidth<=dimensions.width+1,`${label} horizontal frame overflow`);
        assert(dimensions.bodyScrollWidth<=dimensions.bodyWidth+1,`${label} horizontal body overflow`);
        assert(dimensions.head.left>=dimensions.frame.left-1 && dimensions.head.right<=dimensions.frame.right+1,`${label} header inside frame`);
        return frame;
      };
      await click("Nový úkol");
      await page.locator(".nt-root .zt-dialog").waitFor();
      await snap("polish-new-task");
      await close();
      await click("Přidat více úkolů");
      await checkFrame("Rozdělit zadání");
      await snap("polish-batch");
      await close();
      await click("Naplánovat den");
      const planDialog=await checkFrame("Plán dne");
      const ring=await planDialog.locator(".dp-ring-wrap > svg").boundingBox();
      assert(ring.width>=55 && ring.height>=55,"Capacity ring must fill its container");
      await snap("polish-plan");
      await close();
    }

    const toolbar = root.locator(".taskToolbar");
    const heading = toolbar.getByRole("heading", { name: "Moje úkoly" });
    const sortButton = toolbar.getByRole("button", { name: "Řazení a skupiny" });
    const filterButton = toolbar.getByRole("button", { name: "Všechny filtry" });
    const task = root.locator(".row").filter({ has: page.getByRole("button", { name: "Projekt · Mobilní verze", exact: true }) }).first();
    const meta = task.getByRole("button", { name: "Projekt · Mobilní verze", exact: true });
    assert((await meta.boundingBox()).width > 76, "Project metadata must not inherit square icon width");
    assert((await meta.locator(".metaValue").boundingBox()).height < 25, "Long project name must remain on one line");
    assert((await task.boundingBox()).height < 190, "Task metadata must not stack into vertical text");
    await toolbar.screenshot({path: dir + "/task-toolbar" + width + ".png"});
    await task.screenshot({path: dir + "/task-row" + width + ".png"});
    const headingBox = await heading.boundingBox();
    const sortBox = await sortButton.boundingBox();
    const filterBox = await filterButton.boundingBox();
    assert(Math.abs(sortBox.y - filterBox.y) < 3, "Sort and filter controls align");
    const toolbarWidth = await toolbar.evaluate(element => element.clientWidth);
    if (toolbarWidth <= 650) {
      assert(Math.abs(headingBox.y - sortBox.y) < 16, "Compact actions align with heading");
    } else {
      assert(sortBox.y > headingBox.y + headingBox.height, "Wide actions share the filter toolbar");
    }
    await toolbar.getByRole("button", { name: /^Dnes/ }).click();
    await page.waitForFunction(() => {
      const active = document.querySelector('.taskToolbarTrack button[aria-pressed="true"]');
      const indicator = document.querySelector(".taskToolbarIndicator");
      return active?.textContent.includes("Dnes") && Math.abs(active.getBoundingClientRect().left - indicator.getBoundingClientRect().left) < 2;
    });
    await toolbar.getByRole("button", { name: /^Aktivní/ }).click();

    if (width === 1440) {
      await root.locator(".row .metaAction.due").first().click();
      const due = page.getByRole("dialog", { name: "Termín", exact: true });
      await due.waitFor();
      await due.getByRole("button", { name: "Zavřít", exact: true }).click();
      await page.getByRole("button", { name: "Zavřít detail úkolu" }).click();
    }
    if (width <= 620) {
      const stats = root.locator("#metrics");
      assert(
        !(await stats.isVisible()),
        "Statistiky jsou na telefonu výchozí skryté",
      );
      await click("Statistiky");
      await stats.waitFor();
      await click("Statistiky");
      await stats.waitFor({ state: "hidden" });
    }
    assert(
      await root.evaluate((el) => el.scrollWidth <= el.clientWidth + 2),
      "content overflow",
    );
    await click("Přizpůsobit přehled");
    await snap("custom");
    await modal.getByRole("button", { name: "Skrýt vzor pozadí" }).click();
    assert(
      !(await root.evaluate((el) =>
        el.closest(".zd").classList.contains("zd-pattern"),
      )),
    );
    await modal.getByRole("button", { name: "Skrýt vzor pozadí" }).click();
    await modal.getByText("Klasické", { exact: true }).click();
    await modal.getByText("Hotovo", { exact: true }).click();
    await snap("classic");
    await click("Přizpůsobit přehled");
    await modal.getByText("Dnes", { exact: true }).click();
    await close();
    await click("Všechny filtry");
    await snap("filters");
    await close();
    if (width !== 375) {
      await click("Nový úkol");
      await novy.getByLabel("Název úkolu").fill("Nový první krok");
      await novy.getByRole("button", { name: "Termín", exact: true }).click();
      await novy.locator(".zt-cal").getByRole("button", { name: "Zítra", exact: true }).click();
      await novy.getByRole("button", { name: "Termín: Zítra" }).click();
      await novy.locator(".zt-cal").getByRole("button", { name: "Bez termínu" }).click();
      await snap("edit");
      await novy.getByRole("button", { name: "Založit úkol" }).click();
      await novy.waitFor({ state: "detached" });
      const row = await page.evaluate(
        () => window.inserts.find((w) => w.table === "tasks")?.row,
      );
      assert.equal(row.workspace_id, "ws-a");
      await click("Upravit");
      await snap("day");
      await modal
        .locator(".pickerTabs")
        .getByRole("button", { name: /Vybrané/ })
        .click();
      assert.equal(await modal.locator(".dayChoices button").count(), 2);
      await modal.getByRole("button", { name: "Vyčistit výběr" }).click();
      assert.equal(await modal.locator(".dayChoices button").count(), 0);
      await modal.getByRole("button", { name: "Doplnit", exact: true }).click();
      assert((await modal.locator(".dayChoices button").count()) > 0);
      assert(
        !(await modal.locator(".daycard").innerText()).includes("Nad kapacitu"),
      );
      await snap("day-fit");
      await close();
      await click("Upravit");
      await modal.getByRole("button", { name: /Focení menu/ }).click();
      await modal.getByText(/Uložit výběr/).click();
      await modal.waitFor({ state: "detached" });
      assert(
        await page.evaluate(
          () =>
            JSON.parse(localStorage.getItem("plan-ws-a")).plan.dates.t2.date,
        ),
      );
      await click(/Stav · Mobilní verze/);
      await modal.getByText("Čekám", { exact: true }).click();
      await modal.waitFor({ state: "detached" });
      assert(
        (await page.evaluate(() => window.writes)).some(
          (w) =>
            w.patch.status === "waiting" && w.filters.workspace_id === "ws-a",
        ),
      );
    } else {
      assert.equal(await root.locator(".quick").count(), 0);
      assert.equal(await page.evaluate(() => window.writes.length), 0);
    }
    if (width === 1440 || width === 390) {
      const earlier = root.locator("section.bucket").filter({ has: page.getByRole("heading", { name: "Nedokončené z minula" }) });
      for (const [id, title, action] of [
        ["t13", "Podklady k tisku", /^Přesunout na dnes$/],
        ["t14", "Ověřit notifikace", /^Nejbližší volný den/],
        ["t15", "Schválit ceník", /^Vrátit do zásobníku$/],
      ]) {
        await earlier.getByRole("button", { name: "Přesunout v Plánu · " + title }).click();
        const move = page.getByRole("dialog", { name: "Přesunout v Plánu" });
        if (id === "t13") await snap("move-carried");
        const before = await page.evaluate(() => window.writes.length);
        await move.getByRole("button", { name: action }).click();
        await move.waitFor({ state: "detached" });
        const saved = await page.evaluate(id => ({
          day: JSON.parse(localStorage.getItem("plan-ws-a")).plan.dates[id]?.date ?? null,
          today: new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Prague" }).format(new Date()),
          writes: window.writes.length,
        }), id);
        if (id === "t13") assert.equal(saved.day, saved.today);
        if (id === "t14") assert(saved.day > saved.today);
        if (id === "t15") assert.equal(saved.day, null);
        assert.equal(saved.writes, before, "only the personal plan changes");
      }
      await earlier.waitFor({ state: "detached" });
    }
    if (width === 1440) {
      await click(/Série/);
      await modal.locator(".weekChart").waitFor();
      await snap("activity");
      await close();
      await click("Řazení a skupiny");
      await snap("sort");
      await close();
      await click("Hledat v přehledu");
      await modal.getByLabel("Hledat úkoly").fill("foceni");
      await modal.getByText("Focení menu", { exact: true }).waitFor();
      await close();
      await click("Nový úkol");
      await novy.getByRole("button", { name: "Projekt", exact: true }).click();
      await novy.getByRole("button", { name: "Nový projekt" }).click();
      await novy.getByLabel("Název nového projektu").fill("Test projektu");
      await snap("project");
      await novy.getByRole("button", { name: "Vytvořit" }).click();
      await novy.getByRole("button", { name: "Projekt: Test projektu" }).waitFor();
      await close();
      await novy.waitFor({ state: "detached" });
      await click(/Více · Mobilní verze/);
      await modal.getByText("Upravit nebo přesunout").click();
      await modal.getByLabel("Název úkolu").fill("Mobilní verze po revizi");
      await modal.getByRole("button", { name: "Uložit úkol" }).click();
      await modal.waitFor({ state: "detached" });
      assert(
        await page.evaluate(() =>
          window.writes.some(
            (w) =>
              w.patch.title === "Mobilní verze po revizi" &&
              w.filters.id === "t0",
          ),
        ),
      );
      await click("Naplánovat den");
      await snap("suggestions");
      assert.equal(
        await modal
          .locator(".proposals section:first-child [aria-pressed=true]")
          .count(),
        0,
      );
      await modal.locator(".proposalMain").first().click();
      await modal.getByRole("button", { name: /Přidat na dnešek/ }).waitFor();
      await close();
      await click("Nový úkol");
      await novy.getByRole("button", { name: "Projekt", exact: true }).click();
      await novy.getByRole("option", { name: /Studio Forma/ }).click();
      await novy.getByRole("button", { name: "Štítky", exact: true }).click();
      await novy.getByRole("option", { name: "Web", exact: true }).click();
      await snap("tags");
      await close();
      await novy.getByRole("button", { name: "Štítky: Web" }).waitFor();
      await close();
      await novy.waitFor({ state: "detached" });
      await click("Přidat více úkolů");
      await modal
        .locator("textarea")
        .first()
        .fill("Koupit papír\nVytisknout náhledy");
      await modal.getByText("Navrhnout úkoly", { exact: true }).click();
      await modal.locator(".batchItem").last().waitFor();
      assert.equal(await modal.locator(".batchItem").count(), 2);
      await snap("batch");
      await close();
      await page.evaluate(() =>
        window.dispatchEvent(new CustomEvent("openQuickAddModal")),
      );
      await page.locator(".nt-root .zt-dialog").first().waitFor();
      await close();
      await page
        .locator(".nt-root .zt-dialog")
        .first()
        .waitFor({ state: "detached" });
      await page.evaluate(() => (window.reject = true));
      await click(/Stav · Mobilní verze/);
      await modal.getByText("K řešení", { exact: true }).click();
      await modal.getByRole("alert").waitFor();
      await close();
      await page.evaluate(() => (window.reject = false));
      await page.locator(".zs-space-btn").click();
      await page
        .getByRole("dialog", { name: "Pracovní prostory" })
        .getByRole("button", { name: /Domácnost/ })
        .click();
      await root.getByText("Koupit mléko", { exact: true }).first().waitFor();
      assert.equal(await root.getByText(/Mobilní verze/).count(), 0);
    }
    if (width === 390) {
      // Two overloaded days and two options. An edit on a second device invalidates both.
      await page.evaluate(() => {
        const date = (n) => {const d = new Date();d.setDate(d.getDate()+n);return d.toLocaleDateString("sv-SE")};
        const plan = {capacity:120,exceptions:Object.fromEntries([0,1,2,3].map(n=>[date(n),{minutes:n===3?240:120}])),
          dates:{t1:{date:date(0)},t5:{date:date(0)},t2:{date:date(1)}}};
        localStorage.setItem("plan-ws-a",JSON.stringify({plan,revision:"multi"}));
      });
      await page.reload({waitUntil:"domcontentloaded",timeout:60000});
      await advice.locator(".la-days button").last().waitFor();
      assert.equal(await advice.locator(".la-days button").count(),2);
      await advice.evaluate((el) => el.scrollIntoView({block:"center",behavior:"instant"}));
      await advice.screenshot({path:dir+"/advice-days"+width+".png"});
      const first = await advice.locator(".la-task").innerText();
      await advice.getByText("Jiný návrh").click();
      assert.notEqual(await advice.locator(".la-task").innerText(),first);
      await advice.locator(".la-days button").last().click();
      await advice.getByText("Focení menu",{exact:true}).waitFor();
      await advice.locator(".la-days button").first().click();
      await page.evaluate(() => {
        const row = JSON.parse(localStorage.getItem("plan-ws-a"));
        localStorage.setItem("plan-ws-a",JSON.stringify({...row,revision:"changed"}));
      });
      await advice.getByRole("button",{name:/^Přesunout na/}).click();
      await root.getByRole("alert").filter({hasText:"Plán se mezitím změnil"}).waitFor();
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("plan-ws-a")).revision),"changed");
    }
    assert.deepEqual(errors, []);
    console.log(width, "OK");
    await context.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
