// Jednotná okna: tvar, vycentrování, materiál, jedna vrstva, přetečení a kontrast písma.
// Data jsou vymyšlená, síť je zakázaná. ZT_JEN=část názvu spustí jen vybrané, ZT_SHOTS=složka uloží snímky.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";
import { cast, celyDetail, zobrazeni } from "./ukoly-pomocne.mjs";
import fixture from "./ukladani-fixture.mjs";

const snimky = process.env.ZT_SHOTS;
if (snimky) await mkdir(snimky, { recursive: true });
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, open: false },
  cacheDir: "node_modules/.vite-okna" + (process.env.ZT_CACHE || ""),
  logLevel: "error",
  plugins: [{ name: "okna-fixture", enforce: "pre", load: id => id.split("?")[0].endsWith("/src/supabase.js") ? fixture : undefined }],
});
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ headless: true, ...(process.env.ZT_CHROME ? { channel: "chrome" } : { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }) });

async function otevri(stranka, { width = 393, height = 852, mode = "light", material = "glass", system = "no-preference" } = {}) {
  const mobil = width < 768;
  const context = await browser.newContext({ viewport: { width, height }, isMobile: mobil, hasTouch: mobil, serviceWorkers: "block", reducedMotion: "reduce", deviceScaleFactor: 2 });
  await context.addInitScript(([themeMode, uiMaterial]) => {
    localStorage.setItem("lastWorkspaceId", "ws-a");
    localStorage.setItem("mt3:onboarding_done", "1");
    localStorage.setItem("mt3:settings", JSON.stringify({ themeMode, accent: "emerald", uiMaterial }));
    window.__ai = body => body?.action === "draft_task" ? { data: { result: JSON.stringify({ tasks: [{ title: "Návrh", suggestedProject: "Domácnost", priority: "high", dueDate: "2027-05-04", suggestedTags: ["Rychlé"], subtasks: ["Koupit barvu", "Obrousit prkna"] }] }) }, error: null } : undefined;
  }, [mode, material]);
  await context.route("**/*", r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(9000);
  page.chyby = [];
  page.on("pageerror", e => page.chyby.push(e.message));
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: system }, { name: "prefers-reduced-motion", value: "reduce" }] });
  await page.goto(`${origin}/#${stranka}`, { timeout: 60000 }); // první načtení překládá zdrojové soubory
  await page.locator(".boot").waitFor({ state: "detached", timeout: 60000 });
  await page.evaluate(m => { document.documentElement.dataset.uiMaterial = m; }, material);
  return page;
}
const okno = page => page.locator(".zt-dialog").last();
const v = (page, name, exact = false) => okno(page).getByRole("button", { name, exact });

