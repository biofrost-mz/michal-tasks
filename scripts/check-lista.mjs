// Mobilní spodní lišta: rozměry, jeden pohyblivý ukazatel, routing, rychlé přidání,
// klávesnice, bezpečná oblast a kontrast. Data jsou vymyšlená, síť je zakázaná.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";
import fixture from "./ukladani-fixture.mjs";

const snimky = process.env.ZT_SHOTS;
if (snimky) await mkdir(snimky, { recursive: true });
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, open: false },
  cacheDir: "node_modules/.vite-lista", // vlastní mezipaměť, souběžné kontroly se neruší
  logLevel: "error",
  plugins: [{ name: "lista-fixture", enforce: "pre", load: id => id.split("?")[0].endsWith("/src/supabase.js") ? fixture : undefined }],
});
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });

async function otevri(stranka, { width = 390, height = 844, mode = "light", accent = "green", material, reducedTransparency = false, system = "no-preference", reducedMotion = "no-preference" } = {}) {
  const mobil = width < 768;
  const context = await browser.newContext({ viewport: { width, height }, isMobile: mobil, hasTouch: mobil, serviceWorkers: "block", reducedMotion });
  await context.addInitScript(([m, a]) => {
    localStorage.setItem("lastWorkspaceId", "ws-a");
    localStorage.setItem("mt3:onboarding_done", "1");
    if (!localStorage.getItem("mt3:settings")) localStorage.setItem("mt3:settings", JSON.stringify({ themeMode: m, accent: a }));
  }, [mode, accent]);
  await context.route("**/*", r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  // Nezávisle na „Omezit průhlednost“ v systému, kde kontrola běží.
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: system }, { name: "prefers-reduced-motion", value: reducedMotion }] });
  await page.goto(`${origin}/#${stranka}`);
  await page.locator(".boot").waitFor({ state: "detached", timeout: 40000 });
  if (mobil) await page.locator(".zs-dock-surface").waitFor();
  if (reducedTransparency) await page.evaluate(() => { document.documentElement.dataset.transparency = "reduced"; });
  if (material) await page.evaluate(m => { document.documentElement.dataset.uiMaterial = m; }, material);
  return page;
}
const tlacitko = (page, name) => page.getByRole("navigation", { name: "Rychlá navigace" }).getByRole("button", { name, exact: true });
const aktivni = page => page.evaluate(() => [...document.querySelectorAll(".zs-dock [aria-current=page]")].map(e => e.getAttribute("aria-label")));
// Vodorovná vzdálenost středu ukazatele od středu aktivní položky.
const odchylka = page => page.evaluate(() => {
  const stred = e => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; };
  return Math.abs(stred(document.querySelector(".zs-dock-indicator")) - stred(document.querySelector(".zs-dock [aria-current=page]")));
});
const naMiste = page => page.waitForFunction(() => {
  const a = document.querySelector(".zs-dock [aria-current=page]"), i = document.querySelector(".zs-dock-indicator");
  if (!a || !i) return false;
  const stred = e => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; };
  return Math.abs(stred(a) - stred(i)) < 0.6;
}, null, { timeout: 10000 });

const chyby = [];
const jen = process.env.ZT_JEN;
const prace = [];
const zkontroluj = (nazev, fn) => prace.push(async () => {
  if (jen && !nazev.includes(jen)) return;
  try { await fn(); console.log(`OK  ${nazev}`); }
  catch (e) { chyby.push(nazev); console.error(`CHYBA  ${nazev}\n  ${e.message}`); }
});

