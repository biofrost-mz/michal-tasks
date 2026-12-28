// Fixed Friday and isolated Supabase responses. No requests to user accounts.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";
import { fixture } from "./task-fixture.mjs";
import { planFixture } from "./plan-fixture.mjs";
import pkg from "../package.json" with { type: "json" };

const dir = "scratch/advice";
await mkdir(dir, {recursive:true});
const data = fixture + planFixture() + `
initial.exceptions[day(0)].minutes=480
space.tasks[0].updated_at=new Date().toISOString()
space.tasks[4].waiting_for="Schválení podkladů"
space.tasks[12].due_date=day(6)
space.tasks[13].due_date=day(7)
space.tasks[14].estimate_minutes=0
for(let n=0;n<3;n++) events.push({workspace_id:"ws-a",field:"dates",item:"t12",old_value:{date:day(n-4)},new_value:{date:day(n-3)}})
const fromPlan=supabase.from
supabase.from=(table)=>table==="task_field_events"?{select(){return this},match(){return this},order(){return this},limit(){return {data:[
 {task_id:"t0",new_value:"doing",occurred_at:day(-8)+"T09:00:00Z"},
 {task_id:"t4",new_value:"waiting",occurred_at:day(-4)+"T10:00:00Z"}]}}}:fromPlan(table)
`;
const server = await createServer({server:{host:"127.0.0.1",port:0,open:false},logLevel:"error"});
await server.listen();
const origin = new URL(server.resolvedUrls.local[0]).origin;
const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined});
try {
  for (const width of [390,1440,320]) {
    const context = await browser.newContext({viewport:{width,height:900},colorScheme:width===390?"dark":"light",serviceWorkers:"block",reducedMotion:"reduce"});
    await context.clock.install({time:new Date("2027-01-08T08:00:00Z")});
    await context.addInitScript(v=>{
      localStorage.setItem("lastWorkspaceId","ws-a");
      localStorage.setItem("mt3:onboarding_done","1");
      localStorage.setItem("zentero:seen-version",v);
    },pkg.version);
    await context.route("**/*",route=>{
      const url = new URL(route.request().url());
      if (url.origin!==origin) return route.abort();
      return url.pathname==="/src/supabase.js" ? route.fulfill({contentType:"application/javascript",body:data}) : route.continue();
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror",err=>errors.push(err.message));
    page.setDefaultTimeout(10000);
    await page.goto(origin+"/#dashboard",{waitUntil:"domcontentloaded",timeout:60000});
    const hub=page.locator(".advice-hub");
    const nav=(label)=>hub.locator(".ah-nav").getByRole("button",{name:label}).click();
    const shot=async label=>{
      await hub.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
      await hub.screenshot({path:dir+"/"+label+width+".png",animations:"disabled"});
      assert(await hub.evaluate(el=>el.scrollWidth<=el.clientWidth+1),label+" overflow");
    };
    await hub.waitFor({timeout:30000});
    if (width!==320) {
      await hub.locator(".ah-week label").first().waitFor();
      await shot("friday");
      assert.equal(await hub.locator(".ah-due").count(),2);
      assert.match(await hub.locator(".ah-due").first().innerText(),/Termín/);
      const tiles = await hub.locator(".ah-nav button").evaluateAll(buttons => buttons.map(button => {
        const {left, top, right, bottom} = button.getBoundingClientRect();
        const {borderWidth, borderColor} = getComputedStyle(button);
        return {left, top, right, bottom, borderWidth, borderColor};
      }));
      assert.equal(tiles.length, 3);
      assert.ok(tiles.every(tile => tile.borderWidth === "1px"));
      assert.notEqual(tiles[2].borderColor, tiles[0].borderColor);
      assert.ok(tiles[1].left - tiles[0].right >= 6);
      if (width === 390) assert.ok(tiles[2].left - tiles[1].right >= 6);
      const labels=hub.locator(".ah-week label");
      assert.equal(await labels.count(),2);
      await labels.filter({hasText:"Podklady k tisku"}).click();
      await hub.getByText("Uložit do Plánu · 1").click();
      await hub.getByText("Vrátit",{exact:true}).click();
      await hub.getByText("Vrátit",{exact:true}).waitFor({state:"detached"});
      assert(await page.evaluate(()=>!JSON.parse(localStorage.getItem("plan-ws-a")).plan.dates.t12));
      await hub.getByRole("button",{name:"Vytížení"}).click();
      assert.equal(await hub.locator(".ah-capacity button").count(),7);
      await shot("capacity");
      await nav(/Pozornost/);
      await hub.getByText("3× odloženo").waitFor();
      assert.equal(await hub.locator(".ah-review").count(),3);
      await shot("review");
      await hub.getByText("Rozdělit na kroky").click();
      await page.getByLabel("Název podúkolu",{exact:true}).waitFor();
      await page.getByRole("button",{name:"Zavřít detail úkolu"}).click();
      await hub.getByText("Připravit připomenutí").click();
      await page.getByRole("dialog",{name:"Follow-up"}).waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("button",{name:"Zavřít detail úkolu"}).click();
      await hub.getByRole("button",{name:/Skrýt do zítřka/}).first().click();
      assert.equal(await hub.locator(".ah-review").count(),2);
    } else assert.equal(await hub.locator(".ah-nav button").count(),2);
    await nav(/Dnes/);
    await shot("today");
    assert.equal(await hub.locator(".ah-focus").count(),3);
    assert.deepEqual(errors,[]);
    await context.close();
    console.log(width,"OK");
  }
} finally { await browser.close(); await server.close(); }