// Jak se ke kterému oknu dostat. Klíč je název snímku.
const novyUkol = async page => { await page.locator(".quickadd-container").first().waitFor({ state: "attached" }); await page.evaluate(() => window.dispatchEvent(new CustomEvent("openQuickAddModal", { detail: { title: "Natřít plot u chaty" } }))); await okno(page).waitFor(); };
const detail = async page => { await celyDetail(page, "Odeslat nabídku"); };
const zDetailu = (radek, zalozka) => async page => { await detail(page); if (zalozka) await cast(page.locator(".td-design"), zalozka); await page.locator(".td-design").getByRole("button", { name: radek }).first().click(); await okno(page).waitFor(); };
const zPrehledu = (name, exact = typeof name === "string") => async page => { const b = page.locator(".zd-page").getByRole("button", { name, exact }).filter({ visible: true }).first(); await b.waitFor({ timeout: 20000 }); await b.click(); await okno(page).waitFor(); };
const revize = async page => { await page.locator(".zd-page").waitFor({ timeout: 20000 }); await page.evaluate(() => window.dispatchEvent(new CustomEvent("openWeeklyCleanup"))); await okno(page).waitFor(); await okno(page).locator(".weekly").waitFor(); };
const OKNA = {
  "novy-ukol": ["tasks", novyUkol],
  "novy-ukol-ai": ["tasks", async page => { await novyUkol(page); await v(page, "Doplnit pomocí AI").click(); await v(page, "Zrušit návrh").waitFor(); }],
  "novy-ukol-dalsi": ["tasks", async page => { await novyUkol(page); await v(page, "Další možnosti").click(); }],
  "novy-ukol-vyplneny": ["tasks", async page => { await novyUkol(page); for (const [pole, volba] of [["Projekt", "Rekonstrukce chaty"], ["Termín", /^Zítra/], ["Priorita", "Vysoká"]]) { await v(page, pole, true).click(); await (pole === "Termín" ? okno(page).locator(".zt-cal").getByRole("button", { name: volba }) : okno(page).getByRole("option", { name: volba })).first().click(); } await v(page, "Další možnosti").click(); await v(page, "Opakování").click(); await okno(page).getByRole("option", { name: "Každý týden" }).click(); await v(page, "Další možnosti").click(); }],
  "novy-ukol-psani": ["tasks", async page => { await novyUkol(page); await okno(page).getByLabel("Název úkolu").fill("Zavolat servis zítra v 9:00 !vysoka"); await v(page, "Termín: Zítra").waitFor(); }],
  "novy-ukol-cekam": ["tasks", async page => { await novyUkol(page); await v(page, "Další možnosti").click(); await v(page, "Stav").click(); await okno(page).getByRole("option", { name: "Čekám" }).click(); }],
  "novy-ukol-projekt": ["tasks", async page => { await novyUkol(page); await v(page, "Projekt").click(); }],
  "novy-ukol-termin": ["tasks", async page => { await novyUkol(page); await v(page, "Termín").click(); }],
  "novy-ukol-stitky": ["tasks", async page => { await novyUkol(page); await v(page, "Štítky").click(); }],
  "ukol-stav": ["tasks", async page => { await zobrazeni(page, "Karty"); await page.getByRole("button", { name: /^Stav .*Odeslat nabídku/ }).click(); await okno(page).waitFor(); }],
  "ukol-naplanovat": ["tasks", async page => { await page.getByRole("button", { name: /^Naplánovat · Odeslat nabídku/ }).click(); await okno(page).waitFor(); }],
  "detail-plan": ["tasks", zDetailu(/^V plánu/)],
  "detail-priorita": ["tasks", zDetailu(/^Priorita/)],
  "detail-stitky": ["tasks", zDetailu(/^Štítky/, "Více")],
  "detail-moznosti": ["tasks", zDetailu(/^(Možnosti|Další možnosti)/)],
  "filtry-ukoly": ["tasks", async page => { await page.getByRole("button", { name: /^Filtr/ }).first().click(); }],
  "filtry-poznamky": ["notes", async page => { await page.getByRole("button", { name: /^Filtr/ }).first().click(); }],
  "rychly-seznam-filtry": ["quick-todos", async page => { await page.getByRole("button", { name: /^Filtr/ }).first().click(); }],
  "rychly-seznam-uprava": ["quick-todos", async page => { await page.getByRole("button", { name: /^Možnosti · / }).first().click(); await v(page, "Upravit položku").click(); }],
  "rychle-pridani": ["quick-todos", async page => { await page.getByRole("button", { name: /^Zkratky, historie/ }).first().click(); }],
  "rychly-seznam-prevod": ["quick-todos", async page => { await page.getByRole("button", { name: /^Možnosti · / }).first().click(); await v(page, "Převést na úkol").click(); await v(page, "Vytvořit úkol").waitFor(); }],
  "rychly-seznam-prevod-dalsi": ["quick-todos", async page => { await page.getByRole("button", { name: /^Možnosti · / }).first().click(); await v(page, "Převést na úkol").click(); await v(page, "Další možnosti").click(); }],
  "prehled-prizpusobit": ["dashboard", zPrehledu("Přizpůsobit přehled")],
  "prehled-filtry": ["dashboard", zPrehledu("Všechny filtry")],
  "prehled-razeni": ["dashboard", zPrehledu("Řazení a skupiny")],
  "prehled-hledat": ["dashboard", zPrehledu(/^Hledat v přehledu/)],
  "prehled-plan-dne": ["dashboard", zPrehledu("Naplánovat den")],
  "prehled-muj-den": ["dashboard", zPrehledu("Upravit", true)],
  "prehled-rozdelit": ["dashboard", zPrehledu("Přidat více úkolů")],
  "prehled-rozdelit-navrh": ["dashboard", async page => { await zPrehledu("Přidat více úkolů")(page); await okno(page).getByLabel("Zadání", { exact: true }).fill("Koupit papír\nVytisknout náhledy zítra (45 min)"); await v(page, "Navrhnout úkoly").click(); await v(page, "Přidat vybrané").waitFor(); }],
  "prehled-stav": ["dashboard", zPrehledu(/^Stav · /)],
  "prehled-moznosti": ["dashboard", zPrehledu(/^Více · /)],
  "prehled-upravit": ["dashboard", async page => { await zPrehledu(/^Více · /)(page); await v(page, "Upravit nebo přesunout").click(); await v(page, "Uložit úkol").waitFor(); }],
  "prehled-prvni-kroky": ["dashboard", zPrehledu("První kroky")],
  "prehled-novy-projekt": ["dashboard", async page => { await zPrehledu("První kroky")(page); await v(page, "Nový projekt").click(); await v(page, "Vytvořit projekt").waitFor(); }],
  "revize": ["dashboard", revize],
  "revize-souhrn": ["dashboard", async page => { await revize(page); await okno(page).getByRole("button", { name: /Plán|souhrn/i }).first().click(); await v(page, "Kopírovat souhrn").waitFor(); }],
  "rychly-seznam-polozka": ["quick-todos", async page => { await page.getByRole("button", { name: /^Možnosti · / }).first().click(); }],
};

