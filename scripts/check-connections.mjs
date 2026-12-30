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
db.user_preferences=[{user_id:user.id,workspace_id:W,key:"assistant:"+W,revision:"r1",value:{learning:{enabled:window.innerWidth!==320,accepted:[]}}}];
db.tasks[0].recurrence=null;
db.assistant_signals=[2,3].map(i=>{
 const t=db.tasks[i];
 t.status="waiting";
 t.updated_at=iso(-9);
 return {user_id:user.id,workspace_id:W,kind:"waiting",task_id:t.id,task_updated_at:t.updated_at};
});
const originalRpc=supabase.rpc;
supabase.rpc=async(name,args)=>{
 if(name==="record_task_replies"){
   for(const c of args.p_changes){
     const t=db.tasks.find(t=>t.id===c.id);
     t.status=c.action==="received"?"todo":"waiting";
     t.phases=[...c.phases,{date:Date.now(),id:args.p_batch,text:c.text,reply:{contact:args.p_contact,who:c.who,checkOn:c.checkOn}}];
     t.updated_at=iso();
   }
   return {data:args.p_changes.length,error:null};
 }
 if(name!=="save_directory_entry")return originalRpc(name,args);
 const entry=db.directory_entries[0];
 if(args.p_revision!==entry.revision)return {error:{message:"conflict"}};
 entry.revision="r2";
 db.directory_links.forEach(link=>link.directory_entries.revision=entry.revision);
 db.directory_links.push({workspace_id:W,entry_id:"c",note_id:args.p_entry.notes[0],directory_entries:{revision:"r2"}});
 return {data:entry.revision,error:null};
};
db.tasks[0].title="Připravit cenovou nabídku";
db.tasks[4].title="Odeslat cenovou nabídku";
db.tasks[4].due_date=null;
db.tasks[1].title=db.tasks[5].title="Upravit úvodní stránku";
db.tasks[5].due_date=null;
db.directory_entries=[{workspace_id:W,id:"c",kind:"company",name:"Studio Delta",revision:"r",aliases:[]}];
db.directory_links=["t0","t4","t2","t3"].map(task_id=>({workspace_id:W,task_id,entry_id:"c",directory_entries:{revision:"r"}}));
db.notes[0].title="Studio Delta a nový web";
db.workspace_relationships=["t0","t4"].flatMap(source_id=>[
{workspace_id:W,source_kind:"task",source_id,relation:"tagged",target_kind:"tag",target_id:"g1"},
{workspace_id:W,source_kind:"task",source_id,relation:"belongs_to",target_kind:"project",target_id:"p1"}
]);
db.task_tags.push({task_id:"t4",tag_id:"g1",owner:user.id});`;

const dir = "scratch/connections";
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
    localStorage.setItem("lastWorkspaceId", "ws-a");
    localStorage.setItem("mt3:onboarding_done", "1");
    localStorage.setItem("mt3:settings", JSON.stringify({ themeMode: mode }));
  }, theme);
  await context.addInitScript(({key,value})=>localStorage.setItem(key,JSON.stringify(value)),{
    key:keyFor("local-test","ws-a"),value:{...defaults,ai:{...defaults.ai,proactive:true}}
  });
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
  for (const width of [390, 1440, 320]) {
    const page = await open("#dashboard", {
      width,
      theme: width === 320 ? "dark" : "light",
    });
    await page
      .getByRole("button", { name: "Zentero Asistent", exact: true })
      .click();
    const proactive = page.locator(".za-proactive");
    await proactive.getByText("Studio Delta",{exact:true}).waitFor();
    assert.equal(await proactive.locator("section > button").count(),2);
    assert(await proactive.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    await proactive.screenshot({path:dir+"/proactive-"+width+".png"});
    await proactive.getByText(width===320?"Skrýt do změny":"Zítra",{exact:true}).click();
    await proactive.waitFor({state:"detached"});
    assert(await page.evaluate((off)=>window.__db.assistant_signals.every(s=>off?s.muted_until==="infinity":Date.parse(s.muted_until)>Date.now()),width===320));
    assert.equal(await page.evaluate(()=>window.__db.user_preferences[0].value.signalChoices),undefined);
    if (width === 320) {
      assert(!await page.evaluate(() => window.__db.user_preferences.some(p => p.key === "feedback:ws-a")));
    } else {
      await page.waitForFunction(() => window.__db.user_preferences.find(p => p.key === "feedback:ws-a")?.value.rows.filter(r => r.later).length === 2, null, {timeout: 8000});
    }
    const panel = page.locator(".zc-review");
    await panel.locator("summary").click();
    await panel.getByText("Navržené pořadí").waitFor();
    assert.equal(await panel.locator("section").count(), 4);
    assert(await panel.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
    await page.screenshot({ path: dir + "/review-" + width + ".png" });
    await panel.getByText("Uložit návaznost").click();
    await panel.getByText("Návaznost je uložená.").waitFor();
    assert.deepEqual(
      await page.evaluate(() =>
        window.__db.task_dependencies.map((x) => [
          x.task_id,
          x.prerequisite_id,
        ]),
      ),
      [["t4", "t0"]],
    );
    await panel.getByText("Propojit s poznámkou").click();
    await panel.getByText("Poznámka je u kontaktu.").waitFor();
    assert.deepEqual(
      await page.evaluate(() =>
        window.__db.directory_links.map((x) => x.task_id || x.note_id),
      ),
      ["t0", "t4", "t2", "t3", "n1"],
    );
    if (width === 1440) {
      await panel.getByText("Zobrazit podklady").click();
      await page
        .locator(".za-selection summary")
        .filter({ hasText: "Podklady · 4" })
        .waitFor();
    } else {
      await panel.getByText("Porovnat").click();
      await page
        .locator(".za-selection summary")
        .filter({ hasText: "Podklady · 2" })
        .waitFor();
    }
    assert.deepEqual(errors, []);
    await page.context().close();
    console.log(width, "OK");
  }
  for(const width of [390,1440,320]){
    const page=await open("#dashboard",{width,theme:width===320?"dark":"light"});
    await page.getByRole("button",{name:"Zentero Asistent",exact:true}).click();
    const card=page.locator(".za-intro .zc-mail");
    await card.locator(":scope > summary").click();
    await card.locator("textarea").fill("Od: Studio Delta\nMateriál na plot posílám v příloze. Podklady pro účetní dodám do pátku.");
    await card.getByText("Navrhnout změny").click();
    await card.getByText("Uložit změny · 2").waitFor();
    assert.equal(await card.locator("article").count(),2);
    assert(await card.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    await card.screenshot({path:dir+"/reply-"+width+".png"});
    await card.getByText("Uložit změny · 2").click();
    await card.getByText("Historie komunikace").waitFor();
    assert.deepEqual(await page.evaluate(()=>window.__db.tasks.slice(2,4).map(t=>t.status)),["todo","waiting"]);
    assert.equal(await page.locator(".za-proactive").count(),0);
    assert.deepEqual(errors,[]);
    await page.context().close();
    console.log("Komunikace",width,"OK");
  }
  for(const [hash,width] of [["#tags",390],["#project-detail?id=p3",1440]]) {
    const page=await open(hash,{width});
    if(hash==="#tags"){
      await page.getByRole("button",{name:"Lidé a firmy",exact:true}).first().click();
      await page.locator(".dir-row").filter({hasText:"Studio Delta"}).first().click();
    }
    const card=page.locator(".zc-mail").first();
    await card.locator(":scope > summary").click();
    await card.locator("textarea").fill("Materiál na plot posílám v příloze. Podklady pro účetní dodám do pátku.");
    await card.getByText("Navrhnout změny").click();
    await card.locator("article").first().waitFor();
    assert.equal(await card.locator("article").count(),hash==="#tags"?2:1);
    await card.locator(".zm-edit > summary").first().click();
    await card.locator(".zm-edit textarea").first().fill("Potvrzeno");
    assert(await card.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    await card.locator(".zm-edit > summary").first().click();
    await card.getByText("Potvrzeno",{exact:true}).first().waitFor();
    await card.getByText("Uložit změny",{exact:false}).click();
    await card.getByText("Historie komunikace").waitFor();
    assert.deepEqual(errors,[]);
    await page.context().close();
    console.log("Vazby",hash,"OK");
  }
  for (const accept of [true,false]) {
    const page=await open("#dashboard",{width:accept?390:1440});
    await page.getByRole("button",{name:"Zentero Asistent",exact:true}).click();
    const card=page.locator(".za-proactive");
    await card.getByText("Odmítnout",{exact:true}).waitFor();
    if(accept){
      await card.getByText("Připravit e-mail").click();
      assert.equal(await page.evaluate(()=>window.__db.user_preferences[0].value.signalChoices),undefined);
      await page.evaluate(()=>{window.__ai=()=>({data:{reply:"Testovací návrh"}})});
      await page.getByRole("button",{name:"Zeptat se AI"}).click();
    }else{
      await card.getByText("Odmítnout").click();
    }
    await page.waitForFunction(()=>window.__db.user_preferences[0].value.signalChoices?.length===1);
    const [item]=await page.evaluate(()=>window.__db.user_preferences[0].value.signalChoices);
    assert.deepEqual(item.ids,["t2","t3"]);
    assert.equal(item.accepted,accept);
    await page.getByRole("button",{name:"Paměť Asistenta"}).click();
    const stats=page.locator(".za-decisions");
    await stats.locator(":scope > summary").click();
    await stats.getByText(accept?"1 přijato · 0 odmítnuto":"0 přijato · 1 odmítnuto").waitFor();
    assert(await stats.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    assert.equal(await stats.locator(".za-signal-icon").count(),3);
    await stats.screenshot({path:dir+"/learning-"+accept+".png"});
    await stats.getByText("Zapomenout hodnocení podnětů").click();
    await page.waitForFunction(()=>window.__db.user_preferences[0].value.signalChoices.length===0);
    assert.deepEqual(errors,[]);
    await page.context().close();
    console.log("Učení",accept,"OK");
  }
} finally {
  await browser.close();
  await server.close();
}
