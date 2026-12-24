// Jednotný vzhled: stejný okraj karet na telefonu a zvolená barva v celé aplikaci.
// Data jsou vymyšlená, síť mimo místní server je zakázaná.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";
import { celyDetail } from "./ukoly-pomocne.mjs";
import fixture from "./ukladani-fixture.mjs";

const OKRAJ = 12; // vzor je Přehled
const STRANKY = ["dashboard", "tasks", "projects", "timeline", "tags", "notes", "quick-todos", "notifications", "user-profile", "workspace-settings"];
const snimky = process.env.ZT_SHOTS;
if (snimky) await mkdir(snimky, { recursive: true });

const server = await createServer({
  server: { host: "127.0.0.1", port: 0, open: false },
  cacheDir: "node_modules/.vite-vzhled", // vlastní mezipaměť, souběžné kontroly se neruší
  logLevel: "error",
  plugins: [{ name: "vzhled-fixture", enforce: "pre", load: id => id.split("?")[0].endsWith("/src/supabase.js") ? fixture : undefined }],
});
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });

async function otevri(stranka, { width = 390, mode = "light", accent = "violet" } = {}) {
  const mobil = width < 768;
  const context = await browser.newContext({ viewport: { width, height: mobil ? 844 : 900 }, isMobile: mobil, hasTouch: mobil, serviceWorkers: "block" });
  await context.addInitScript(([m, a]) => {
    localStorage.setItem("lastWorkspaceId", "ws-a");
    localStorage.setItem("mt3:onboarding_done", "1");
    localStorage.setItem("mt3:settings", JSON.stringify({ themeMode: m, accent: a }));
  }, [mode, accent]);
  await context.route("**/*", r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  await page.goto(`${origin}/#${stranka}`);
  await page.locator(".boot").waitFor({ state: "detached", timeout: 40000 });
  // Stránky se načítají postupně: počkej na obsah a pak na ustálení.
  await page.waitForFunction(() => [...document.querySelectorAll("#root *")].some(e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > innerWidth * 0.2 && r.height > 50 && r.top > 60 && s.borderRadius !== "0px" && s.position !== "fixed" && !e.closest("nav"); }), null, { timeout: 20000 });
  await page.waitForTimeout(1000);
  return page;
}

// Okraje nejvnějších karet (plocha s rámečkem, stínem nebo zaoblením).
const okrajeKaret = () => {
  const jeKarta = e => {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (r.width < innerWidth * 0.6 || r.height < 60 || r.bottom < 60 || s.position === "fixed") return false;
    return s.borderRadius !== "0px" && (s.borderTopWidth !== "0px" || s.boxShadow !== "none" || s.backgroundColor !== "rgba(0, 0, 0, 0)" || s.backgroundImage !== "none");
  };
  const posuvna = e => { for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth + 2) return true; return false; };
  const karty = [...document.querySelectorAll("#root *")].filter(e => !e.closest("[role=dialog],nav,.zs-top") && jeKarta(e) && !posuvna(e));
  return karty.filter(e => !karty.some(o => o !== e && o.contains(e))).map(e => {
    const r = e.getBoundingClientRect();
    return { co: (e.getAttribute("class") || e.tagName).slice(0, 40), vlevo: Math.round(r.left), vpravo: Math.round(document.documentElement.clientWidth - r.right) };
  });
};

const chyby = [];
// ZT_JEN="hledání" spustí jen kontroly, jejichž název text obsahuje.
const jen = process.env.ZT_JEN;
async function zkontroluj(nazev, fn) {
  if (jen && !nazev.includes(jen)) return;
  try { await fn(); console.log(`OK  ${nazev}`); }
  catch (e) { chyby.push(nazev); console.error(`CHYBA  ${nazev}\n  ${e.message}`); }
}
async function soubezne(prace, najednou = Number(process.env.ZT_NAJEDNOU) || 6) {
  await Promise.all(Array.from({ length: najednou }, async () => { for (let p; (p = prace.shift());) await p(); }));
}

await (await otevri("dashboard")).context().close(); // zahřátí Vite

await soubezne([320, 390, 430].flatMap(width => STRANKY.map(stranka => () => zkontroluj(`okraj ${stranka} ${width}px`, async () => {
  const page = await otevri(stranka, { width });
  try {
    const karty = await page.evaluate(okrajeKaret);
    assert.ok(karty.length, "na stránce není žádná karta");
    // Pole pro zápis leží na záhlaví Rychlého seznamu a je z obou stran o 10 px užší.
    const ma = k => k.co === "qq-capture" ? OKRAJ + 10 : OKRAJ;
    const spatne = karty.filter(k => Math.abs(k.vlevo - ma(k)) > 1 || Math.abs(k.vpravo - ma(k)) > 1);
    assert.deepEqual(spatne, [], `karty mimo okraj ${OKRAJ} px: ${JSON.stringify(spatne)}`);
    const presah = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(presah <= 0, `stránka přetéká o ${presah} px`);
  } finally { await page.context().close(); }
}))));

