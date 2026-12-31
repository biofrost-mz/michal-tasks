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
db.tasks.forEach((t,i)=>Object.assign(t,{project_id:"p1",status:i===0||i===1?"doing":i===2?"done":"todo",subtasks:[],priority:null,due_date:null,recurrence:null,starred:false,updated_at:iso(i===1?-20:-1),created_at:iso(-45)}))
Object.assign(db.tasks[0],{title:"Připravit nabídku pro rekonstrukci",description:"Ověřit ceny materiálu",phases:[{id:"ph",text:"Dodavatel poslal nový ceník izolací.",date:Date.now()-40000}]})
db.tasks[1].title="Vybrat barvu fasády"
Object.assign(db.tasks[2],{title:"Připravit nabídku pro přístavbu",completed_at:iso(-7),subtasks:[{id:"s1",text:"Porovnat sazby dodavatelů",done:true}]})
Object.assign(db.notes[0],{primary_task_id:"t0",title:"Podklady k rozpočtu",content:"<ul><li>Doplnit dopravu</li></ul>"})
db.directory_entries=[{...base,id:"e",name:"Studio Delta",kind:"company",revision:1,aliases:[]}];
db.directory_links=[{workspace_id:W,entry_id:"e",task_id:"t0",directory_entries:{revision:1}}]
db.task_dependencies=[{workspace_id:W,task_id:"t4",prerequisite_id:"t0"}]
`;
const dir = "scratch/work";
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
  page.setDefaultTimeout(12000);

  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${origin}/${hash}`);
  await page.locator(".boot").waitFor({ state: "detached", timeout: 12000 });
  return page;
}

try {
  for (const width of [390, 320, 1440]) {
    const page = await open("#dashboard", {
      width,
      theme: width === 320 ? "dark" : "light",
    });

    const resume = page.locator(".wf-resume");
    await resume.locator(".wf-next").waitFor();
    await resume.locator(".wf-clean summary").first().click();
    await resume.locator(".wf-item summary").first().click();
    await page.evaluate(() => document.fonts.ready);
    await resume.evaluate((e) => e.scrollIntoView({ block: "center" }));
    await resume.screenshot({ path: dir + "/resume-" + width + ".png" });
    assert(await resume.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    await resume.getByText("Archivovat", { exact: true }).click();
    await resume.getByText("Archiv Přehledu", { exact: false }).first().click();
    await resume.locator(".wf-restore").first().click();
    await page
      .locator(".fb-toast-run")
      .last()
      .waitFor({ state: "detached", timeout: 15000 });
    await resume.locator(".wf-clean summary").first().click();
    await resume.locator(".wf-item summary").first().click();
    await resume.getByText("Do zásobníku", { exact: true }).click();
    await page.waitForFunction(() => window.__db.tasks[1].status === "todo");
    await page.locator(".fb-toast-run").last().click();
    await page.waitForFunction(() => window.__db.tasks[1].status === "doing");
    if (
      !(await resume.locator(".wf-summary strong").innerText()).includes(
        "nabídku",
      )
    )
      await resume.getByLabel("Další úkol").click();
    await resume.locator(".wf-next").click();
    const focus = page.locator(".wf-focus");
    await focus.waitFor();
    await focus
      .locator("label")
      .filter({ hasText: "Porovnat sazby dodavatelů" })
      .click();
    await page
      .locator(".td-detail")
      .screenshot({ path: dir + "/focus-" + width + ".png" });
    assert(await focus.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    {
      await focus.locator(".wf-priority button").click();
      await page.waitForFunction(() => !!window.__db.tasks[0].priority);
      await page.locator(".fb-toast-run").last().click();
      await page.waitForFunction(() => !window.__db.tasks[0].priority);
    }
    await focus.locator(".wf-primary").first().click();
    await page.waitForFunction(
      () => window.__db.tasks[0].subtasks.length === 1,
    );
    await page.locator(".fb-toast-run").last().click();
    await page.waitForFunction(
      () => window.__db.tasks[0].subtasks.length === 0,
    );
    await focus.getByText("Čekání", { exact: true }).click();
    const wait = page.locator(".td-wait-sheet");
    await wait
      .locator(".wf-hints")
      .getByText(/Studio Delta/)
      .first()
      .click();
    await wait.getByText(/Použít důvod/).click();
    await page.screenshot({ path: dir + "/wait-" + width + ".png" });
    await wait.getByText("Uložit", { exact: true }).click();
    await page.waitForFunction(
      () =>
        window.__db.tasks[0].status === "waiting" &&
        window.__db.tasks[0].waiting_context?.checkOn,
    );
    await page.locator(".fb-toast-run").last().click();
    await page.waitForFunction(() => window.__db.tasks[0].status === "doing");
    assert.deepEqual(errors, []);
    console.log(width, "OK");
    await page.context().close();
  }
} finally {
  await browser.close();
  await server.close();
}
