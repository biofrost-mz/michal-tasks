import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

// Start bez internetu (2.18.0): produkční build se service workerem a vymyšlený server
// na stejném počítači. Ověřuje okamžitý start z posledního stavu, start bez připojení
// i s prošlým klíčem, doplnění čerstvých dat a smazání kopie při odhlášení.
const root = path.resolve("scratch/offline");
await rm(root, { recursive: true, force: true });
await mkdir(root, { recursive: true });
const dist = path.join(root, "dist");
const port = 4870 + Math.floor(Math.random() * 100);
const origin = `http://127.0.0.1:${port}`;
execFileSync("npx", ["vite", "build", "--outDir", dist, "--emptyOutDir", "--logLevel", "error"], {
  stdio: "inherit", env: { ...process.env, VITE_SUPABASE_URL: origin, VITE_SUPABASE_ANON_KEY: "test-anon-key" },
});

const user = { id: "u-me", aud: "authenticated", role: "authenticated", email: "test@example.invalid", user_metadata: { display_name: "Jan Šíma" } };
const session = (expiresIn) => ({ access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + expiresIn, user });
const space = { id: "ws-a", name: "Studio Forma", created_at: "2026-01-01", created_by: user.id, identity: null };
const row = (id, extra) => ({ id, workspace_id: "ws-a", created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z", ...extra });
const db = {
  workspace_members: [{ workspace_id: "ws-a", user_id: user.id, role: "owner", joined_at: "2026-01-01", workspaces: space }],
  user_profiles: [{ id: user.id, email: user.email, display_name: "Jan Šíma", onboarded_at: "2026-01-01" }],
  projects: [row("p1", { name: "Web Forma", status: "active", position: 0 })],
  tags: [row("g1", { name: "design", color: "#5ab0ff" })],
  tasks: [row("t1", { title: "Připravit nabídku", status: "todo", project_id: "p1", position: 0 })],
  quick_todos: [row("q1", { text: "Zavolat účetní", done: false })],
  notes: [row("n1", { title: "Brief webu", content: "<p>Text</p>", status: "draft" })],
};
let delay = 0;
let restCalls = 0;
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, origin);
  const json = (body, status = 200) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
  if (url.pathname.startsWith("/auth/v1/")) return url.pathname.endsWith("/token") ? json(session(3600)) : json({}, url.pathname.endsWith("/logout") ? 200 : 404);
  if (url.pathname.startsWith("/rest/v1/")) {
    restCalls += 1;
    if (delay) await new Promise((r) => setTimeout(r, delay));
    const table = url.pathname.split("/").pop();
    if (url.pathname.includes("/rpc/")) return json(false);
    if (req.method !== "GET") return json([]);
    const rows = db[table] || [];
    return json(String(req.headers.accept).includes("vnd.pgrst.object") ? rows[0] ?? null : rows);
  }
  if (/^\/(functions|storage|realtime)\//.test(url.pathname)) return json({}, 404);
  let file = path.join(dist, decodeURIComponent(url.pathname));
  try { if ((await stat(file)).isDirectory()) file = path.join(file, "index.html"); } catch { file = path.join(dist, "index.html"); }
  res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" });
  res.end(await readFile(file));
});
await new Promise((r) => server.listen(port, "127.0.0.1", r));

