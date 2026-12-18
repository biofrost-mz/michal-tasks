// Živé ověření nového obalu (etapa 3) na skutečných datech a RLS.
// Lokální Vite proti živé Supabase, přihlášený testovací účet C (relace z admin
// generate_link, bez hesla). C je členem sdíleného testovacího prostoru a vlastní
// dočasný druhý prostor. Ověřuje přepínač, hledání (lokální i Všechny prostory),
// upozornění z dat a izolaci po přepnutí. Po sobě uklízí.
// Spuštění: SUPABASE_ANON_KEY=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/rls-live/check-shell-live.mjs
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";
import { TEST_USERS, TEST_WORKSPACE_NAME, admin, ensureTestWorkspace, ensureUser, setMember, signIn } from "./lib.mjs";

const OUT = "scratch/etapa3-live";
await mkdir(OUT, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok: Boolean(ok), detail });
const marker = `zsobal${Date.now().toString(36)}`;
const SECOND = `Zentero – test obalu ${marker.slice(-4)}`;
const today = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();

const userA = await ensureUser(TEST_USERS.a, "Test A (owner)");
const userC = await ensureUser(TEST_USERS.c, "Test C");
const sharedWs = await ensureTestWorkspace(userA.id);
await setMember(sharedWs, userC.id, "member");
const created = { rows: [], workspace: null };

async function insert(table, body) {
  const r = await admin(`/rest/v1/${table}`, { method: "POST", headers: { Prefer: "return=representation" }, body });
  const row = r.data?.[0];
  if (!row) throw new Error(`${table}: ${JSON.stringify(r.data)}`);
  created.rows.push([table, row.id]);
  return row;
}

