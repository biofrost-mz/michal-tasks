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
    viewport: { width, height: phone ? 844 : 900 },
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
  }
} finally {
  await browser.close();
  await server.close();
}