// Zvolená barva: hlavní plochy a aktivní prvky se s ní musí změnit a nikde nesmí
// zůstat původní zelená značky. Stavové, prioritní a vlastní barvy se nemění.
const PODLE_VOLBY = {
  dashboard: [".taskToolbarIndicator", ".panel.focus"],
  tasks: [".mu-hero", ".mu-tabs [aria-pressed=true] b"],
  notifications: [".zn-hero", ".zn-tab[aria-selected=true], .zn-tab.is-on, .zn-tab[aria-pressed=true]", ".zn-unread-dot"],
  "quick-todos": [".qq-hero", ".qq-add", ".qq-tabs [aria-pressed=true]"],
  "user-profile": [".ws-tab.active span"],
  "workspace-settings": [".ws-tab.active span"],
};
const barvy = volby => {
  const styl = e => { const s = getComputedStyle(e); return [s.color, s.backgroundColor, s.backgroundImage, s.borderTopColor].join(" | "); };
  const stare = ["rgb(0, 120, 61)", "rgb(73, 230, 138)", "rgb(12, 124, 70)", "rgb(4, 59, 51)", "rgb(2, 62, 52)", "rgb(6, 64, 51)", "rgb(86, 238, 155)"];
  return {
    prvky: volby.map(v => { const e = document.querySelector(v); return [v, e && styl(e)]; }),
    zelene: [...document.querySelectorAll("#root *")].filter(e => !e.closest(".logo,[data-logo]") && stare.some(b => styl(e).includes(b))).map(e => (e.getAttribute("class") || e.tagName).toString().slice(0, 50)),
  };
};
await soubezne(["light", "dark"].flatMap(mode => STRANKY.map(stranka => () => zkontroluj(`barva ${stranka} ${mode}`, async () => {
  const vysledky = [];
  for (const accent of ["violet", "rose"]) {
    const page = await otevri(stranka, { mode, accent });
    vysledky.push(await page.evaluate(barvy, PODLE_VOLBY[stranka] || []));
    if (snimky) await page.screenshot({ path: `${snimky}/${stranka}-${mode}-${accent}.png` });
    await page.context().close();
  }
  const [a, b] = vysledky;
  assert.deepEqual(a.zelene, [], `zůstala původní zelená: ${JSON.stringify(a.zelene)}`);
  a.prvky.forEach(([v, styl], i) => {
    assert.ok(styl, `prvek ${v} na stránce není`);
    assert.notEqual(styl, b.prvky[i][1], `${v} nereaguje na zvolenou barvu`);
  });
}))));

// Okna v tmavém režimu mají tmavý podklad a hlavní tlačítko má čitelný text.
const jas = () => {
  const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  window.__jas = barva => {
    c.clearRect(0, 0, 1, 1); c.fillStyle = barva; c.fillRect(0, 0, 1, 1);
    const f = [...c.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
  };
};
await soubezne(["light", "dark"].flatMap(mode => [
  () => zkontroluj(`hledání ${mode}`, async () => {
    const page = await otevri("dashboard", { mode });
    try {
      await page.getByRole("button", { name: /Hledat/ }).first().click();
      const text = await page.locator(".zs-palette").evaluate((e, fn) => { new Function(`(${fn})()`)(); return window.__jas(getComputedStyle(e).color); }, jas.toString());
      assert.ok(mode === "dark" ? text > 0.5 : text < 0.2, `text hledání má v režimu ${mode} jas ${text.toFixed(2)}`);
    } finally { await page.context().close(); }
  }),
  () => zkontroluj(`záložky projektu ${mode}`, async () => {
    const barvy = [];
    for (const accent of ["violet", "rose"]) {
      const page = await otevri("projects", { mode, accent });
      await page.getByText("Rekonstrukce chaty").first().click();
      barvy.push(await page.locator(".pj-tab-indicator").evaluate(e => getComputedStyle(e).backgroundColor));
      await page.context().close();
    }
    assert.notEqual(barvy[0], barvy[1], "záložka nereaguje na zvolenou barvu");
  }),
  () => zkontroluj(`tlačítko Dokončit ${mode}`, async () => {
    const page = await otevri("tasks", { mode, accent: "amber" });
    try {
      await celyDetail(page, "Odeslat nabídku");
      const [text, podklad] = await page.locator(".td-bar-done").evaluate((e, fn) => { new Function(`(${fn})()`)(); const s = getComputedStyle(e); return [window.__jas(s.color), window.__jas(s.backgroundColor)]; }, jas.toString());
      const kontrast = (Math.max(text, podklad) + 0.05) / (Math.min(text, podklad) + 0.05);
      assert.ok(kontrast >= 4.5, `kontrast ${kontrast.toFixed(2)}`);
    } finally { await page.context().close(); }
  }),
  () => zkontroluj(`nadpis Upozornění se vejde ${mode}`, async () => {
    const page = await otevri("notifications", { mode, width: 320 });
    try {
      const presah = await page.evaluate(() => { const t = document.createRange(); t.selectNodeContents(document.querySelector(".zn-hero h1")); return t.getBoundingClientRect().right - document.querySelector(".zn-hero-btns").getBoundingClientRect().left; });
      assert.ok(presah <= 0, `nadpis zasahuje ${Math.round(presah)} px pod tlačítka`);
    } finally { await page.context().close(); }
  }),
]));

await browser.close();
await server.close();
console.log(chyby.length ? `\nNeprošlo: ${chyby.length}` : "\nVzhled je jednotný.");
process.exit(chyby.length ? 1 : 0);