const zmer = page => okno(page).evaluate(el => {
  const r = el.getBoundingClientRect(), s = getComputedStyle(el);
  const body = [...el.querySelectorAll(".zt-body")].find(b => b.offsetParent);
  const male = [...el.querySelectorAll("button, [role=combobox]")].filter(b => b.offsetParent && !b.disabled).map(b => {
    const q = b.getBoundingClientRect(), p = getComputedStyle(b, "::after"), n = p.content !== "none" && p.position === "absolute" ? Math.max(0, -parseFloat(p.top) || 0) : 0;
    return { n: b.getAttribute("aria-label") || b.textContent.trim().slice(0, 30), h: q.height + 2 * n };
  }).filter(b => b.h < 43.5);
  return { x: r.left, pravy: innerWidth - r.right, dole: innerHeight - r.bottom, y: r.top, w: r.width, h: r.height, zaobleni: s.borderTopLeftRadius, rozmazani: s.backdropFilter,
    pozadi: s.backgroundColor, oken: document.querySelectorAll(".zt-dialog").length, presahOkna: el.scrollWidth - el.clientWidth, presahTela: body ? body.scrollWidth - body.clientWidth : 0,
    orezane: [...el.querySelectorAll(".zt-trigger > span, .zt-trigger .zt-option-label, .nt-tile:not([data-set]) .nt-tile-text > *, .nt-tile-text > small")].filter(e => e.offsetParent && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 3)).map(e => e.textContent.trim()),
    dlazdice: [...el.querySelectorAll(".nt-tile")].filter(t => t.offsetParent && t.offsetWidth < el.clientWidth * 0.7).map(t => { const q = t.getBoundingClientRect(); return `${Math.round(q.left - r.left)}/${Math.round(q.width)}x${Math.round(q.height)}`; }),
    presahStranky: document.documentElement.scrollWidth - innerWidth, male, vstupy: [...el.querySelectorAll("input:not([type=checkbox],[type=radio],[type=color],[type=hidden]), textarea")].filter(i => i.offsetParent).map(i => parseFloat(getComputedStyle(i).fontSize)) };
});

