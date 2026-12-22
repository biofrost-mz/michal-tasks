import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";
import { fixture as base } from "./task-fixture.mjs";

// AI pomocník v detailu úkolu (etapa 9). Izolovaná falešná Supabase a falešná AI.
const extra = `
window.inserts=[]; window.requests=[];
data["ws-a"].tags=[{id:"g1",name:"klient",color:"#d9480f",workspace_id:"ws-a"}];
const original=supabase.from;
supabase.from=(table)=>new Proxy(original(table),{get(target,key){if(key==="insert")return row=>{window.inserts.push({table,row:JSON.parse(JSON.stringify(row))});return {error:null,then:(r)=>r({error:null}),select:()=>({data:[].concat(row),error:null}),single:async()=>({data:row,error:null})}};return target[key]}});
supabase.functions={invoke:async(name,{body})=>{
  window.requests.push({name,body:JSON.parse(JSON.stringify(body))});
  if(window.slowAi) await new Promise(r=>setTimeout(r,window.slowAi));
  if(name==="gemini-task-optimize") return {data:{result:{optimizedTitle:"Zkontrolovat a zaplatit faktury",suggestedProject:"Web Forma",suggestedTags:["klient","Neexistuje"],timeEstimate:"30 min",subtasks:["Stáhnout faktury","Zkontrolovat částky"]},meta:{model:"Test"}}};
  const a=body.action;
  if(a==="description") return {data:{result:"Doplnit **částky** a termíny."}};
  if(a==="tags") return {data:{result:JSON.stringify(["#Klient","finance"])}};
  if(a==="priority") return {data:{error:"Limit volání AI byl vyčerpán."}};
  if(a==="subtasks") return {data:{result:JSON.stringify(["Krok A","Krok B"])}};
  return {data:null,error:null};
}};
`;
const dir = "scratch/etapa9-ai-pomocnik";
await mkdir(dir, { recursive: true });
process.env.VITE_SUPABASE_URL = "https://example.invalid";
process.env.VITE_SUPABASE_ANON_KEY = "test-anon-key";
const server = await createServer({ server: { host: "127.0.0.1", port: 0, open: false }, logLevel: "error" });
const passed = [];
const ok = (m) => { passed.push(m); console.log("✓ " + m); };
let browser;
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  const errors = [];
  for (const width of [1440, 390, 320]) {
    const touch = width < 768;
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: touch, isMobile: touch, serviceWorkers: "block", colorScheme: width === 390 ? "dark" : "light" });
    await context.addInitScript(() => localStorage.setItem("lastWorkspaceId", "ws-a"));
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/src/supabase.js") return route.fulfill({ contentType: "application/javascript", body: base + extra });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(16000);
    page.on("pageerror", (e) => errors.push(`${width}: ${e.message}`));
    await page.goto(origin + "/#tasks", { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.locator(".boot").waitFor({ state: "detached" });
    const openDetail = async (title) => {
      await page.locator(".tc-entry", { hasText: title }).first().getByText(title, { exact: true }).click();
      await page.getByRole("button", { name: "Zavřít detail úkolu" }).waitFor();
    };
    const ai = page.getByRole("region", { name: "AI pomocník" });
    const openAi = async () => { await page.getByRole("button", { name: "AI asistent", exact: true }).first().click(); await ai.waitFor(); };
    const closeDetail = async () => {
      await page.getByRole("dialog", { name: "AI asistent" }).getByRole("button", { name: "Zavřít", exact: true }).click();
      await ai.waitFor({ state: "detached" });
      await page.getByRole("button", { name: "Zavřít detail úkolu" }).click();
    };
    if (width === 320) {
      await openDetail("Zkontrolovat faktury");
      assert.equal(await page.getByRole("button", { name: "AI asistent" }).count(), 0, "pozorovatel nemá AI pomocníka");
      ok("320 (pozorovatel): AI pomocník se nezobrazí");
      await context.close();
      continue;
    }
    await openDetail("Zkontrolovat faktury");
    await openAi();
    assert.equal(await ai.getByText(/[✨🤖◌]/u).count(), 0, "bez emoji");
    await ai.getByRole("button", { name: "Vylepšit úkol" }).click();
    await ai.getByText("Zkontrolovat a zaplatit faktury").waitFor();
    await ai.getByText("neexistující se přeskočí").waitFor();
    const req = await page.evaluate(() => window.requests.at(-1));
    assert.equal(req.name, "gemini-task-optimize");
    await ai.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${dir}/${width}-navrh.png` });
    await page.evaluate(() => { window.writes.length = 0; });
    await ai.getByRole("button", { name: "Použít", exact: true }).click();
    await page.waitForFunction(() => window.writes.some((w) => w.patch.title === "Zkontrolovat a zaplatit faktury"));
    const w = await page.evaluate(() => Object.assign({}, ...window.writes.filter((x) => x.filters.id === "t2").map((x) => x.patch)));
    assert.equal(w.project_id, "p1");
    assert.equal(w.estimate_minutes, 30);
    assert.ok(Array.isArray(w.subtasks) && w.subtasks.length === 2, JSON.stringify(w.subtasks));
    assert.equal(await ai.locator(".ta-proposal").count(), 0);
    ok(`${width}: Vylepšit úkol ukáže návrh, Použít zapíše název, projekt, odhad a podúkoly; neexistující štítek přeskočí`);

    await ai.getByRole("button", { name: "Štítky" }).click();
    await ai.getByText("#finance · nový").waitFor();
    await ai.getByRole("button", { name: "Použít", exact: true }).click();
    await page.waitForFunction(() => window.inserts.some((i) => i.table === "tags" && [].concat(i.row).some((r) => r.name === "finance")));
    ok(`${width}: štítky – nový štítek je označený a vznikne až po potvrzení`);

    await ai.getByRole("button", { name: "Priorita" }).click();
    await ai.getByRole("alert").waitFor();
    ok(`${width}: chyba AI se ukáže jako upozornění v sekci`);

    // Popis k úkolu, který už popis má
    await closeDetail();
    await page.getByRole("button", { name: "Zavřít detail úkolu" }).waitFor({ state: "detached" });
    await openDetail("Odeslat nabídku");
    await openAi();
    await ai.getByRole("button", { name: "Popis" }).click();
    await ai.getByRole("button", { name: "Přidat k popisu" }).waitFor();
    await ai.getByRole("button", { name: "Nahradit popis" }).waitFor();
    await page.evaluate(() => { window.writes.length = 0; });
    await ai.getByRole("button", { name: "Přidat k popisu" }).click();
    await page.waitForFunction(() => window.writes.some((x) => typeof x.patch.description === "string"));
    const d = await page.evaluate(() => window.writes.find((x) => typeof x.patch.description === "string").patch.description);
    assert.ok(d.startsWith("Připravit nabídku ke schválení.") && d.includes("Doplnit **částky**"), d);
    ok(`${width}: existující popis se nepřepíše, nabídne Přidat k popisu / Nahradit`);

    // Přepnutí úkolu během čekání na AI: návrh se k jinému úkolu nepřenese
    await page.evaluate(() => { window.slowAi = 1200; window.writes.length = 0; });
    await ai.getByRole("button", { name: "Podúkoly" }).click();
    await closeDetail();
    await openDetail("Zkontrolovat a zaplatit faktury");
    await page.waitForTimeout(1600);
    await openAi();
    assert.equal(await ai.locator(".ta-proposal").count(), 0, "návrh z jiného úkolu se nezobrazí");
    assert.equal(await page.evaluate(() => window.writes.length), 0, "nic se nezapsalo");
    await page.evaluate(() => { window.slowAi = 0; });
    ok(`${width}: přepnutí úkolu během čekání na AI návrh zahodí`);
    await context.close();
  }
  assert.deepEqual(errors, [], errors.join("\n"));
  console.log(`\nAI pomocník úkolu: ${passed.length} kontrol prošlo.`);
} finally {
  await browser?.close();
  await server.close();
}
