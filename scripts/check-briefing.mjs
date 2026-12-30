// Izolovaná kontrola návrhů Asistenta nad smyšlenými daty.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";
import { defaults, keyFor } from "../src/context/workspacePreferences.js";
import base from "./ukladani-fixture.mjs";
const fixture =
  base +
  `
const today337=new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Prague"});
db.personal_work_plans=[{plan:{dates:Object.fromEntries([0,1,2,3,4].map(i=>["t"+i,{date:today337}]))}}];
db.tasks.forEach((t,i)=>Object.assign(t,{
 status:i===3?"waiting":"todo",due_date:i===0?today337:null,priority:i===4?"low":"medium",
 title:["Odeslat cenovou nabídku","Schválit podobu webu","Připravit předání","Podklady od studia","Roztřídit starší fotografie","Rozpočet rekonstrukce","Objednat výrobu","Překontrolovat smlouvu"][i],
 project_id:i===5?"p3":"p1",updated_at:iso(i===5?-20:-2),created_at:iso(-40),starred:false
}));
db.tasks[3].waiting_for="Studio Delta";
db.tasks[3].waiting_context={summary:"Studio Delta",checkOn:today337};
db.tasks[3].phases=[{id:"ph",text:"Studio přislíbilo podklady.",reply:{},date:Date.now()-40000}];
db.task_dependencies=[{workspace_id:W,task_id:"t2",prerequisite_id:"t1"}];
db.tasks[6].due_date=today337;
db.task_dependencies.push({workspace_id:W,task_id:"t6",prerequisite_id:"t1"});
db.tasks[7].updated_at=iso(-0.1);
if(location.search.includes("learn")){
 db.personal_work_plans=[{plan:{dates:{}}}];
 db.tasks.forEach((t,i)=>Object.assign(t,{status:i<4?"todo":"done",due_date:null,priority:"medium",estimate_minutes:null,completed_at:i<4?null:iso(-i)}));
 db.task_dependencies=[{workspace_id:W,task_id:"t3",prerequisite_id:"t4"}];
 if(location.search.includes("outside")){
   db.task_dependencies=[];
   db.tasks.forEach((t,i)=>Object.assign(t,{created_by:user.id,status:i<3?"doing":i===3?"todo":"done",priority:i===3?"high":"medium"}));
 }
 db.user_preferences=[{key:"assistant:"+W,user_id:user.id,workspace_id:W,revision:1,value:{learning:{enabled:true,accepted:[]},signalChoices:[4,6,7].map(i=>({kind:"ready",ids:["t"+i],day:iso(-i).slice(0,10),accepted:true}))}}];
 if(location.search.includes("report")){
 const rows=Array.from({length:28},(_,i)=>({id:"t"+(i%8),kind:i%2?"todo":"ready",source:"dashboard",project:"p1",at:Date.now()-(i+1.5)*86400000,open:i<12||i%4===0,later:i===15,hide:i===19}));
 db.user_preferences.push({key:"feedback:"+W,user_id:user.id,workspace_id:W,revision:"test",value:{rows}});
 }
}
`;
const dir = "scratch/briefing";
await mkdir(dir, { recursive: true });
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, open: false },
  logLevel: "error",
  plugins: [
    {
      name: "fixture",
      enforce: "pre",
      load(id) {
        if (id.split("?")[0].endsWith("/src/supabase.js")) return fixture;
      },
    },
  ],
});
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
});

const errors = [];

