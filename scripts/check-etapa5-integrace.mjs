import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";
import { fixture as base } from "./task-fixture.mjs";

// Integrační kontrola etapy 5 nad main (etapy 3, 7, 9): vstupy do detailu, filtry,
// mobilní plus, okna na 320 px a s ?nav=0, chat bez nového hashe a přepnutí prostoru
// během ukládání a čekání na AI. Izolovaná falešná Supabase, žádná živá data.
const patched = base
  .replace("const rows=()=>{", 'const rows=()=>{ if(table==="task_tags") return [{task_id:"t2",tag_id:"g1"}];')
  .replace("if(key===\"then\") return async resolve=>{", "if(key===\"then\") return async resolve=>{ if(patch&&window.slowWrite) await new Promise(r=>setTimeout(r,window.slowWrite));");
assert.notEqual(patched, base);
const extra = `
window.inserts=[]; window.requests=[];
data["ws-a"].tags=[{id:"g1",name:"Klient",color:"#d9480f",workspace_id:"ws-a"}];
data["ws-a"].tasks[0].assignee_user_id=user.id;
data["ws-b"].projects=[{id:"b1",name:"Dům",status:"active",workspace_id:"ws-b",owner:user.id}];
data["ws-a"].project_chats=[{id:"m1",role:"user",content:"Jak pokračujeme?",workspace_id:"ws-a",project_id:"p1",created_at:"2026-01-01T10:00:00Z"}];
const original=supabase.from;
supabase.from=(table)=>new Proxy(original(table),{get(target,key){if(key==="insert")return row=>{window.inserts.push({table,row:JSON.parse(JSON.stringify(row))});return {error:null,then:(r)=>r({error:null}),select:()=>({data:[row],error:null})}};return target[key]}});
supabase.functions={invoke:async(name,{body})=>{
  window.requests.push({name});
  if(window.slowAi) await new Promise(r=>setTimeout(r,window.slowAi));
  return {data:{reply:"Dokonči Odeslat nabídku.",meta:{model:"Test"}}};
}};
`;
const dir = "scratch/etapa5-integrace";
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
  const open = async ({ width, height = 900, path = "/#dashboard", touch = width < 768 }) => {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, serviceWorkers: "block" });
    await context.addInitScript(() => { localStorage.setItem("lastWorkspaceId", "ws-a"); });
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/src/supabase.js") return route.fulfill({ contentType: "application/javascript", body: patched + extra });
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(16000);
    page.on("pageerror", (e) => errors.push(`${width}${path}: ${e.message}`));
    await page.goto(origin + path, { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.locator(".boot").waitFor({ state: "detached" });
    return { context, page };
  };
  const mod = process.platform === "darwin" ? "Meta+k" : "Control+k";
  const fits = async (page, locator, what) => {
    const box = await locator.boundingBox();
    const vw = page.viewportSize().width;
    assert.ok(box && box.x >= -1 && box.x + box.width <= vw + 1, `${what} se nevejde do ${vw} px: ${JSON.stringify(box)}`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${what}: vodorovné přetečení`);
  };
  const detailBack = (page) => page.getByRole("button", { name: "Zavřít detail úkolu" });
  const search = async (page, text, option) => {
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press(mod);
    const pal = page.getByRole("dialog", { name: "Hledat a příkazy" });
    await pal.waitFor();
    await pal.getByRole("combobox", { name: "Hledat" }).fill(text);
    await pal.getByRole("option", { name: option }).first().click();
  };

  // ── Desktop 1440, vlastník ws-a ───────────────────────────────────────────
  {
    const { context, page } = await open({ width: 1440 });
    const hash0 = await page.evaluate(() => location.hash);
    await search(page, "faktur", /Zkontrolovat faktury/);
    await detailBack(page).waitFor();
    await page.getByText("Zkontrolovat faktury").first().waitFor();
    assert.equal(await page.evaluate(() => location.hash), hash0, "detail nemění hash");
    await detailBack(page).click();
    await detailBack(page).waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => location.hash), hash0);
    ok("1440: detail z hledání se otevře přes setTaskDetail a Zpět vrátí na původní stránku");

    await page.getByRole("button", { name: /^Upozornění/ }).first().click();
    const peek = page.getByRole("dialog", { name: "Upozornění" });
    await peek.locator(".zn-peek-main", { hasText: "Odeslat nabídku" }).click();
    await detailBack(page).waitFor();
    await detailBack(page).click();
    await detailBack(page).waitFor({ state: "detached" });
    assert.equal(await page.evaluate(() => location.hash), hash0);
    ok("1440: detail z upozornění a návrat");

    await search(page, "Klient", /Klient/);
    await page.locator(".tc-entry").first().waitFor();
    await page.locator('[data-task="t2"]').first().waitFor();
    assert.equal(await page.locator('[data-task="t1"]').count(), 0, "filtr štítku z hledání");
    await page.getByRole("button", { name: /^Filtry/ }).click();
    const fd = page.getByRole("dialog", { name: "Filtry a zobrazení" });
    const pick = async (label, value) => {
      await fd.getByText(label, { exact: true }).locator("xpath=ancestor::label[1]|following::*[@role='combobox'][1]").first().waitFor().catch(() => {});
      const combo = fd.getByRole("combobox", { name: label });
      await (await combo.count() ? combo : fd.locator(".zt-field", { hasText: label }).getByRole("combobox")).first().click();
      await page.getByRole("option", { name: value, exact: true }).click();
    };
    await pick("Štítek", "Všechny");
    await pick("Řešitel", "Jan Šíma");
    await page.keyboard.press("Escape");
    await page.locator('[data-task="t1"]').first().waitFor();
    assert.equal(await page.locator('[data-task="t2"]').count(), 0, "filtr osoby");
    await page.getByRole("button", { name: /^Filtry/ }).click();
    await pick("Řešitel", "Nepřiřazeno");
    await page.keyboard.press("Escape");
    await page.locator('[data-task="t2"]').first().waitFor();
    assert.equal(await page.locator('[data-task="t1"]').count(), 0);
    ok("1440: filtr štítku z hledání a filtr osoby (Jan Šíma / Nepřiřazeno) na nové stránce Úkoly");

    await page.getByRole("button", { name: /^Filtry/ }).click();
    await pick("Řešitel", "Všichni");
    await page.keyboard.press("Escape");
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press("Shift+?");
    const sh = page.getByRole("dialog", { name: "Klávesové zkratky" });
    await sh.waitFor();
    await page.keyboard.press("Escape");
    await sh.waitFor({ state: "detached" });
    ok("1440: zkratky na stránce Úkoly otevřou nápovědu a Escape ji zavře");

    // Přepnutí prostoru během pomalého zápisu
    await page.evaluate(() => { window.slowWrite = 1500; window.writes.length = 0; });
    const row = page.locator('[data-task="t2"]').first();
    await row.getByRole("combobox").click();
    await page.getByRole("option", { name: "Rozpracováno" }).click();
    await page.getByRole("button", { name: /Studio Forma/ }).first().click();
    await page.getByRole("dialog", { name: "Pracovní prostory" }).getByRole("button", { name: /Domácnost/ }).click();
    await page.getByRole("button", { name: /Domácnost/ }).first().waitFor();
    await page.waitForFunction(() => window.writes.some((w) => w.patch.status === "doing"));
    await page.waitForTimeout(1800);
    const writes = await page.evaluate(() => window.writes.map((w) => ({ table: w.table, ws: w.filters.workspace_id, id: w.filters.id })));
    assert.ok(writes.every((w) => w.ws === "ws-a"), `zápis po přepnutí míří do ws-a: ${JSON.stringify(writes)}`);
    await page.locator('[data-task="t9"]').first().waitFor();
    assert.equal(await page.locator('[data-task="t2"]').count(), 0, "úkol z ws-a se v ws-b neobjeví");
    ok("1440: přepnutí prostoru během ukládání zapíše jen do původního prostoru, druhý zůstane čistý");

    // Zpět do ws-a, projekt a AI chat
    await page.evaluate(() => { window.slowWrite = 0; });
    await page.getByRole("button", { name: /Domácnost/ }).first().click();
    await page.getByRole("dialog", { name: "Pracovní prostory" }).getByRole("button", { name: /Studio Forma/ }).click();
    await page.goto(origin + "/#projects");
    await page.locator(".boot").waitFor({ state: "detached" });
    const root = page.locator(".pj-page");
    await root.getByRole("button", { name: "Web Forma", exact: true }).first().click();
    const hashProject = await page.evaluate(() => location.hash);
    await root.getByRole("button", { name: "AI chat", exact: true }).first().click();
    await root.locator(".pc-question").first().waitFor();
    assert.equal(await page.evaluate(() => location.hash), hashProject, "chat je záložka bez nového hashe");
    ok(`1440: AI chat je záložka projektu bez nového hashe (${hashProject})`);

    await root.getByRole("button", { name: "Nový chat", exact: true }).first().click();
    await root.locator("textarea").fill("Co dál?");
    await page.evaluate(() => { window.slowAi = 1500; window.inserts.length = 0; });
    await root.getByRole("button", { name: "Odeslat dotaz", exact: true }).click();
    await page.waitForFunction(() => window.requests.length > 0);
    await page.getByRole("button", { name: /Studio Forma/ }).first().click();
    await page.getByRole("dialog", { name: "Pracovní prostory" }).getByRole("button", { name: /Domácnost/ }).click();
    await page.getByRole("button", { name: /Domácnost/ }).first().waitFor();
    await page.waitForTimeout(2200);
    const chats = await page.evaluate(() => window.inserts.filter((i) => i.table === "project_chats").flatMap((i) => [].concat(i.row)));
    assert.ok(chats.every((r) => r.workspace_id === "ws-a"), `chat nezapíše do druhého prostoru: ${JSON.stringify(chats)}`);
    await page.screenshot({ path: `${dir}/1440-po-prepnuti.png` });
    ok(`1440: přepnutí prostoru během čekání na AI nezapíše nic do druhého prostoru (${chats.length} řádků do ws-a)`);
    await context.close();
  }

  // ── Mobil 390: plus v liště a detail z hledání ────────────────────────────
  {
    const { context, page } = await open({ width: 390, height: 844, path: "/#tasks" });
    await page.locator(".tc-entry").first().waitFor();
    await page.getByRole("navigation", { name: "Rychlá navigace" }).getByRole("button", { name: "Přidat úkol" }).click();
    const modal = page.locator(".nt-root .zt-dialog");
    await modal.waitFor();
    await fits(page, modal, "okno nového úkolu");
    await modal.locator('input[name="task-title"]').fill("Z mobilu");
    await modal.locator('input[name="task-title"]').press("Enter");
    await page.locator(".tc-entry", { hasText: "Z mobilu" }).first().waitFor();
    const ins = await page.evaluate(() => window.inserts.filter((i) => i.table === "tasks").flatMap((i) => [].concat(i.row)));
    assert.ok(ins.some((r) => r.title === "Z mobilu" && r.workspace_id === "ws-a"), `insert úkolu ${JSON.stringify(ins)}`);
    await page.screenshot({ path: `${dir}/390-plus.png` });
    ok("390: plus v mobilní liště na stránce Úkoly založí úkol v aktivním prostoru");
    await search(page, "faktur", /Zkontrolovat faktury/);
    await detailBack(page).waitFor();
    await fits(page, page.getByRole("button", { name: "Zavřít detail úkolu" }), "detail");
    await detailBack(page).click();
    await page.locator(".tc-entry").first().waitFor();
    ok("390: detail z hledání a návrat na Úkoly");
    await context.close();
  }

  // ── 320 px (pozorovatel ws-a): okna se vejdou, bez zápisu ─────────────────
  {
    const { context, page } = await open({ width: 320, height: 700, path: "/#tasks" });
    await page.locator(".tc-entry").first().waitFor();
    assert.equal(await page.locator(".zs-dock-plus").count(), 0, "pozorovatel nemá plus");
    await page.getByRole("button", { name: /^Filtry/ }).click();
    const fd = page.getByRole("dialog", { name: "Filtry a zobrazení" });
    await fd.waitFor();
    await fits(page, fd, "filtry");
    await page.keyboard.press("Escape");
    await fd.waitFor({ state: "detached" });
    await page.keyboard.press("Shift+?");
    const sh = page.getByRole("dialog", { name: "Klávesové zkratky" });
    await sh.waitFor();
    await fits(page, sh, "zkratky");
    await page.keyboard.press("Escape");
    await search(page, "faktur", /Zkontrolovat faktury/);
    await detailBack(page).waitFor();
    await fits(page, page.getByRole("button", { name: "Zavřít detail úkolu" }), "detail");
    await page.screenshot({ path: `${dir}/320-detail.png` });
    ok("320: filtry, zkratky a detail se vejdou; pozorovatel nemá plus");
    await context.close();
  }

  // ── Desktop s ?nav=0 (záložní navigace) ───────────────────────────────────
  {
    const { context, page } = await open({ width: 1440, path: "/?nav=0#tasks" });
    await page.locator(".tc-entry").first().waitFor();
    // Záložní navigace nemá Cmd+K (jen nový obal), hledání otevře pole v horní liště.
    await page.locator(".tb-search").click();
    const input = page.getByPlaceholder("Hledat úkoly, projekty, tagy, poznámky…");
    await input.fill("faktur");
    await page.keyboard.press("Enter");
    await detailBack(page).waitFor();
    await detailBack(page).click();
    await detailBack(page).waitFor({ state: "detached" });
    await page.keyboard.press("Shift+?");
    const sh = page.getByRole("dialog", { name: "Klávesové zkratky" });
    await sh.waitFor();
    await fits(page, sh, "zkratky");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: /^Filtry/ }).click();
    await fits(page, page.getByRole("dialog", { name: "Filtry a zobrazení" }), "filtry");
    await page.screenshot({ path: `${dir}/1440-nav0.png` });
    ok("1440 ?nav=0: starý příkazový panel otevře detail, zkratky i filtry fungují");
    await context.close();
  }

  // ── Původní projektový chat (pilot Projektů vypnutý, tak běží v produkci) ──
  {
    const { context, page } = await open({ width: 1440, path: "/?projects=0#project-detail?id=p1" });
    await page.getByRole("button", { name: /Chat$/ }).first().click();
    const box = page.getByPlaceholder("Napiš zprávu… (Enter = odeslat)");
    await box.fill("Co dál?");
    await box.press("Enter");
    await page.getByText("Dokonči Odeslat nabídku.").first().waitFor();
    const req = await page.evaluate(() => window.requests.map((r) => r.name));
    assert.ok(req.includes("gemini-project-chat"), JSON.stringify(req));
    ok("původní projektový chat volá AI přes aiService a ukáže odpověď");
    await context.close();
  }

  // ── Projekty: archivace × koš podle role (vlastník ws-a, člen ws-b, pozorovatel ws-a na 320) ──
  for (const [label, width, ws, project, trash] of [["vlastník", 1440, "ws-a", "Web Forma", true], ["člen", 1440, "ws-b", "Dům", false], ["pozorovatel", 320, "ws-a", "Web Forma", null]]) {
    const { context, page } = await open({ width, path: "/#projects" });
    if (ws === "ws-b") {
      await page.getByRole("button", { name: /Studio Forma/ }).first().click();
      await page.getByRole("dialog", { name: "Pracovní prostory" }).getByRole("button", { name: /Domácnost/ }).click();
      await page.goto(origin + "/#projects");
      await page.locator(".boot").waitFor({ state: "detached" });
    }
    const root = page.locator(".pj-page");
    await root.getByRole("button", { name: project, exact: true }).first().click();
    const edit = root.getByRole("button", { name: "Upravit projekt" });
    if (trash === null) {
      await root.getByRole("button", { name: "AI chat", exact: true }).first().waitFor();
      assert.equal(await edit.count(), 0, "pozorovatel nemá úpravu projektu");
      ok(`${label}: projekt jen ke čtení, bez archivace i koše`);
      await context.close();
      continue;
    }
    await edit.first().click();
    const dlg = page.getByRole("dialog", { name: "Upravit projekt" });
    await dlg.waitFor();
    await dlg.getByRole("combobox").first().click();
    await page.getByRole("option", { name: "Archiv", exact: true }).waitFor();
    await page.keyboard.press("Escape");
    assert.equal(await dlg.getByRole("button", { name: "Přesunout do koše" }).count(), trash ? 1 : 0, `${label}: koš`);
    ok(`${label}: archivace ve stavu projektu, koš ${trash ? "nabídnut" : "skrytý (jen vlastník a správce)"}`);
    await context.close();
  }

  assert.deepEqual(errors, [], errors.join("\n"));
  console.log(`\nIntegrace etapy 5: ${passed.length} kontrol prošlo.`);
} finally {
  await browser?.close();
  await server.close();
}