// Kontrast písma proti skutečně vykreslenému podkladu: dva snímky, s písmem a bez něj.
async function kontrast(page) {
  const el = okno(page), box = await el.boundingBox();
  const texty = await el.evaluate(root => {
    const out = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    while (w.nextNode()) {
      const n = w.currentNode, p = n.parentElement;
      if (!n.data.trim() || !p.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) || p.closest(":disabled, [aria-hidden=true]")) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      const r = range.getBoundingClientRect(), s = getComputedStyle(p), telo = p.closest(".zt-body, .td-tags-scroll")?.getBoundingClientRect();
      if (r.width < 2 || r.top < 0 || r.bottom > innerHeight || (telo && (r.top < telo.top || r.bottom > telo.bottom))) continue;
      c.clearRect(0, 0, 1, 1); c.fillStyle = s.color; c.fillRect(0, 0, 1, 1);
      const d = c.getImageData(0, 0, 1, 1).data;
      out.push({ t: n.data.trim().slice(0, 30), x: r.left, y: r.top, w: r.width, h: r.height, barva: [d[0], d[1], d[2]], a: d[3] / 255, velke: parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.66 && s.fontWeight >= 700) });
    }
    return out;
  });
  const styl = await page.addStyleTag({ content: ".zt-dialog, .zt-dialog * { color: transparent !important; -webkit-text-fill-color: transparent !important; }" });
  const png = (await page.screenshot()).toString("base64");
  await styl.evaluate(e => e.remove());
  const spatne = await page.evaluate(async ({ png, texty, sirka }) => {
    const img = new Image(); img.src = `data:image/png;base64,${png}`; await img.decode();
    const c = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height }).getContext("2d", { willReadFrequently: true });
    c.drawImage(img, 0, 0);
    const data = c.getImageData(0, 0, img.width, img.height).data, k = img.width / sirka;
    const lum = rgb => { const [r, g, b] = rgb.map(x => (x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const out = [];
    for (const t of texty) {
      let min = 99;
      for (let i = 0; i <= 12; i++) for (const j of [0.2, 0.5, 0.8]) {
        const x = Math.min(img.width - 1, Math.round((t.x + t.w * i / 12) * k)), y = Math.round((t.y + t.h * j) * k), o = (y * img.width + x) * 4;
        const bg = [data[o], data[o + 1], data[o + 2]], fg = t.barva.map((v, q) => v * t.a + bg[q] * (1 - t.a)), [a, b] = [lum(bg), lum(fg)].sort((p, q) => q - p);
        min = Math.min(min, (a + 0.05) / (b + 0.05));
      }
      if (min < (t.velke ? 3 : 4.5)) out.push(`${t.t} ${min.toFixed(2)}`);
    }
    return out;
  }, { png, texty, sirka: page.viewportSize().width });
  assert.ok(box && texty.length, "okno má text");
  return spatne;
}

const chyby = [], prace = [], jen = process.env.ZT_JEN;
const zkontroluj = (nazev, fn) => { if (!jen || new RegExp(jen).test(nazev)) prace.push([nazev, fn]); };

