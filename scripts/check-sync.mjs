import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

// Stejné nastavení všude (3.0.0): dvě zařízení jednoho vymyšleného účtu a společný vymyšlený server.
const API = "https://test.invalid";
process.env.VITE_SUPABASE_URL = API;
process.env.VITE_SUPABASE_ANON_KEY = "test";
const dir = "scratch/sync";
await mkdir(dir, { recursive: true });

const WS = "a0000000-0000-4000-8000-00000000000a";
const user = { id: "10000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated", email: "test@example.invalid", user_metadata: { display_name: "Jan Šíma" } };
const session = { access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user };
const row = (id, extra) => ({ id, workspace_id: WS, created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z", ...extra });
const db = {
  workspace_members: [{ workspace_id: WS, user_id: user.id, role: "owner", joined_at: "2026-01-01", workspaces: { id: WS, name: "Studio Forma", created_at: "2026-01-01", created_by: user.id, identity: null } }],
  user_profiles: [{ id: user.id, email: user.email, display_name: "Jan Šíma", onboarded_at: "2026-01-01" }],
  directory_entries: [row("c1", {kind:"company",name:"Studio Forma",color:"#7552cf",icon:"code",revision:"r1",aliases:[]})],
  directory_links: [row("l1",{entry_id:"c1",task_id:"t1",directory_entries:{revision:"r1"}})],
  projects: [row("p1", { name: "Web Forma", status: "active", position: 0 })],
  tasks: [row("t1", { title: "Připravit nabídku", status: "todo", project_id: "p1", position: 0 }), row("t2", { title: "Zkontrolovat faktury", status: "todo", position: 1 })],
};
const prefs = new Map();
let migrated = true;
let prefCalls = 0;
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };

function userPreferences(request, url) {
  prefCalls += 1;
  if (!migrated) return [404, { code: "PGRST205", message: "Could not find the table" }];
  if (request.method() === "GET") return [200, [...prefs.values()]];
  const body = request.postDataJSON();
  if (request.method() === "POST") {
    if (prefs.has(body.key)) return [409, { code: "23505", message: "duplicate key" }];
    prefs.set(body.key, body);
    return [201, [{ revision: body.revision }]];
  }
  const eq = (name) => url.searchParams.get(name)?.replace(/^eq\./, "");
  const current = prefs.get(eq("key"));
  if (!current || current.revision !== eq("revision")) return [200, []];
  prefs.set(current.key, { ...current, ...body });
  return [200, [{ revision: body.revision }]];
}
async function api(route) {
  const request = route.request(), url = new URL(request.url());
  const send = (status, body) => route.fulfill({ status, headers: cors, contentType: "application/json", body: JSON.stringify(body) });
  if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
  if (url.pathname.startsWith("/auth/v1/")) return send(200, url.pathname.endsWith("/user") ? user : session);
  if (!url.pathname.startsWith("/rest/v1/")) return send(404, {});
  const table = url.pathname.split("/").pop();
  const single = (request.headers().accept || "").includes("vnd.pgrst.object");
  if (table === "projects" && request.method() === "PATCH") {
    assert.equal(url.searchParams.get("workspace_id"), "eq." + WS);
    assert.equal(url.searchParams.get("id"), "eq.p1");
    Object.assign(db.projects[0],request.postDataJSON());
    return send(200, db.projects[0]);
  }
  if (table === "user_preferences") {
    const [status, body] = userPreferences(request, url);
    return send(status, single && Array.isArray(body) ? body[0] ?? null : body);
  }
  if (url.pathname.includes("/rpc/")) return send(200, false);
  const rows = request.method() === "GET" ? db[table] || [] : [];
  return send(200, single ? rows[0] ?? null : rows);
}

const passed = [];
const ok = (name) => { passed.push(name); console.log("✓ " + name); };
const server = await createServer({ server: { host: "127.0.0.1", port: 0, open: false }, logLevel: "error" });
let browser;
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  const errors = [];
  const device = async (viewport, local = {}) => {
    const phone = viewport.width < 768;
    const context = await browser.newContext({ viewport, isMobile: phone, hasTouch: phone, colorScheme: "light", serviceWorkers: "block" });
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin === API) return api(route);
      return url.origin === origin ? route.continue() : route.abort();
    });
    await context.addInitScript(([s, data]) => {
      if (localStorage.getItem("test-ready")) return;
      localStorage.setItem("test-ready", "1");
      localStorage.setItem("sb-test-auth-token", JSON.stringify(s));
      localStorage.setItem("zentero:seen-version", "99.0.0");
      localStorage.setItem("mt3:onboarding_done", "1");
      for (const [k, v] of Object.entries(data)) localStorage.setItem(k, JSON.stringify(v));
    }, [session, local]);
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.on("pageerror", (e) => errors.push(e.message));
    return page;
  };
  const open = async (page) => {
    await page.goto(origin + "/#tasks");
    await page.locator(".boot").waitFor({ state: "detached" });
    await page.getByText("Připravit nabídku").first().waitFor();
  };
  const until = async (test, label) => {
    for (let i = 0; i < 60; i += 1) { if (await test()) return; await new Promise((r) => setTimeout(r, 200)); }
    throw new Error(label);
  };
  // Návrat do aplikace: stejná událost jako po odemknutí telefonu.
  const comeBack = (page) => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  const local = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  const quick = `zentero.quick.v1:${user.id}:${WS}`, notes = `zentero.notes.v1:${user.id}:${WS}`;

  const tagsKey = "zentero.tags.v1:" + user.id + ":" + WS;
  const phone = await device({ width: 393, height: 852 }, {
    "mt3:settings": { themeMode: "dark", density: "comfortable" },
    [quick]: { favorites: [{ text: "Koupit mléko", tags: [] }], packs: [], rightSwipe: "menu" },
    [tagsKey]: {meta:{tag1:{icon:"code"}}},
    [notes]: { covers:{n1:{icon:"brief",color:2}}, titlePosition: "below", versions: { n1: [{ html: "soukromá verze" }] }, recent: ["n1"] },
  });
  await open(phone);
  await until(() => ["ui", `quick:${WS}`, `notes:${WS}`].every((k) => prefs.has(k)), "telefon nastavení neodeslal");
  assert(!JSON.stringify([...prefs.values()]).includes("soukromá verze"));
  ok("telefon odešle dosavadní nastavení, historie verzí poznámek v něm zůstane");

  const mac = await device({ width: 1440, height: 900 });
  await open(mac);
  await mac.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  await until(async () => (await local(mac, quick))?.rightSwipe === "menu", "počítač nedostal zkratky");
  assert.equal((await local(mac, notes)).titlePosition, "below");
  assert.equal((await local(mac, notes)).covers.n1.icon, "brief");
  assert.equal((await local(mac, tagsKey)).meta.tag1.icon, "code");
  ok("nový počítač převezme vzhled, zkratky i volby Poznámek bez obnovení stránky");

  // Oblíbený projekt přidaný na počítači se na telefonu ukáže na otevřené obrazovce Projekty.
  await phone.goto(origin + "/#projects");
  const star = (page) => page.getByRole("button", { name: "Oblíbené · Web Forma", exact: true });
  await star(phone).waitFor();
  const label = await star(phone).getAttribute("aria-label");
  await mac.getByRole("button", { name: "Tabulka", exact: true }).click();
  await mac.goto(origin + "/#projects");
  await star(mac).click();
  await comeBack(mac);
  await until(() => prefs.get(`projects:${WS}`)?.value.p1 === true, "oblíbený projekt se neodeslal");
  await comeBack(phone);
  await until(async () => (await star(phone).getAttribute("aria-label")) !== label || (await star(phone).getAttribute("aria-pressed")) === "true", "telefon neukázal oblíbený projekt");
  const tasksKey = "zentero:tasks:" + JSON.stringify([user.id, WS]);
  assert.equal((await local(mac, tasksKey)).view, "table");
  assert.equal(prefs.get(`tasks:${WS}`)?.value.view, undefined);
  assert.notEqual((await local(phone, tasksKey))?.view, "table");
  ok("oblíbený projekt z počítače se na telefonu ukáže hned, tabulka zůstane jen na počítači");

  // Obě zařízení změní jinou část téhož nastavení, než se potkají.
  await phone.evaluate(([k]) => { const v = JSON.parse(localStorage.getItem(k)); v.favorites.push({ text: "Zavolat účetní", tags: [] }); localStorage.setItem(k, JSON.stringify(v)); }, [quick]);
  await mac.evaluate(([k]) => { const v = JSON.parse(localStorage.getItem(k)); v.rightSwipe = "tomorrow"; localStorage.setItem(k, JSON.stringify(v)); }, [quick]);
  await comeBack(mac);
  await until(() => prefs.get(`quick:${WS}`).value.rightSwipe === "tomorrow", "změna z počítače se neodeslala");
  await comeBack(phone);
  await until(() => prefs.get(`quick:${WS}`).value.favorites.length === 2, "změna z telefonu se neodeslala");
  assert.equal(prefs.get(`quick:${WS}`).value.rightSwipe, "tomorrow");
  assert.equal((await local(phone, quick)).rightSwipe, "tomorrow");
  assert.deepEqual((await local(phone, notes)).recent, ["n1"]);
  ok("souběžné změny různých voleb přežijí obě");
  await phone.screenshot({ path: `${dir}/telefon.png` });
  await mac.screenshot({ path: `${dir}/pocitac.png` });

  await mac.getByRole("button", {name:"Upravit · Web Forma"}).click();
  const png = await mac.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 120;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#6633dd";
    ctx.fillRect(0,0,120,120);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 84px sans-serif";
    ctx.fillText("F",34,90);
    return canvas.toDataURL().split(",")[1];
  });
  const modal = mac.getByRole("dialog");
  await modal.locator(".zt-icon-upload input").setInputFiles({name:"logo.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")});
  await modal.getByText("Změnit obrázek").waitFor();
  await modal.getByRole("button",{name:"Uložit",exact:true}).click();
  await until(() => db.projects[0].icon?.startsWith("data:image/"),"logo se neuložilo");
  await phone.evaluate(() => window.dispatchEvent(new Event("online")));
  const checkLogo = async locator => {
    await locator.waitFor();
    assert.equal(await locator.getAttribute("src"), db.projects[0].icon);
    assert(await locator.evaluate(async img => {await img.decode(); return img.naturalWidth <= 96;}));
  };
  await checkLogo(phone.locator(".pj-card .zt-thumbnail").first());
  await phone.locator(".pj-title").filter({hasText:"Web Forma"}).tap();
  await checkLogo(phone.locator(".pj-hero .zt-thumbnail"));
  await phone.screenshot({path:dir+"/logo-project.png"});
  await phone.locator(".dir-links button").filter({hasText:"Studio Forma"}).scrollIntoViewIfNeeded();
  await phone.screenshot({path:dir+"/contacts-project.png", animations:"disabled"});
  await phone.locator(".dir-links button").filter({hasText:"Studio Forma"}).tap();
  await checkLogo(phone.locator(".dir-projects .zt-thumbnail").first());
  await phone.locator(".dir-row").filter({hasText:"Připravit nabídku"}).tap();
  await checkLogo(phone.locator(".td-nav-project .zt-thumbnail").first());
  await phone.locator(".td-overlay .dir-links .lucide-code-xml").waitFor();
  await phone.screenshot({path:dir+"/logo-task.png", animations:"disabled"});
  ok("logo z počítače se načetlo po připojení mobilu v projektu, adresáři i úkolu");
  await mac.context().close();
  await phone.context().close();
  migrated = false;
  prefCalls = 0;
  const before = { themeMode: "light", density: "compact" };
  const old = await device({ width: 393, height: 852 }, { "mt3:settings": before });
  await open(old);
  await until(() => prefCalls > 0, "synchronizace se nezkusila");
  await old.waitForTimeout(500);
  const calls = prefCalls;
  await comeBack(old);
  await old.waitForTimeout(500);
  assert.equal(prefCalls, calls);
  assert.deepEqual(await local(old, "mt3:settings"), before);
  assert.equal(await old.getByRole("alert").count(), 0);
  ok("bez tabulky v databázi se synchronizace tiše vypne a nastavení zůstane");
  assert.deepEqual(errors, []);
  assert.equal(passed.length, 6);
} finally {
  await browser?.close();
  await server.close();
}