for (const width of [320, 375, 390, 402, 430]) zkontroluj(`rozměry ${width}px`, async () => {
  const page = await otevri("dashboard", { width });
  await naMiste(page);
  const m = await page.evaluate(() => {
    const box = e => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; };
    const dock = document.querySelector(".zs-dock-surface"), s = getComputedStyle(dock);
    const deti = [...document.querySelectorAll(".zs-dock-row > button")];
    return {
      poradi: deti.map(e => e.getAttribute("aria-label")), tlacitka: deti.map(box),
      ukazatel: box(document.querySelector(".zs-dock-indicator")), plus: box(document.querySelector(".zs-dock-plus-disc")),
      ikony: [...document.querySelectorAll(".zs-dock-icon")].map(box), pocty: [...document.querySelectorAll(".zs-dock .zs-badge")].map(box),
      dock: box(dock), ramecek: s.borderTopWidth, zaobleni: s.borderTopLeftRadius,
      presah: document.documentElement.scrollWidth - innerWidth, tecka: getComputedStyle(document.querySelector(".zs-dock [aria-current=page]"), "::after").content,
      prechod: getComputedStyle(dock, "::before").content, okno: [innerWidth, innerHeight],
    };
  });
  assert.deepEqual(m.poradi, ["Přehled", "Úkoly", "Přidat úkol", "Plán", "Více"]);
  const sirky = m.tlacitka.map(t => t.w);
  assert.ok(Math.max(...sirky) - Math.min(...sirky) < 0.6, `pět stejných sloupců: ${sirky}`);
  assert.ok(m.tlacitka.every(t => t.w >= 44 && t.h >= 44), "dotyková plocha aspoň 44 × 44 px");
  assert.ok(m.ukazatel.h === 36 && Math.abs(m.ukazatel.w - Math.min(62, sirky[0])) < 0.6, `ukazatel ${m.ukazatel.w} × ${m.ukazatel.h}`);
  assert.ok(m.plus.w === 36 && m.plus.h === 36, `plus ${m.plus.w}`);
  assert.ok(m.ikony.every(i => i.w === 22 && i.h === 22), "ikony 22 px");
  assert.ok(m.ikony.every(i => i.y - m.dock.y === 14), "nad ikonami je 14 px");
  assert.ok(m.pocty.length >= 1 && m.pocty.every(p => p.y >= m.tlacitka[0].y && p.r <= m.okno[0]), "počítadla uvnitř lišty");
  const [x1, x2] = [m.plus.x, m.plus.r];
  assert.ok(m.pocty.every(p => p.r <= x1 || p.x >= x2), "počítadlo nezasahuje do plusu");
  assert.deepEqual([m.dock.x, m.dock.r, m.dock.b], [0, m.okno[0], m.okno[1]], "podklad sahá ke krajům a na dno");
  assert.deepEqual([m.ramecek, m.zaobleni, m.tecka, m.prechod], ["0px", "0px", "none", "none"], "bez kapsle, tečky a přechodu nad lištou");
  assert.ok(m.presah <= 0, `přetéká o ${m.presah} px`);
  await page.context().close();
});

zkontroluj("sekce, historie a přímá adresa", async () => {
  const page = await otevri("dashboard");
  for (const [name, hash] of [["Úkoly", "#tasks"], ["Plán", "#timeline"], ["Přehled", "#dashboard"]]) {
    await tlacitko(page, name).click();
    await page.waitForFunction(h => location.hash.startsWith(h), hash);
    await naMiste(page);
    assert.deepEqual(await aktivni(page), [name]);
  }
  await page.goBack(); await page.waitForFunction(() => location.hash.startsWith("#timeline")); await naMiste(page);
  assert.deepEqual(await aktivni(page), ["Plán"]);
  await page.goForward(); await page.waitForFunction(() => location.hash.startsWith("#dashboard")); await naMiste(page);
  assert.deepEqual(await aktivni(page), ["Přehled"]);
  for (const name of ["Úkoly", "Plán", "Přehled", "Plán", "Úkoly"]) await tlacitko(page, name).click({ noWaitAfter: true });
  await naMiste(page);
  assert.deepEqual(await aktivni(page), ["Úkoly"], "rychlé stisky skončí na posledním");
  await page.context().close();
  const primo = await otevri("notes");
  await naMiste(primo);
  assert.deepEqual(await aktivni(primo), ["Více"], "stránka z nabídky označí Více");
  assert.ok(await odchylka(primo) < 0.6);
  await primo.context().close();
});

zkontroluj("plus otevře formulář a sekce zůstane", async () => {
  const page = await otevri("tasks");
  await naMiste(page);
  await tlacitko(page, "Přidat úkol").click();
  const okno = page.getByRole("dialog", { name: "Nový úkol" });
  await okno.waitFor();
  assert.equal(await page.locator(".zs-dock-surface").isVisible(), false);
  await okno.getByRole("button", { name: "Zavřít" }).click();
  await okno.waitFor({ state: "detached" });
  assert.deepEqual(await aktivni(page), ["Úkoly"]);
  await naMiste(page);
  await page.context().close();
});