async function open(hash, { width = 390, theme = "light" } = {}) {
  const phone = width < 768;
  const context = await browser.newContext({
    viewport: {
      width,
      height: hash.includes("report")
        ? 1280
        : phone
          ? hash.includes("learn")
            ? 1040
            : 844
          : 900,
    },
    colorScheme: theme,
    isMobile: phone,
    hasTouch: phone,
    serviceWorkers: "block",
  });
  await context.addInitScript((mode) => {
    localStorage.setItem(
      "zentero:overview:v1:" + JSON.stringify(["local-test", "ws-a"]),
      String(Date.now() - 86400000),
    );
    localStorage.setItem("lastWorkspaceId", "ws-a");
    localStorage.setItem("mt3:onboarding_done", "1");
    localStorage.setItem("mt3:settings", JSON.stringify({ themeMode: mode }));
  }, theme);
  await context.addInitScript(
    ({ key, value }) => localStorage.setItem(key, JSON.stringify(value)),
    {
      key: keyFor("local-test", "ws-a"),
      value: { ...defaults, ai: { ...defaults.ai, proactive: true } },
    },
  );
  await context.route("**/*", (r) =>
    new URL(r.request().url()).origin === origin ? r.continue() : r.abort(),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(40_000);

  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${origin}/${hash}`);
  await page.locator(".boot").waitFor({ state: "detached", timeout: 40_000 });
  return page;
}

try {
  for (const width of [390, 320, 1440]) {
    const page = await open("#dashboard", {
      width,
      theme: width === 320 ? "dark" : "light",
    });
    const panel = page.locator(".advice-hub");
    await panel
      .locator(".ah-nav")
      .getByRole("button", { name: /Dnes/ })
      .click();
    await panel.locator('[data-type="later"]').waitFor();
    await panel.evaluate((e) => e.scrollIntoView({ block: "center" }));
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await panel.locator(".zb-pick").count(), 3);
    assert.match(
      await panel.locator(".zb-pick").first().innerText(),
      /Odeslat cenovou nabídku/,
    );
    assert.match(await panel.innerText(), /Odblokuje 2 úkoly/);
    const positions = await panel
      .locator(".zb-icon")
      .evaluateAll((nodes) => nodes.map((e) => e.getBoundingClientRect().left));
    assert(Math.max(...positions) - Math.min(...positions) < 2);

    await panel.screenshot({ path: dir + "/today-" + width + ".png" });
    console.log(width, "OK");
    assert(await panel.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    for (const kind of ["changes", "stalled", "later"]) {
      const section = panel.locator('[data-type="' + kind + '"]');
      await section.locator("summary").click();
      assert((await section.locator(".zb-link").count()) > 0);
    }
    await panel.locator(".zb-move").first().click();
    await page
      .getByText("Vrátit do zásobníku", { exact: true })
      .first()
      .waitFor();
    await page.reload();
    await panel
      .locator(".ah-nav")
      .getByRole("button", { name: /Dnes/ })
      .click();
    await panel.locator(".zb-pick[data-wait=true] .zb-link").click();
    await page.locator(".zc-mail").first().waitFor({ timeout: 8000 });
    assert.deepEqual(errors, []);
    await page.context().close();
    const learned = await open("?learn#dashboard", {
      width,
      theme: width === 320 ? "dark" : "light",
    });
    const hub = learned.locator(".advice-hub");
    await hub.locator(".ah-nav").getByRole("button", { name: /Dnes/ }).click();
    const first = hub.locator(".zb-pick strong").first();
    await hub.locator(".zb-personal summary").click({ timeout: 8000 });
    assert.equal(await first.innerText(), "Podklady od studia");
    await hub.evaluate((e) => e.scrollIntoView({ block: "center" }));
    await learned.evaluate(() => document.fonts.ready);
    await learned.mouse.move(0, 0);
    await hub.screenshot({ path: dir + "/learning-" + width + ".png" });
    assert(await hub.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    await hub.locator(".zb-personal button").click();
    assert.equal(await first.innerText(), "Odeslat cenovou nabídku");
    await hub.locator(".zb-personal button").click();
    assert.equal(await first.innerText(), "Podklady od studia");
    await learned.evaluate(() => {
      window.__db.user_preferences[0].value.learning.enabled = false;
      window.dispatchEvent(
        new CustomEvent("zentero:learning", {
          detail: { user: "local-test", space: "ws-a" },
        }),
      );
    });
    await hub
      .locator(".zb-personal")
      .waitFor({ state: "detached", timeout: 5000 });
    assert.equal(await first.innerText(), "Odeslat cenovou nabídku");
    assert.deepEqual(errors, []);
    console.log("Learning", width, "OK");
    await learned.context().close();
    const outside = await open("?learn-outside#dashboard", {
      width,
      theme: width === 320 ? "dark" : "light",
    });
    const dashboard = outside.locator(".advice-hub");
    await dashboard
      .locator(".ah-nav")
      .getByRole("button", { name: /Dnes/ })
      .click();
    await dashboard
      .getByText("Priorita mimo Plán", { exact: true })
      .click({ timeout: 10000 });
    assert.equal(await dashboard.locator(".zb-pick").count(), 3);
    const option = dashboard.locator(".zb-personal button");
    assert.match(await option.innerText(), /Podklady od studia/);
    await dashboard.evaluate((e) => e.scrollIntoView({ block: "center" }));
    await outside.mouse.move(0, 0);
    await dashboard.screenshot({ path: dir + "/outside-" + width + ".png" });
    assert(await dashboard.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    await option.click();
    await outside
      .getByRole("button", { name: "Komunikace", exact: true })
      .first()
      .waitFor({ timeout: 8000 });
    assert.deepEqual(errors, []);
    console.log("Outside", width, "OK");
    await outside.context().close();
    const test = await open("?learn-report#workspace-settings", {
      width,
      theme: width === 320 ? "dark" : "light",
    });
    test.setDefaultTimeout(9000);
    await test.locator(".ws-tab").filter({ hasText: "Aplikace" }).click();
    const card = test.locator(".feedback-settings");
    await card.locator(".rf-grid").waitFor();
    await card.locator("summary").first().click();
    assert.equal(
      await card.locator(".rf-grid strong").first().innerText(),
      "28",
    );
    assert(await card.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    await card.evaluate((e) => e.scrollIntoView({ block: "center" }));
    await card.screenshot({ path: dir + "/feedback-" + width + ".png" });
    await card.getByRole("switch").click();
    await test.waitForFunction(
      () => window.__db.user_preferences[0].value.learning.enabled === false,
    );
    await card.getByText("Vymazat zpětnou vazbu").click();
    await test
      .getByRole("button", { name: "Smazat", exact: true })
      .last()
      .click();
    await test.waitForFunction(
      () =>
        window.__db.user_preferences.find((p) => p.key === "feedback:ws-a")
          .value.rows.length === 0,
    );
    assert.equal(
      await test.evaluate(
        () => window.__db.user_preferences[0].value.signalChoices.length,
      ),
      3,
    );
    await test.context().close();
    const observed = await open("?learn#dashboard", { width });
    observed.setDefaultTimeout(9000);
    const panel339 = observed.locator(".advice-hub");
    await panel339
      .locator(".ah-nav")
      .getByRole("button", { name: /Dnes/ })
      .click();
    await panel339.locator(".zb-personal").waitFor();
    await panel339.evaluate((e) => {
      e.scrollIntoView({ block: "center" });
      const cover = document.createElement("div");
      cover.id = "cover339";
      cover.style =
        "position:fixed;inset:0;z-index:2147483647;background:white";
      document.body.append(cover);
    });
    await observed.waitForTimeout(1450);
    assert(
      !(await observed.evaluate(() =>
        window.__db.user_preferences.some((p) => p.key === "feedback:ws-a"),
      )),
    );
    await observed.locator("#cover339").evaluate((e) => e.remove());
    await observed.waitForFunction(
      () =>
        window.__db.user_preferences.find((p) => p.key === "feedback:ws-a")
          ?.value.rows.length === 3,
    );
    await panel339.locator(".zb-hide").first().click();
    await observed.waitForFunction(() =>
      window.__db.user_preferences
        .find((p) => p.key === "feedback:ws-a")
        .value.rows.some((r) => r.hide),
    );
    await panel339.locator(".zb-pick button").first().click();
    await observed.waitForFunction(() =>
      window.__db.user_preferences
        .find((p) => p.key === "feedback:ws-a")
        .value.rows.some((r) => r.open),
    );
    assert.deepEqual(errors, []);
    console.log("Feedback", width, "OK");
    await observed.context().close();
  }
} finally {
  await browser.close();
  await server.close();
}