const passed = [];
const ok = (name) => { passed.push(name); console.log("✓ " + name); };
const KEY = "sb-127-auth-token";
const copies = (page) => page.evaluate(() => new Promise((resolve, reject) => {
  const open = indexedDB.open("zentero-start", 1);
  open.onupgradeneeded = () => open.result.createObjectStore("snapshots");
  open.onerror = () => reject(open.error);
  open.onsuccess = () => {
    const all = open.result.transaction("snapshots").objectStore("snapshots").getAll();
    all.onsuccess = () => { open.result.close(); resolve(all.result.map((s) => ({ userId: s.userId, tasks: s.data.tasks.map((t) => t.title) }))); };
  };
}));
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  const context = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await context.route((url) => url.origin !== origin, (route) => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const ready = () => page.locator(".boot").waitFor({ state: "detached" });
  const setSession = (value) => page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [KEY, value]);
  const waitCopy = async (title) => {
    for (let i = 0; i < 40; i += 1) {
      const all = await copies(page);
      if (all[0]?.tasks.includes(title)) return all;
      await page.waitForTimeout(200);
    }
    throw new Error(`kopie neobsahuje „${title}“`);
  };

  await page.goto(`${origin}/#tasks`);
  await page.locator('input[type="email"]').first().waitFor();
  await setSession(session(3600));
  await page.evaluate((version) => { localStorage.setItem("zentero:seen-version", version); localStorage.setItem("mt3:onboarding_done", "1"); localStorage.setItem("mt3:settings", JSON.stringify({ themeMode: "dark" })); }, JSON.parse(await readFile("package.json", "utf8")).version);
  await page.reload();
  await ready();
  await page.getByText("Připravit nabídku").first().waitFor();
  await page.waitForFunction(() => navigator.serviceWorker?.controller);
  const [copy] = await waitCopy("Připravit nabídku");
  assert.equal(copy.userId, user.id);
  ok("po načtení se poslední stav uloží do zařízení");

  delay = 2500;
  db.tasks.push(row("t2", { title: "Nový úkol z počítače", status: "todo", project_id: "p1", position: 1 }));
  const t0 = Date.now();
  await page.reload();
  await page.getByText("Připravit nabídku").first().waitFor();
  const warm = Date.now() - t0;
  assert.ok(warm < 2400, `start čekal na server (${warm} ms)`);
  assert.equal(await page.getByText("Nový úkol z počítače").count(), 0);
  await page.getByText("Nový úkol z počítače").first().waitFor();
  ok(`pomalý server: poslední stav je vidět za ${warm} ms a čerstvá data se doplní sama`);
  await waitCopy("Nový úkol z počítače");
  delay = 0;

  for (const [name, expires] of [["platným", 3600], ["prošlým", -60]]) {
    await setSession(session(expires));
    await context.setOffline(true);
    const before = restCalls;
    await page.reload();
    await ready();
    await page.getByText("Nový úkol z počítače").first().waitFor();
    assert.match(await page.locator(".offline-banner").textContent(), /Bez připojení · data z \d{1,2}:\d{2}/);
    assert.equal(await page.locator('input[type="email"]').count(), 0);
    assert.equal(restCalls, before);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(root, `offline-${expires > 0 ? "platny" : "prosly"}.png`) });
    ok(`bez internetu s ${name} klíčem ukáže poslední data a neodhlásí`);
    db.tasks[0].title = expires > 0 ? "Připravit nabídku 2" : "Připravit nabídku 3";
    await context.setOffline(false);
    await page.getByText(db.tasks[0].title).first().waitFor({ timeout: 40000 });
    assert.equal(await page.locator(".offline-banner").count(), 0);
    ok("po připojení se data obnoví sama");
  }

  await page.waitForTimeout(300);
  await page.goto(`${origin}/#user-profile`);
  await page.evaluate(() => { window.dispatchEvent(new Event("focus")); });
  const out = page.getByRole("button", { name: /Odhlásit/ }).first();
  await page.screenshot({ path: path.join(root, "profil.png") });
  await out.waitFor();
  await out.click();
  const dialog = page.getByRole("dialog").or(page.getByRole("alertdialog"));
  if (await dialog.count()) await dialog.getByRole("button", { name: /Odhlásit/ }).click();
  await page.locator('input[type="email"]').first().waitFor();
  await page.waitForTimeout(3000);
  assert.deepEqual(await copies(page), []);
  ok("odhlášení kopii ze zařízení smaže");
  assert.deepEqual(errors, []);
  console.log(`\nStart bez internetu: ${passed.length} kontrol prošlo.`);
} finally {
  await browser?.close();
  server.close();
}