zkontroluj("pohyb a omezené animace", async () => {
  const styl = page => page.evaluate(() => {
    const i = getComputedStyle(document.querySelector(".zs-dock-track")), b = getComputedStyle(document.querySelector(".zs-dock-item"));
    return [i.transitionProperty, i.transitionDuration, i.transitionTimingFunction, b.transitionDuration];
  });
  const page = await otevri("dashboard");
  assert.deepEqual(await styl(page), ["transform", "0.26s", "cubic-bezier(0.22, 1, 0.36, 1)", "0.18s"]);
  await page.context().close();
  const klid = await otevri("dashboard", { reducedMotion: "reduce" });
  const [, posun, , barva] = await styl(klid);
  assert.ok(parseFloat(posun) < 0.01 && parseFloat(barva) < 0.01, `omezené animace: ${posun} ${barva}`);
  await klid.context().close();
});

for (const stranka of ["dashboard", "tasks", "projects", "timeline", "notes", "quick-todos", "tags", "notifications", "user-profile", "workspace-settings"])
  zkontroluj(`konec stránky ${stranka}`, async () => {
    const page = await otevri(stranka);
    await page.waitForTimeout(1200);
    const spodek = await page.evaluate(async () => {
      // Stránka se může ještě dočítat: posouvej, dokud se výška neustálí.
      for (let i = 0, klid = 0, minule = ""; i < 40 && klid < 5; i++) {
        const posuvne = [...document.querySelectorAll("main, main *")].filter(e => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY));
        posuvne.forEach(e => { e.scrollTop = 1e6; });
        const ted = posuvne.map(e => `${e.scrollHeight}:${e.scrollTop}`).join();
        klid = ted === minule ? klid + 1 : 0; minule = ted;
        await new Promise(r => setTimeout(r, 150));
      }
      const horni = document.querySelector(".zs-dock-surface").getBoundingClientRect().top;
      const texty = [...document.querySelectorAll("main button, main p, main h2, main h3, main li, main input, main small")].filter(e => {
        if (!e.offsetParent || !e.getClientRects().length) return false;
        for (let p = e; p && p.tagName !== "MAIN"; p = p.parentElement) if (/fixed|sticky/.test(getComputedStyle(p).position)) return false;
        for (let p = e.parentElement; p && p.tagName !== "MAIN"; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowY)) { const a = p.getBoundingClientRect(), b = e.getBoundingClientRect(); if (b.top >= a.bottom) return false; }
        return true;
      });
      return { horni, spodek: Math.max(...texty.map(e => e.getBoundingClientRect().bottom)) };
    });
    if (snimky) await page.screenshot({ path: `${snimky}/konec-${stranka}.png` });
    assert.ok(spodek.spodek <= spodek.horni, `poslední prvek končí ${Math.round(spodek.spodek)}, lišta začíná ${spodek.horni}`);
    await page.context().close();
  });

// Podklad lišty: barva musí sedět s pozadím stránky, průsvitnost řídí Vzhled.
const podklad = page => page.evaluate(() => {
  const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = v => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; };
  const s = getComputedStyle(document.querySelector(".zs-dock-surface"));
  const pod = document.elementsFromPoint(2, 600).map(e => getComputedStyle(e).backgroundColor).find(v => v !== "rgba(0, 0, 0, 0)");
  return { barva: rgba(s.backgroundColor), stranka: rgba(pod), sklo: s.backdropFilter };
});
for (const mode of ["light", "dark"]) zkontroluj(`pozadí splývá se stránkou ${mode}`, async () => {
  for (const stranka of ["dashboard", "tasks", "notes", "tags", "notifications", "workspace-settings"]) {
    const page = await otevri(stranka, { mode });
    const { barva, stranka: plocha } = await podklad(page);
    assert.ok(barva.slice(0, 3).every((n, i) => Math.abs(n - plocha[i]) <= 2), `${stranka}: ${barva} a ${plocha}`);
    await page.context().close();
  }
});
zkontroluj("sklo podle Vzhledu", async () => {
  const mira = async volby => { const page = await otevri("tasks", volby); const p = await podklad(page); await page.context().close(); return { kryti: p.barva[3] / 255, sklo: p.sklo }; };
  const [sklo, mat, plny, omezene] = [await mira({ material: "glass" }), await mira({ material: "matte" }), await mira({ material: "plain" }), await mira({ material: "glass", reducedTransparency: true })];
  assert.match(sklo.sklo, /blur/); assert.match(mat.sklo, /blur/);
  assert.ok(sklo.kryti < 0.7 && mat.kryti > sklo.kryti + 0.1 && mat.kryti < 1, `sklo ${sklo.kryti}, mat ${mat.kryti}`);
  const system = await mira({ material: "glass", system: "reduce" });
  assert.deepEqual([plny, omezene, system], Array(3).fill({ kryti: 1, sklo: "none" }));
});

