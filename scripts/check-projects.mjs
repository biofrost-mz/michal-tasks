import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

import { fixture } from "./task-fixture.mjs";
const extra = `
window.inserts=[]
const original=supabase.from
supabase.from=(table)=>new Proxy(original(table),{get(target,key){if(table==="task_tags"&&key==="select")return ()=>({in:(_,ids)=>({order(){return this},range:()=>Promise.resolve({data:ids.filter(id=>id==="ex01").flatMap(task_id=>["tag1","tag2","tag3"].map(tag_id=>({task_id,tag_id}))),error:null})})});if(key==="insert")return row=>{window.inserts.push({table,row});return {error:null,select:()=>Promise.resolve({data:[{id:row.id}],error:null})}};return target[key]}})
data["ws-b"].projects=[{id:"b1",name:"Dům",status:"active",workspace_id:"ws-b",owner:user.id}]
const space=data["ws-a"]
space.tags=[
  {id:"tag1",name:"IT",color:"#e5ab00",workspace_id:"ws-a",owner:user.id},
  {id:"tag2",name:"Web OC",color:"#80bc00",workspace_id:"ws-a",owner:user.id},
  {id:"tag3",name:"Elischka",color:"#ee7928",workspace_id:"ws-a",owner:user.id},
]
space.projects[0].description="Nový web a vizuální identita studia [color:#00855d]"
space.notes=[{id:"n1",title:"Podklady pro grafika",content:"<b>Podklady</b> do pátku",extra_project_ids:["p1"],primary_task_id:"t1",workspace_id:"ws-a"},{id:"n2",title:"Soukromá poznámka",workspace_id:"ws-a"}]
const names=["Edice Sever","Kavárna Vlnka","Zentero","Portréty 2027","Domov"]
names.forEach((name,i)=>space.projects.push({...space.projects[0],name,id:"p"+(i+2),description:["Knižní edice pro nezávislé autory","Jarní nabídka a materiály na pobočku","Osobní plánování a správa úkolů","Fotografická série pro galerii","Rekonstrukce pracovny"][i]+" [color:"+["#7552cf","#c36028","#2869ce","#c54574","#588026"][i]+"]"}))
for(let i=0;i<6;i++)for(let j=0;j<7;j++)space.tasks.push({...space.tasks[0],project_id:"p"+(i+1),id:"ex"+i+j,title:["Doladit mobilní verzi","Publikovat web","Schválit fotografie","Připravit podklady","Vybrat dodavatele","Schválit návrh","Potvrdit rozpočet"][j],position:(j+1)*1000,status:["doing","todo","todo","done","done","done","done"][j],priority:"medium",estimate_minutes:30,due_date:i===1?"2020-01-01":today})
window.reorders=[]
supabase.rpc=async(name,{items}={})=>{if(name==="reorder_tasks"){window.reorders.push(items);if(window.reject)return {error:{code:"denied"}}}return {data:false}}
`;
const dir = "scratch/etapa5-projects";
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
      Object.defineProperty(navigator, "clipboard", {value:{writeText:async text=>{window.copiedBrief=text}}});
      window.datePickerCalls = 0;
      HTMLInputElement.prototype.showPicker = function () {
        if (this.type === "date") window.datePickerCalls++;
      };
    });
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/src/supabase.js")
        return route.fulfill({
          contentType: "application/javascript",
          body: fixture + extra,
        });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(origin + "/#projects", {
      waitUntil: "domcontentloaded",
      timeout: 90000,
    });
    await page.locator(".boot").waitFor({ state: "detached" });
    await page.locator(".pj-card").first().waitFor();
    const snap = async (mode) => {
      await page.evaluate(() => document.fonts.ready);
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

    const click = (name) =>
      root.getByRole("button", { name, exact: true }).first().click();
    const root = page.locator(".pj-page");
    await snap("grid");
    await root.locator(".pj-filters").getByRole("button",{name:/^K řešení/}).click();
    assert(await root.locator(".pj-card").count()>0);
    await root.locator(".pj-filters").getByRole("button",{name:/^Aktivní/}).click();
    if (width === 1440) {
      await root.locator(".pj-next").getByRole("button", { name: /^Termín ·/ }).first().click();
      const due = page.getByRole("dialog", { name: "Termín", exact: true });
      await due.waitFor();
      await due.getByRole("button", { name: "Zavřít", exact: true }).click();
      await page.getByRole("button", { name: "Zavřít detail úkolu" }).click();
    }
    await root.locator(".pj-star").first().click();
    await root.getByRole("button", { name: "Seznam", exact: true }).click();
    await snap("list");
    if (width !== 320) {
      await click("Nový projekt");
      await snap("form");
      if (width === 1440) {
        await page.getByLabel("Název projektu").fill("Moje zakázka");
        await page.getByRole("button", { name: "Kniha", exact: true }).first().click();
        await page
          .getByRole("button", { name: "Vytvořit projekt", exact: true })
          .click();
        await root
          .locator(".pj-title")
          .filter({ hasText: "Moje zakázka" })
          .waitFor();
        assert(
          await page.evaluate(() =>
            window.inserts.some(
              (w) =>
                w.table === "projects" &&
                w.row.workspace_id === "ws-a" &&
                w.row.description.includes("#7552cf"),
            ),
          ),
        );
        await root.getByRole("button", { name: /^Vše / }).click();
        await click("Seskupit podle stavu");
        await root.locator("section h2").waitFor();
        await root.getByRole("searchbox").fill("zakazka");
        assert.equal(await root.locator(".pj-card").count(), 1);
        await root.getByRole("searchbox").fill("");
      } else await page.keyboard.press("Escape");
    } else assert.equal(await root.locator(".pj-top .btn").count(), 0);
    await root.locator(".pj-title").filter({ hasText: "Web Forma" }).click();
    await root.locator(".pj-panel").waitFor();
    await snap("tasks");
    const brief=root.getByRole("region",{name:"Souhrn projektu"});
    await brief.getByRole("button",{name:"Kopírovat souhrn"}).click();
    assert.match(await page.evaluate(()=>window.copiedBrief),/Web Forma/);
    await brief.locator(".pb-stats button").first().click();
    await snap("issues");
    await brief.locator(".pb-stats button").nth(1).click();
    assert(await brief.getByText(/Posledních 7 dní/).isVisible());
    await brief.locator(".pb-stats button").last().click();
    assert(await brief.getByText(/Včetně dneška/).isVisible());
    await brief.getByRole("button",{name:"Sbalit"}).click();
    const review=brief.getByRole("button",{name:/Týden v projektu/});
    await review.click();
    assert(await brief.getByText("Předchozích 7 dní").isVisible());
    assert(await brief.getByText(/U koho ověřit odpověď/).isVisible());
    await snap("review");
    await brief.locator(".pb-body .pb-row").last().click();
    await page.getByRole("button", { name: "Zavřít detail úkolu" }).click();
    await review.click();
    await brief.locator(".pb-step").click();
    await page.getByRole("button", { name: "Zavřít detail úkolu" }).click();
    if (width === 1440) {
      await root.locator(".pj-add .zt-date").click();
      await page.getByRole("dialog", { name: "Termín" }).waitFor();
      await page.keyboard.press("Escape");
      const taskRow = root.locator('[data-id="ex01"]');
      await taskRow.getByRole("button", { name: "Štítky · Publikovat web" }).click();
      const sheet = page.getByRole("dialog", { name: "Štítky", exact: true });
      await sheet.waitFor();
      assert.equal(await sheet.getByRole("option", { selected: true }).count(), 3);
      await page.screenshot({path: dir + "/project-tags" + width + ".png"});
      await sheet.getByRole("button", { name: "Hotovo" }).click();
      await page.getByRole("button", { name: "Zavřít detail úkolu" }).click();
      await taskRow.getByRole("button", { name: "Termín · Publikovat web" }).click();
      const due = page.getByRole("dialog", { name: "Termín", exact: true });
      await due.waitFor();
      await due.locator(".zt-cal").waitFor();
      await due.getByRole("button", { name: "Zavřít", exact: true }).click();
      await page.getByRole("button", { name: "Zavřít detail úkolu" }).click();
    }
    if (width === 1440) {
      await root.getByLabel("Nový úkol", { exact: true }).fill("Ověřit náhled");
      await click("Přidat úkol");
      await page.waitForFunction(() =>
        window.inserts.some(
          (w) =>
            w.table === "tasks" &&
            w.row.project_id === "p1" &&
            w.row.workspace_id === "ws-a",
        ),
      );
    }
    await click("Kanban");
    assert(await root.locator(".pj-hero .pj-progress").isVisible());
    if (width <= 390) assert(await root.locator(".pj-jumps").isVisible());
    await snap("board");
    const first = root.locator('[data-id="ex01"]');
    const dest = root.locator('[data-lane="doing"]');
    if (width === 1440) {
      await first.getByRole("button", { name: "Štítky · Publikovat web" }).click();
      const boardTags = page.getByRole("dialog", { name: "Štítky", exact: true });
      await boardTags.getByRole("button", { name: "Hotovo" }).click();
      await page.getByRole("button", { name: "Zavřít detail úkolu" }).click();
      assert.equal(await root.getByRole("button", { name: "Kanban", exact: true }).getAttribute("aria-pressed"), "true");
      await page.reload();
      await root.locator(".pj-lanes").waitFor();
      assert.equal(await root.getByRole("button", { name: "Kanban", exact: true }).getAttribute("aria-pressed"), "true");
      await first.getByRole("button", { name: "Odhad · Publikovat web" }).click();
      const estimate = page.getByRole("dialog", { name: "Odhad práce", exact: true });
      await estimate.waitFor();
      await page.keyboard.press("Escape");
      await estimate.waitFor({ state: "detached" });
      await page.getByRole("button", { name: "Zavřít detail úkolu" }).click();
      await first.locator(".pj-grip").dragTo(dest, { targetPosition: { x: 80, y: 205 } });
      await dest.locator('[data-id="ex01"]').waitFor();
      await click("Vrátit přesun");
      await root.locator('[data-lane="todo"] [data-id="ex01"]').waitFor();
      await first.locator(".pj-grip").press("ArrowDown");
      await page.waitForFunction(() => window.reorders.length > 0);
      assert.equal(
        await root
          .locator('[data-lane="todo"] .pj-tile')
          .first()
          .getAttribute("data-id"),
        "ex02",
      );
    }

    if (width === 390) {
      const grip = await first.locator(".pj-grip").boundingBox();
      const session = await context.newCDPSession(page);
      const touch = (type, y) =>
        session.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: y ? [{ x: grip.x + 8, y }] : [],
        });
      await touch("touchStart", grip.y + 10);
      await touch("touchMove", grip.y + 50);
      const next = await root.locator('[data-id="ex02"]').boundingBox();
      await touch("touchMove", next.y + next.height - 4);
      await touch("touchEnd");
      await page.waitForFunction(() => window.reorders.length > 0);
      assert.equal(
        await root
          .locator('[data-lane="todo"] .pj-tile')
          .first()
          .getAttribute("data-id"),
        "ex02",
      );
    }
    if (width === 320)
      assert.equal(
        await root.locator(".pj-grip,.pj-pick .zt-trigger").count(),
        0,
      );
    if (width === 1440) {
      await page.evaluate(() => (window.reject = true));
      await first.locator(".pj-grip").press("ArrowUp");
      await page.waitForFunction(() => window.reorders.length === 2);
      assert.equal(
        await root
          .locator('[data-lane="todo"] .pj-tile')
          .first()
          .getAttribute("data-id"),
        "ex02",
      );
      await page.evaluate(() => (window.reject = false));
      assert(
        await page.evaluate(() =>
          window.writes.some(
            (w) =>
              w.filters.workspace_id === "ws-a" &&
              w.patch.status === "doing" &&
              Number.isFinite(w.patch.position),
          ),
        ),
      );
    }
    await click("Poznámky");
    await snap("notes");
    assert.equal(await root.locator(".pj-note").count(), 1);
    await click("Všechny projekty");
    assert.equal(await root.locator(".pj-note").count(), 2);
    if (width === 1440) {
      await root
        .getByLabel("Nová poznámka", { exact: true })
        .fill("Projektový zápis");
      await click("Přidat poznámku");
      await page.waitForFunction(() =>
        window.inserts.some(
          (w) =>
            w.table === "notes" &&
            w.row.title === "Projektový zápis" &&
            w.row.primary_project_id === "p1" &&
            w.row.workspace_id === "ws-a",
        ),
      );
      await page.goto(origin + "/#projects");
      await root.locator(".pj-card").first().waitFor();

      await root
        .locator(".pj-list .pj-star[aria-pressed=true]")
        .first()
        .waitFor();
      await page
        .getByRole("button", { name: /Studio Forma/ })
        .first()
        .click();
      await page
        .getByRole("dialog", { name: "Pracovní prostory" })
        .getByRole("button", { name: /Domácnost/ })
        .click();
      await page
        .getByRole("button", { name: /Domácnost/ })
        .first()
        .waitFor();
      await page.goto(origin + "/#projects");
      await root.getByRole("button", { name: "Dům", exact: true }).waitFor();
      assert.equal(await root.locator(".pj-grid .pj-card").count(), 1);
      assert.equal(
        await root.locator(".pj-star[aria-pressed=true]").count(),
        0,
      );
      assert.equal(await root.getByText("Web Forma").count(), 0);
    }
    assert.deepEqual(errors, []);
    await context.close();
    console.log(width, "OK");
  }
} finally {
  await browser?.close();
  await server.close();
}