for (const [klic, [stranka, krok]] of Object.entries(OKNA)) {
  const priprav = async nastaveni => {
    const page = await otevri(stranka, nastaveni);
    await krok(page); await okno(page).waitFor(); await page.waitForTimeout(250);
    return page;
  };
  const tvar = async (page, width) => {
    if (snimky) await page.screenshot({ path: `${snimky}/${klic}-${width}.png` });
    const m = await zmer(page), co = `${width} px, `;
    assert.ok(Math.abs(m.x - m.pravy) < 1, `${co}vycentrované vodorovně: vlevo ${m.x}, vpravo ${m.pravy}`);
    if (width < 768) assert.ok(Math.abs(m.x - 8) < 0.6 && Math.abs(m.dole - 8) < 0.6, `${co}okraj 8 px: ${m.x} / ${m.dole}`);
    else assert.ok(Math.abs(m.y - m.dole) < 1.5, `${co}vycentrované svisle: ${m.y} / ${m.dole}`);
    assert.ok(m.y >= 0, `${co}horní hrana je na obrazovce`);
    assert.equal(m.zaobleni, "26px");
    assert.match(m.rozmazani, /blur\(26px\)/);
    assert.equal(m.oken, 1, `${co}okna se nevrství`);
    assert.ok(m.presahOkna <= 0 && m.presahTela <= 0 && m.presahStranky <= 0, `${co}nic nepřetéká: ${m.presahOkna}/${m.presahTela}/${m.presahStranky}`);
    assert.deepEqual(m.orezane, [], `${co}popisky nejsou oříznuté`);
    assert.ok(new Set(m.dlazdice).size <= 2, `${co}dlaždice lícují ve dvou sloupcích: ${m.dlazdice}`);
    if (width < 768) {
      assert.ok(!m.male.length, `${co}dotykové plochy pod 44 px: ${m.male.map(b => `${b.n} ${b.h}`).join(", ")}`);
      assert.ok(m.vstupy.every(f => f >= 16), `${co}písmo ve vstupech aspoň 16 px, jinak iPhone přiblíží stránku`);
    }
    assert.deepEqual(page.chyby, []);
  };
  // Materiál se přepíná za běhu na téže stránce, ať kontrola netrvá dlouho.
  const cteniVeVsechMaterialech = async (page, mode) => {
    const spatne = [];
    for (const material of ["glass", "matte", "plain"]) {
      await page.evaluate(m => { document.documentElement.dataset.uiMaterial = m; }, material);
      await page.waitForTimeout(80);
      if (snimky && (mode === "dark" || material !== "glass")) await page.screenshot({ path: `${snimky}/${klic}-${mode}-${material}.png` });
      const { rozmazani } = await zmer(page);
      if ((rozmazani === "none") !== (material === "plain")) spatne.push(`${material}: rozmazání ${rozmazani}`);
      spatne.push(...(await kontrast(page)).map(t => `${material}: ${t}`));
    }
    assert.ok(!spatne.length, `kontrast pod 4,5 : 1 (${mode}) ${spatne.join(", ")}`);
  };
  zkontroluj(`${klic} telefon světlý`, async () => {
    const page = await priprav({});
    await tvar(page, 393);
    await cteniVeVsechMaterialech(page, "light");
    await page.evaluate(() => { document.documentElement.dataset.uiMaterial = "glass"; });
    await page.setViewportSize({ width: 320, height: 640 }); await page.waitForTimeout(200);
    await tvar(page, 320);
    await page.context().close();
  });
  zkontroluj(`${klic} telefon tmavý`, async () => {
    const page = await priprav({ mode: "dark" });
    await cteniVeVsechMaterialech(page, "dark");
    await page.context().close();
  });
  zkontroluj(`${klic} počítač`, async () => {
    const page = await priprav({ width: 1280, height: 860 });
    await tvar(page, 1280);
    await page.context().close();
  });
}

zkontroluj("chování systémové omezení průhlednosti má přednost", async () => {
  const page = await otevri("tasks", { system: "reduce" });
  await novyUkol(page);
  assert.equal((await zmer(page)).rozmazani, "none");
  await page.context().close();
});
zkontroluj("chování výběr je stránka téhož okna a šipka vrací zpět", async () => {
  const page = await otevri("tasks");
  await novyUkol(page);
  await v(page, "Priorita").click();
  assert.equal(await page.locator(".zt-dialog").count(), 1);
  assert.equal(await v(page, "Založit úkol").count(), 0, "formulář je schovaný");
  await v(page, "Zpět").click();
  assert.equal(await okno(page).getByLabel("Název úkolu").inputValue(), "Natřít plot u chaty");
  await v(page, "Priorita").click();
  await okno(page).getByRole("option", { name: "Vysoká" }).click();
  await v(page, "Priorita: Vysoká").waitFor();
  await v(page, "Založit úkol").click();
  await page.locator(".zt-dialog").waitFor({ state: "detached" });
  const ulozeno = await page.evaluate(() => window.__db.tasks.find(t => t.title === "Natřít plot u chaty"));
  assert.equal(ulozeno?.priority, "high");
  await page.context().close();
});

