import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

// Pravidla ochrany stránky (CSP) z vercel.json nad produkčním buildem a vymyšleným serverem:
// aplikace pod nimi musí celá fungovat, cizí skript se nesmí spustit a písma nesmí chodit odjinud.
const root = path.resolve("scratch/csp");
await rm(root, { recursive: true, force: true });
await mkdir(root, { recursive: true });
const dist = path.join(root, "dist");
const port = 4970 + Math.floor(Math.random() * 25);
const origin = `http://127.0.0.1:${port}`;
execFileSync("npx", ["vite", "build", "--outDir", dist, "--emptyOutDir", "--logLevel", "error"], {
  stdio: "inherit", env: { ...process.env, VITE_SUPABASE_URL: origin, VITE_SUPABASE_ANON_KEY: "test-anon-key", VITE_OPENWEATHER_API_KEY: "" },
});
const headers = Object.fromEntries(JSON.parse(await readFile("vercel.json", "utf8")).headers[0].headers.map((h) => [h.key, h.value]));
const csp = headers["Content-Security-Policy"];
assert.ok(csp, "vercel.json nemá vynucené CSP");
const connect = csp.match(/connect-src ([^;]+)/)[1];
for (const need of ["https://*.supabase.co", "wss://*.supabase.co", "https://api.open-meteo.com"]) assert.ok(connect.includes(need), `connect-src nepovoluje ${need}`);

const user = { id: "u-me", aud: "authenticated", role: "authenticated", email: "test@example.invalid", user_metadata: { display_name: "Jan Šíma" } };
const session = { access_token: "a.b.c", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user };
const space = { id: "ws-a", name: "Studio Forma", created_at: "2026-01-01", created_by: user.id, identity: null };
const row = (id, extra) => ({ id, workspace_id: "ws-a", created_at: "2026-12-01T10:00:00Z", updated_at: "2026-12-01T10:00:00Z", ...extra });
const db = {
  workspace_members: [{ workspace_id: "ws-a", user_id: user.id, role: "owner", joined_at: "2026-01-01", workspaces: space }],
  user_profiles: [{ id: user.id, email: user.email, display_name: "Jan Šíma", onboarded_at: "2026-01-01" }],
  projects: [row("p1", { name: "Web Forma", status: "active", position: 0 })],
  tags: [row("g1", { name: "design", color: "#5ab0ff" })],
  tasks: [row("t1", { title: "Připravit nabídku", status: "todo", project_id: "p1", position: 0 })],
  quick_todos: [row("q1", { text: "Zavolat účetní", done: false })],
  notes: [row("n1", { title: "Brief webu", content: '<p style="color:red">Text <code>kód</code></p>', status: "draft" })],
};
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, origin);
  const json = (body, status = 200) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
  if (url.pathname.startsWith("/auth/v1/")) return url.pathname.endsWith("/token") ? json(session) : json({}, 404);
  if (url.pathname.startsWith("/rest/v1/")) {
    if (url.pathname.includes("/rpc/")) return json(false);
    if (req.method !== "GET") return json([]);
    const rows = db[url.pathname.split("/").pop()] || [];
    return json(String(req.headers.accept).includes("vnd.pgrst.object") ? rows[0] ?? null : rows);
  }
  if (/^\/(functions|storage|realtime)\//.test(url.pathname)) return json({}, 404);
  let file = path.join(dist, decodeURIComponent(url.pathname));
  try { if ((await stat(file)).isDirectory()) file = path.join(file, "index.html"); } catch { file = path.join(dist, "index.html"); }
  // upgrade a HSTS na místní adrese nemají smysl, ostatní hlavičky jsou stejné jako v provozu.
  res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache", "Content-Security-Policy": csp, "X-Content-Type-Options": "nosniff" });
  res.end(await readFile(file));
});
await new Promise((r) => server.listen(port, "127.0.0.1", r));

const passed = [];
const ok = (name) => { passed.push(name); console.log("✓ " + name); };
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const foreign = new Set();
  await context.route((url) => url.origin !== origin && !url.protocol.startsWith("blob"), (route) => {
    const { hostname } = new URL(route.request().url());
    foreign.add(hostname);
    if (hostname === "api.open-meteo.com") return route.fulfill({ json: { current: { temperature_2m: 4, weather_code: 0 } } });
    if (hostname === "api.fontshare.com") return route.fulfill({ contentType: "text/css", body: "" });
    return route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const blocked = [];
  const errors = [];
  await page.exposeFunction("__blocked", (v) => blocked.push(v));
  await page.addInitScript(() => document.addEventListener("securitypolicyviolation", (e) => window.__blocked(`${e.effectiveDirective} ${e.blockedURI}`)));
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto(`${origin}/`);
  await page.locator('input[type="email"]').first().waitFor();
  await page.waitForFunction(() => navigator.serviceWorker?.controller);
  assert.deepEqual([...foreign], [], "přihlášení se ptá cizího serveru");
  assert.deepEqual(blocked, []);
  ok("přihlášení a service worker běží pod pravidly a bez cizích serverů");

  await page.evaluate(([s, version]) => {
    localStorage.setItem("sb-127-auth-token", JSON.stringify(s));
    localStorage.setItem("zentero:seen-version", version);
    localStorage.setItem("mt3:onboarding_done", "1");
  }, [session, JSON.parse(await readFile("package.json", "utf8")).version]);
  for (const name of ["dashboard", "tasks", "projects", "timeline", "quick-todos", "notes", "tags", "notifications", "user-profile", "workspace-settings"]) {
    await page.goto(`${origin}/#${name}`);
    await page.reload();
    await page.locator(".boot").waitFor({ state: "detached" });
    await page.waitForTimeout(700);
    assert.equal(await page.locator(".fb-inline-error, .fb-full-error").count(), 0, `${name}: chyba stránky`);
    assert.deepEqual(blocked, [], `${name}: pravidla něco zablokovala`);
  }
  assert.deepEqual(errors, []);
  assert.deepEqual([...foreign].filter((h) => h !== "api.open-meteo.com"), []);
  ok("všechny stránky fungují, z cizích serverů se volá jen počasí");

  const mono = await page.evaluate(async () => (await document.fonts.load('16px "JetBrains Mono"', "kód ř")).map((f) => f.status));
  assert.ok(mono.length && mono.every((s) => s === "loaded"), "písmo pro kód se nenačetlo");
  ok("písmo pro kód je součástí aplikace");

  const ran = await page.evaluate(async () => {
    const inline = document.createElement("script");
    inline.textContent = "window.__inline = true";
    document.head.append(inline);
    const img = document.createElement("div");
    img.innerHTML = '<img src="data:x" onerror="window.__handler = true">';
    document.body.append(img);
    const sent = await fetch("https://utok.example/").then(() => true, () => false);
    await new Promise((r) => setTimeout(r, 300));
    return { inline: Boolean(window.__inline), handler: Boolean(window.__handler), sent };
  });
  assert.deepEqual(ran, { inline: false, handler: false, sent: false });
  assert.ok(!foreign.has("utok.example"), "požadavek na cizí server odešel");
  ok("podstrčený skript se nespustí a data neodejdou jinam");
} finally {
  await browser?.close();
  server.close();
}
console.log(`\n${passed.length} kontrol prošlo.`);