zkontroluj("bezpečná oblast iOS", async () => {
  const page = await otevri("tasks");
  const m = await page.evaluate(() => {
    const html = document.documentElement;
    html.classList.add("pwa-standalone");
    html.style.setProperty("--safe-area-inset-bottom", "34px");
    const radek = document.querySelector(".zs-dock-row").getBoundingClientRect(), dock = document.querySelector(".zs-dock-surface").getBoundingClientRect();
    const main = document.querySelector("main");
    return { mezera: innerHeight - radek.bottom, dno: innerHeight - dock.bottom, odsazeni: parseFloat(getComputedStyle(main).paddingBottom), vyska: dock.height };
  });
  assert.deepEqual([m.mezera, m.dno, m.vyska], [31, 0, 78]);
  assert.ok(m.odsazeni >= m.vyska + 16, `obsah rezervuje ${m.odsazeni} px pro lištu ${m.vyska} px`);
  await page.context().close();
});

zkontroluj("klávesnice telefonu lištu schová a vrátí", async () => {
  const page = await otevri("tasks");
  await naMiste(page);
  const vyska = h => page.evaluate(v => {
    Object.defineProperty(window.visualViewport, "height", { configurable: true, get: () => v });
    window.visualViewport.dispatchEvent(new Event("resize"));
  }, h);
  await vyska(700); // jen lišta prohlížeče
  assert.equal(await page.locator(".zs-dock-surface").isVisible(), true, "lišta prohlížeče nesmí navigaci schovat");
  await page.evaluate(() => { const i = document.createElement("input"); i.id = "zk"; document.querySelector("main").prepend(i); i.focus(); });
  await vyska(480);
  await page.locator(".zs-dock-surface").waitFor({ state: "hidden" });
  await page.evaluate(() => document.querySelector("#zk").blur());
  await vyska(844);
  await page.locator(".zs-dock-surface").waitFor({ state: "visible" });
  assert.deepEqual(await aktivni(page), ["Úkoly"]);
  await page.context().close();
});

zkontroluj("otočení telefonu", async () => {
  const page = await otevri("tasks", { width: 390 });
  await page.setViewportSize({ width: 700, height: 390 });
  await naMiste(page);
  const r = await page.locator(".zs-dock-surface").boundingBox();
  assert.deepEqual([r.x, r.width, r.y + r.height], [0, 700, 390]);
  await page.context().close();
});

zkontroluj("ovládání klávesnicí a viditelné zaměření", async () => {
  const page = await otevri("dashboard");
  await tlacitko(page, "Přehled").focus();
  await page.keyboard.press("Tab");
  const f = await page.evaluate(() => { const e = document.activeElement, s = getComputedStyle(e); return [e.getAttribute("aria-label"), s.outlineStyle, parseFloat(s.outlineWidth)]; });
  assert.equal(f[0], "Úkoly"); assert.equal(f[1], "solid"); assert.ok(f[2] >= 2);
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => location.hash.startsWith("#tasks"));
  await page.context().close();
});