const server = await createServer({ server: { host: "127.0.0.1", port: 0, open: false }, logLevel: "error" });
let browser;
try {
  const ws = await admin("/rest/v1/workspaces", { method: "POST", headers: { Prefer: "return=representation" }, body: { name: SECOND, created_by: userC.id } });
  const secondWs = ws.data?.[0]?.id;
  if (!secondWs) throw new Error(`Druhý prostor nevznikl: ${JSON.stringify(ws.data)}`);
  created.workspace = secondWs;
  await setMember(secondWs, userC.id, "owner");

  await insert("tasks", { title: `Obal ${marker}`, status: "todo", due_date: today, workspace_id: sharedWs, owner: userA.id, created_by: userA.id });
  await insert("tasks", { title: `Přiřazený ${marker}`, status: "todo", workspace_id: sharedWs, owner: userA.id, created_by: userA.id, assignee_user_id: userC.id });
  await insert("tasks", { title: `Druhý prostor ${marker}`, status: "todo", workspace_id: secondWs, owner: userC.id, created_by: userC.id });

  const { session } = await signIn(TEST_USERS.c);
  const storageKey = "sb-kdzztkclpfgnjjqovkns-auth-token";
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });
  const key = process.platform === "darwin" ? "Meta+k" : "Control+k";

  for (const width of [1440, 390]) {
    const mobile = width < 768;
    const tag = `${width}: `;
    const context = await browser.newContext({ viewport: { width, height: 900 }, hasTouch: mobile, serviceWorkers: "block" });
    await context.addInitScript(([k, v, wsId]) => {
      if (!localStorage.getItem(k)) {
        localStorage.setItem(k, v);
        localStorage.setItem("lastWorkspaceId", wsId);
      }
      localStorage.setItem("mt3:onboarding_done", "1");
    }, [storageKey, JSON.stringify(session), sharedWs]);
    const page = await context.newPage();
    page.setDefaultTimeout(25000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|favicon/.test(m.text())) errors.push(m.text().slice(0, 200)); });
    const snap = (name) => page.screenshot({ path: `${OUT}/${name}${width}.png` });
    const spaceBtn = (name) => page.getByRole("button", { name: new RegExp(name.replace(/[.*+?^${}()|[\]\\–]/g, "\\$&")) }).first();

    try {
      await page.goto(`${origin}/?r=${Date.now()}#dashboard`);
      await page.locator(".splash-overlay").waitFor({ state: "detached", timeout: 45000 }).catch(() => {});
      await spaceBtn(TEST_WORKSPACE_NAME).waitFor();
      check(tag + "obal se načte ve sdíleném prostoru", true);

      // Upozornění z dat: termín dnes + přiřazeno mně
      const bell = page.getByRole("button", { name: /^Upozornění/ }).first();
      const label = await bell.getAttribute("aria-label");
      check(tag + "zvonek ukazuje nepřečtená", /nepřečtených/.test(label || ""), label);
      if (mobile) await bell.click();
      else { await page.evaluate(() => document.activeElement?.blur()); await page.keyboard.press("g"); await page.keyboard.press("i"); }
      const region = page.getByRole("region", { name: "Upozornění" });
      await region.getByRole("heading", { name: "Upozornění" }).waitFor();
      const due = await region.locator(".zs-notif", { hasText: `Obal ${marker}` }).filter({ hasText: "Termín dnes" }).count();
      const asg = await region.locator(".zs-notif", { hasText: `Přiřazený ${marker}` }).filter({ hasText: "Přiřazeno tobě" }).count();
      check(tag + "upozornění Termín dnes ze živých dat", due === 1);
      check(tag + "upozornění Přiřazeno tobě (created_by jiný člen)", asg === 1);
      await snap("notifications");

      // Hledání: lokálně jen aktivní prostor, serverově i druhý prostor
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press(key);
      const pal = page.getByRole("dialog", { name: "Hledat a příkazy" });
      const input = pal.getByRole("combobox", { name: "Hledat" });
      await input.fill(marker);
      await pal.getByRole("option", { name: new RegExp(`Obal ${marker}`) }).waitFor();
      check(tag + "lokální hledání najde úkol aktivního prostoru", true);
      await page.waitForTimeout(500);
      check(tag + "bez Všech prostorů nic z druhého prostoru", (await pal.getByRole("option", { name: new RegExp(`Druhý prostor ${marker}`) }).count()) === 0);
      await pal.getByRole("checkbox", { name: "Všechny prostory" }).check();
      const remote = pal.getByRole("group", { name: "V ostatních prostorech" }).getByRole("option", { name: new RegExp(`Druhý prostor ${marker}`) });
      await remote.waitFor();
      check(tag + "Všechny prostory najdou úkol druhého prostoru přes RLS", (await remote.innerText()).includes(SECOND));
      check(tag + "ve výsledcích jiných prostorů není aktivní prostor",
        (await pal.getByRole("group", { name: "V ostatních prostorech" }).getByRole("option", { name: new RegExp(`Obal ${marker}`) }).count()) === 0);
      await snap("search");
      await remote.click();
      await spaceBtn(SECOND).waitFor();
      check(tag + "výsledek z jiného prostoru přepne prostor", (await page.evaluate(() => localStorage.getItem("lastWorkspaceId"))) === secondWs);
      await page.keyboard.press("Escape");

      // Izolace po přepnutí a po obnovení
      await page.goto(`${origin}/?r=${Date.now()}#tasks`);
      await page.locator(".splash-overlay").waitFor({ state: "detached", timeout: 45000 }).catch(() => {});
      await spaceBtn(SECOND).waitFor();
      await page.getByText(`Druhý prostor ${marker}`).first().waitFor();
      check(tag + "po obnovení zůstane druhý prostor a jeho úkol", true);
      check(tag + "úkoly sdíleného prostoru nejsou vidět", (await page.getByText(`Obal ${marker}`).count()) === 0);
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press(key);
      await input.fill(marker);
      await pal.getByRole("option", { name: new RegExp(`Druhý prostor ${marker}`) }).waitFor();
      check(tag + "lokální hledání po přepnutí nevrací sdílený prostor", (await pal.getByRole("option", { name: new RegExp(`Obal ${marker}`) }).count()) === 0);
      await page.keyboard.press("Escape");

      // Zpět přepínačem
      await spaceBtn(SECOND).click();
      await page.getByRole("dialog", { name: "Pracovní prostory" }).getByRole("button", { name: new RegExp(TEST_WORKSPACE_NAME) }).click();
      await spaceBtn(TEST_WORKSPACE_NAME).waitFor();
      await page.getByText(`Obal ${marker}`).first().waitFor();
      check(tag + "přepínač vrátí sdílený prostor s jeho daty", (await page.getByText(`Druhý prostor ${marker}`).count()) === 0);
      await snap("back");
      check(tag + "bez chyb v konzoli", errors.length === 0, errors.join(" | "));
    } catch (e) {
      await snap("fail");
      check(tag + "průchod doběhl", false, e.message.split("\n")[0]);
    }
    await context.close();
  }
} finally {
  await browser?.close();
  await server.close();
  for (const [table, id] of created.rows.reverse()) await admin(`/rest/v1/${table}?id=eq.${id}`, { method: "DELETE" });
  if (created.workspace) {
    await admin(`/rest/v1/tasks?workspace_id=eq.${created.workspace}`, { method: "DELETE" });
    await admin(`/rest/v1/projects?workspace_id=eq.${created.workspace}`, { method: "DELETE" });
    await admin(`/rest/v1/tags?workspace_id=eq.${created.workspace}`, { method: "DELETE" });
    await admin(`/rest/v1/notes?workspace_id=eq.${created.workspace}`, { method: "DELETE" });
    await admin(`/rest/v1/quick_todos?workspace_id=eq.${created.workspace}`, { method: "DELETE" });
    await admin(`/rest/v1/workspace_members?workspace_id=eq.${created.workspace}`, { method: "DELETE" });
    await admin(`/rest/v1/workspaces?id=eq.${created.workspace}`, { method: "DELETE" });
  }
}

let failed = 0;
for (const r of results) {
  if (!r.ok) failed += 1;
  console.log(`${r.ok ? "✓" : "✗"} ${r.name}${r.ok || !r.detail ? "" : `  → ${r.detail}`}`);
}
console.log(`\nObal (živě): ${results.length - failed}/${results.length} prošlo.`);
process.exit(failed ? 1 : 0);