// Skutečné doteky přes CDP: kratší kroky po 16 ms jako prst.
const tahni = async (page, x, y, dy, { kroku = 12, pauza = 16 } = {}) => {
  const cdp = await page.context().newCDPSession(page), bod = yy => [{ x, y: yy }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: bod(y) });
  for (let i = 1; i <= kroku; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: bod(y + dy * i / kroku) }); await page.waitForTimeout(pauza); }
  await page.waitForTimeout(120); // prst se zastaví, takže nejde o švihnutí
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await page.waitForTimeout(400);
};
const hlavicka = async page => { const b = await okno(page).locator(".zt-heading").filter({ visible: true }).boundingBox(); return [b.x + b.width / 2, b.y + 26]; };
zkontroluj("chování tažení za hlavičku okno zavře, krátké ho vrátí", async () => {
  const page = await otevri("tasks");
  await zDetailu(/^Priorita/)(page);
  await tahni(page, ...await hlavicka(page), 45);
  assert.equal(await page.locator(".zt-dialog").count(), 1, "krátké tažení nezavře");
  assert.equal(await okno(page).evaluate(e => e.style.transform), "", "okno se vrátilo");
  await tahni(page, ...await hlavicka(page), 230);
  assert.equal(await page.locator(".zt-dialog").count(), 0, "dlouhé tažení zavře");
  assert.deepEqual(page.chyby, []);
  await page.context().close();
});
zkontroluj("chování posouvání obsahu má přednost před zavřením", async () => {
  const page = await otevri("dashboard", { height: 640 });
  await zPrehledu("Přizpůsobit přehled")(page);
  const telo = okno(page).locator(".zt-body").filter({ visible: true }), b = await telo.boundingBox();
  await telo.evaluate(e => { e.scrollTop = 260; });
  await tahni(page, b.x + b.width / 2, b.y + 60, 200);
  assert.equal(await page.locator(".zt-dialog").count(), 1, "odposunutý obsah se posouvá, okno zůstane");
  assert.ok(await telo.evaluate(e => e.scrollTop) < 200, "obsah se posunul");
  await telo.evaluate(e => { e.scrollTop = 0; });
  await tahni(page, b.x + b.width / 2, b.y + 60, -150);
  assert.ok(await telo.evaluate(e => e.scrollTop) > 50, "nahoru se obsah posouvá normálně");
  await telo.evaluate(e => { e.scrollTop = 0; });
  await tahni(page, b.x + b.width / 2, b.y + 20, 300);
  assert.equal(await page.locator(".zt-dialog").count(), 0, "z horní hrany obsahu se okno zavře");
  await page.context().close();
});
zkontroluj("chování rozepsaný úkol se tažením neztratí", async () => {
  const page = await otevri("tasks");
  await novyUkol(page);
  await tahni(page, ...await hlavicka(page), 260);
  await v(page, "Pokračovat").waitFor();
  assert.equal(await okno(page).evaluate(e => e.style.transform), "");
  assert.equal(await okno(page).getByLabel("Název úkolu").inputValue(), "Natřít plot u chaty");
  await page.context().close();
});

const zacatek = Date.now();
await Promise.all(Array.from({ length: Number(process.env.ZT_NAJEDNOU) || 5 }, async () => {
  for (let prvni; (prvni = prace.shift());) {
    const [nazev, fn] = prvni;
    try { await fn(); console.log(`OK  ${nazev}`); }
    catch (e) { chyby.push(nazev); console.error(`CHYBA  ${nazev}\n  ${e.message.slice(0, 600)}`); }
  }
}));
await browser.close();
await server.close();
console.log(chyby.length ? `\nSelhalo ${chyby.length}: ${chyby.join(", ")}` : `\nOkna v pořádku (${Math.round((Date.now() - zacatek) / 1000)} s).`);
process.exit(chyby.length ? 1 : 0);