for (const mode of ["light", "dark"]) for (const accent of ["green", "yellow", "sky", "violet", "amber", "emerald", "rose", "slate"])
  zkontroluj(`kontrast ${mode} ${accent}`, async () => {
    const page = await otevri("tasks", { mode, accent });
    await naMiste(page); await page.waitForTimeout(400);
    const k = await page.evaluate(() => {
      const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const rgb = v => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; };
      const jas = v => { const [r, g, b] = rgb(v).slice(0, 3).map(n => (n /= 255) <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const kontrast = (a, b) => { const [x, y] = [jas(a), jas(b)].sort((p, q) => q - p); return +((x + 0.05) / (y + 0.05)).toFixed(2); };
      const cs = s => getComputedStyle(document.querySelector(s));
      // Nejhorší případ: pod sklem projíždí černá (světlý režim) nebo bílá (tmavý) plocha.
      const pres = (vrstvy, spod) => { c.fillStyle = spod; c.fillRect(0, 0, 1, 1); for (const v of vrstvy) { c.fillStyle = v; c.fillRect(0, 0, 1, 1); } return `rgb(${[...c.getImageData(0, 0, 1, 1).data].slice(0, 3)})`; };
      const spod = document.documentElement.classList.contains("dark") ? "#fff" : "#000";
      const jasPodSklem = +(/brightness\(([\d.]+)\)/.exec(cs(".zs-dock-surface").backdropFilter)?.[1] ?? 1);
      const sklo = cs(".zs-dock-surface").backgroundColor;
      const tlumeni = `rgba(0, 0, 0, ${1 - jasPodSklem})`;
      const plocha = pres([tlumeni, sklo], spod), kapsle = pres([tlumeni, sklo, cs(".zs-dock-indicator").backgroundColor], spod);
      return {
        klid: kontrast(cs(".zs-dock-item:not([aria-current])").color, plocha),
        aktivni: kontrast(cs(".zs-dock-item[aria-current]").color, kapsle),
        plus: kontrast(cs(".zs-dock-plus").color, cs(".zs-dock-plus-disc").backgroundColor),
        pocty: [...document.querySelectorAll(".zs-dock .zs-badge")].map(e => kontrast(getComputedStyle(e).color, getComputedStyle(e).backgroundColor)),
      };
    });
    assert.ok(k.klid >= 3 && k.aktivni >= 3 && k.plus >= 4.5 && k.pocty.every(p => p >= 4.5), JSON.stringify(k));
    if (snimky) await page.screenshot({ path: `${snimky}/tasks-${mode}-${accent}.png` });
    await page.context().close();
  });

zkontroluj("volby lišty ve Vzhledu", async () => {
  const page = await otevri("user-profile");
  const vzhled = () => page.getByRole("button", { name: "Vzhled" }).or(page.getByRole("tab", { name: "Vzhled" })).first().click();
  const stav = () => page.evaluate(() => [document.documentElement.dataset.uiMaterial, getComputedStyle(document.querySelector(".zs-dock .zs-badge")).display !== "none"]);
  await vzhled();
  const panel = page.getByRole("group", { name: "Spodní lišta" });
  await panel.waitFor();
  assert.deepEqual(await stav(), ["glass", true]);
  await panel.getByText("Plný", { exact: true }).click();
  await panel.getByRole("switch", { name: "Zobrazovat číslovky" }).click();
  assert.deepEqual(await stav(), ["glass", true], "před uložením se mění jen náhled");
  assert.equal(await panel.locator(".zs-dock-sample").getAttribute("data-material"), "plain");
  assert.equal(await panel.locator(".zs-dock-sample .zs-badge").count(), 0);
  if (snimky) await panel.screenshot({ path: `${snimky}/volby-listy.png` });
  await page.getByRole("button", { name: "Uložit", exact: true }).click();
  await page.waitForFunction(() => document.documentElement.dataset.uiMaterial === "plain");
  assert.deepEqual(await stav(), ["plain", false]);
  assert.match(await tlacitko(page, "Úkoly").getAttribute("aria-description"), /otevřených/, "počet zůstává pro čtečku");
  await page.goto(origin + "/?r=1#tasks");
  await page.locator(".zs-dock-surface").waitFor();
  assert.deepEqual(await stav(), ["plain", false], "volba přežije nové načtení");
  await page.context().close();
});

zkontroluj("počítač beze změny", async () => {
  const page = await otevri("dashboard", { width: 1280, height: 900 });
  assert.equal(await page.locator(".zs-dock").count(), 0);
  assert.equal(await page.locator(".zs-rail .lucide").count() > 0, true, "postranní panel má původní ikony");
  await page.context().close();
});

await (await otevri("dashboard")).context().close(); // zahřátí Vite
await Promise.all(Array.from({ length: 6 }, async () => { for (let p; (p = prace.shift());) await p(); }));
await browser.close();
await server.close();
if (chyby.length) { console.error(`\n${chyby.length} chyb: ${chyby.join(", ")}`); process.exit(1); }
console.log("\nSpodní lišta v pořádku.");
