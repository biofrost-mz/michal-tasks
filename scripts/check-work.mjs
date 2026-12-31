// Izolovaná kontrola návrhů Asistenta nad smyšlenými daty.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";
import { defaults, keyFor } from "../src/context/workspacePreferences.js";
import base from "./ukladani-fixture.mjs";
const fixture =
  base.replace(
    'if(k==="eq")',
    'if(k==="match")return obj=>{f.push(r=>Object.entries(obj).every(([key,v])=>r[key]===v));return c};if(k==="eq")',
  ) +
  `
db.tasks.forEach((t,i)=>Object.assign(t,{project_id:"p1",status:i===0||i===1?"doing":i===2?"done":"todo",subtasks:[],priority:null,due_date:null,recurrence:null,starred:false,updated_at:iso(i===1?-20:-1),created_at:iso(-45)}))
Object.assign(db.tasks[0],{title:"Připravit nabídku pro rekonstrukci",description:"Ověřit ceny materiálu",phases:[{id:"ph",text:"Dodavatel poslal nový ceník izolací.",date:Date.now()-40000}]})
db.tasks[1].title="Vybrat barvu fasády"
Object.assign(db.tasks[2],{title:"Připravit nabídku pro přístavbu",completed_at:iso(-7),subtasks:[{id:"s1",text:"Porovnat sazby dodavatelů",done:true}]})
Object.assign(db.notes[0],{primary_task_id:"t0",title:"Podklady k rozpočtu",content:"<ul><li>Doplnit dopravu</li></ul>"})
db.directory_entries=[{...base,id:"e",name:"Studio Delta",kind:"company",revision:1,aliases:[]}];
db.directory_links=[{workspace_id:W,entry_id:"e",task_id:"t0",directory_entries:{revision:1}}]
db.user_preferences=[{key:"assistant:"+W,user_id:user.id,workspace_id:W,revision:1,value:{learning:{enabled:true}}}]
Object.assign(db.tasks[0],{description:"Nejdřív zkontrolovat rozsah zakázky.\\nOvěřit ceny materiálu"})
Object.assign(db.tasks[3],{title:"Zkontrolovat rozsah zakázky",project_id:"p2"})
Object.assign(db.tasks[4],{title:"Odeslat nabídku klientovi",subtasks:[{id:"s2",text:"Přiložit rozpočet",done:false}]})
Object.assign(db.tasks[5],{title:"Připravit nabídku pro dílnu",status:"done",completed_at:iso(-3),subtasks:[{id:"s3",text:"Porovnat sazby dodavatelů",done:true}]})
Object.assign(db.tasks[6],{title:"Získat aktuální sazby",status:"waiting",waiting_for:"Studio Delta: Ceník"})
Object.assign(db.tasks[7],{phases:[{id:"r",text:"Odpověď · Souhlasím",date:Date.now(),reply:{action:"received"}}]})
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
    await resume
      .locator("summary")
      .filter({ hasText: "Můžeš pokračovat" })
      .click();
    await resume.getByText(/Dorazila odpověď/).waitFor();
    await resume.locator("summary").filter({ hasText: "Závazky" }).click();
    await resume.getByText(/Studio Delta: Ceník/).waitFor();
    await resume.screenshot({ path: dir + "/overview-" + width + ".png" });
    await resume
      .locator("summary")
      .filter({ hasText: "Můžeš pokračovat" })
      .click();
    await resume.locator("summary").filter({ hasText: "Závazky" }).click();
    await resume
      .locator("summary")
      .filter({ hasText: "Úklid úkolů" })
      .first()
      .click();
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
    await resume
      .locator("summary")
      .filter({ hasText: "Úklid úkolů" })
      .first()
      .click();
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
    await focus.getByRole("button", { name: /Přidat vybrané/ }).click();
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
    const undo = async () => page.locator(".fb-toast-run").last().click();
    await focus.getByText("Opakovaný postup", { exact: false }).first().click();
    await focus.getByText("Přidat celý postup").click();
    await page.waitForFunction(
      () => window.__db.tasks[0].subtasks.length === 1,
    );
    await undo();
    await page.waitForFunction(() => !window.__db.tasks[0].subtasks.length);
    await focus.getByText("Možná návaznost").click();
    await focus.getByText("Přidat návaznost").click();
    await page.getByRole("button", { name: "Propojit", exact: true }).click();
    await page.waitForFunction(
      () => window.__db.task_dependencies.length === 2,
    );
    await undo();
    await page.waitForFunction(
      () => window.__db.task_dependencies.length === 1,
    );
    await page.locator(".td-bar-icon[aria-label=Komunikace]").click();
    const pledges = page.locator(".wf-pledges");
    await pledges.locator("summary").click();
    await pledges.locator("input").fill("Poslat Petře upravenou nabídku");
    await pledges.getByText("Uložit slib").click();
    await page.waitForFunction(() =>
      window.__db.tasks[0].phases.some((p) => p.pledge),
    );
    await pledges.getByText("Slib uložen").waitFor();
    await page.screenshot({ path: dir + "/pledge-" + width + ".png" });
    await pledges.getByText("Splněno", { exact: true }).click();
    await page.waitForFunction(() =>
      window.__db.tasks[0].phases.some((p) => p.pledge?.closed),
    );
    await pledges.getByText("Vrátit").click();
    await page.waitForFunction(() =>
      window.__db.tasks[0].phases.some((p) => p.pledge && !p.pledge.closed),
    );
    await page.keyboard.press("Escape");
    await page.locator(".td-bar-done").click();
    await page.getByText(/Nesplněné sliby/).waitFor();
    await page.getByRole("button", { name: "Přesto dokončit" }).click();
    await page.waitForFunction(() => window.__db.tasks[0].status === "done");
    await focus
      .locator(".wf-route")
      .filter({ hasText: "Odeslat nabídku klientovi" })
      .waitFor();
    await undo();
    await page.waitForFunction(() => window.__db.tasks[0].status === "doing");
    await page.locator(".td-bar-done").click();
    await page.getByRole("button", { name: "Přesto dokončit" }).click();
    const handoff = focus
      .locator(".wf-route")
      .filter({ hasText: "Odeslat nabídku klientovi" });
    await handoff.waitFor();
    await handoff.click();
    await focus.getByText("Podklady z předchozí práce").click();
    await focus.getByText(/Poznámka · Podklady k rozpočtu/).waitFor();
    await page
      .locator(".td-detail")
      .screenshot({ path: dir + "/handoff-" + width + ".png" });
    assert.deepEqual(errors, []);
    console.log(width, "OK");
    await page.context().close();
  }
} finally {
  await browser.close();
  await server.close();
}
