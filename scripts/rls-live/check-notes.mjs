// Živé ověření incidentu P0-8 (ztráta poznámky) v reálné aplikaci.
// Lokální Vite server proti živé Supabase, přihlášený testovací účet C (relace
// z admin generate_link, bez hesla). Scénáře: rychlé psaní a okamžitý odchod,
// reload, pomalá síť + reload během zápisu, výpadek zápisu a opakování.
// Spuštění: SUPABASE_ANON_KEY=… SUPABASE_SERVICE_ROLE_KEY=… node scripts/rls-live/check-notes.mjs
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";
import { TEST_USERS, admin, ensureTestWorkspace, ensureUser, setMember, signIn } from "./lib.mjs";

const OUT = "scratch/p0-notes";
await mkdir(OUT, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok: Boolean(ok), detail });
const stamp = Date.now().toString(36);

const userA = await ensureUser(TEST_USERS.a, "Test A (owner)");
const userC = await ensureUser(TEST_USERS.c, "Test C");
const wsId = await ensureTestWorkspace(userA.id);
await setMember(wsId, userC.id, "member");
const { session } = await signIn(TEST_USERS.c);
const storageKey = "sb-kdzztkclpfgnjjqovkns-auth-token";

async function dbNote(title) {
  const r = await admin(`/rest/v1/notes?select=id,title,content,workspace_id,status&workspace_id=eq.${wsId}&title=eq.${encodeURIComponent(title)}`);
  return r.data?.[0] || null;
}
async function waitFor(fn, ms = 15000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await new Promise((r) => setTimeout(r, 400));
  }
  return last;
}

const server = await createServer({ server: { host: "127.0.0.1", port: 0, open: false }, logLevel: "error" });
let browser;
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined });

  for (const width of (process.env.NOTES_WIDTHS || "1440,390").split(",").map(Number)) {
    const context = await browser.newContext({ viewport: { width, height: 950 }, hasTouch: width < 768, serviceWorkers: "block" });
    await context.addInitScript(([key, value, ws]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
      localStorage.setItem("lastWorkspaceId", ws);
      localStorage.setItem("mt3:onboarding_done", "1");
    }, [storageKey, JSON.stringify(session), wsId]);
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));

    const openNotes = async () => {
      // Změna query vynutí skutečné načtení stránky (samotná změna #hash nereloaduje).
      await page.goto(`${origin}/?r=${Date.now()}#notes`);
      await page.locator(".splash-overlay").waitFor({ state: "detached", timeout: 45000 }).catch(() => {});
      try {
        await page.getByRole("button", { name: "Nová poznámka" }).first().waitFor();
      } catch (e) {
        await page.screenshot({ path: `${OUT}/fail-open${width}.png` });
        throw e;
      }
    };
    const newNote = async (title, body) => {
      await page.getByRole("button", { name: "Nová poznámka" }).first().click();
      await page.getByText("Prázdná poznámka", { exact: true }).click();
      const titleInput = page.locator('input[placeholder="Nová poznámka"]').last();
      await titleInput.fill(title);
      await page.locator(".note-ce").last().click();
      await page.keyboard.type(body, { delay: 5 });
    };
    const openExisting = async (title) => {
      await page.getByText(title, { exact: true }).first().click();
      await page.locator(".note-ce").last().waitFor();
    };

    // 1. Rychlé psaní a okamžitý odchod jinam
    await openNotes();
    const t1 = `P0-8 rychlá ${width} ${stamp}`;
    await newNote(t1, `obsah A ${stamp}`);
    await page.evaluate(() => { location.hash = "#tasks"; });
    const n1 = await waitFor(async () => {
      const n = await dbNote(t1);
      return n && String(n.content).includes(`obsah A ${stamp}`) ? n : null;
    });
    check(`${width}: okamžitý odchod uloží název i obsah`, Boolean(n1));

    // 2. Reload a znovuotevření
    await openNotes();
    await openExisting(t1);
    const shown = await page.locator(".note-ce").last().innerText();
    check(`${width}: po reloadu se obsah zobrazí`, shown.includes(`obsah A ${stamp}`));

    // 3. Pomalá síť a reload během zápisu → obsah nesmí zmizet
    await page.route("**/rest/v1/notes**", async (route) => {
      if (["PATCH", "POST"].includes(route.request().method())) await new Promise((r) => setTimeout(r, 4000));
      await route.continue().catch(() => {});
    });
    await page.locator(".note-ce").last().click();
    await page.keyboard.press("End");
    await page.keyboard.type(` obsah B ${stamp}`, { delay: 5 });
    await page.waitForTimeout(1200);
    await page.unroute("**/rest/v1/notes**");
    await openNotes();
    const restoreBtn = page.getByRole("button", { name: "Obnovit koncept" });
    let viaDraft = false;
    if (await restoreBtn.count()) {
      viaDraft = true;
      await restoreBtn.first().click();
    }
    const n3 = await waitFor(async () => {
      const n = await dbNote(t1);
      return n && String(n.content).includes(`obsah B ${stamp}`) ? n : null;
    }, 20000);
    check(`${width}: reload během pomalého zápisu obsah neztratí`, Boolean(n3), viaDraft ? "obnoveno z konceptu" : "zápis doběhl");
    await page.screenshot({ path: `${OUT}/after-slow${width}.png` });

    // 4. Výpadek zápisu → chyba, pak opakování uloží
    await openNotes();
    await openExisting(t1);
    await page.route("**/rest/v1/notes**", (route) => (
      ["PATCH", "POST"].includes(route.request().method()) ? route.abort() : route.continue()
    ));
    await page.locator(".note-ce").last().click();
    await page.keyboard.press("End");
    await page.keyboard.type(` obsah C ${stamp}`, { delay: 5 });
    const failed = await page.getByText(/Uložení se nezdařilo|Zkusit uložit znovu|Zkusit znovu/).first()
      .waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
    check(`${width}: výpadek zápisu je vidět`, failed);
    await page.screenshot({ path: `${OUT}/save-failed${width}.png` });
    await page.unroute("**/rest/v1/notes**");
    const retry = page.getByText(/Zkusit uložit znovu|Zkusit znovu/).first();
    if (await retry.count()) await retry.click().catch(() => {});
    const n4 = await waitFor(async () => {
      const n = await dbNote(t1);
      return n && String(n.content).includes(`obsah C ${stamp}`) ? n : null;
    }, 20000);
    check(`${width}: po obnovení spojení se změna uloží`, Boolean(n4));
    check(`${width}: poznámka zůstala v původním prostoru`, n4?.workspace_id === wsId && n4?.status !== "deleted");
    check(`${width}: bez chyb stránky`, errors.length === 0, errors.slice(0, 2).join(" | "));
    await context.close();
  }
} finally {
  await browser?.close();
  await server.close();
  await admin(`/rest/v1/notes?workspace_id=eq.${wsId}`, { method: "DELETE" });
}

const failedChecks = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? "✓" : "✗"} ${r.name}${r.detail ? ` (${r.detail})` : ""}`);
console.log(`\n${results.length - failedChecks.length}/${results.length} prošlo`);
process.exit(failedChecks.length ? 1 : 0);
