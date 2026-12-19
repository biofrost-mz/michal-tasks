import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { createServer } from "vite";

// Isolated read-only fixture. All four pages run in the actual navigation shell.
function fixture() {
  const user = {
    id: "audit",
    email: "audit@example.invalid",
    user_metadata: { display_name: "Jan Šíma" },
  };
  const ws = { id: "demo", name: "Studio Forma" };
  const long = "KontrolaPodkladůProProsincovouKampaň".repeat(3);
  const names = [
    "Schůzka s klientem",
    "Nápady na obsah",
    "Plán na tento týden",
    "Nová vizuální identita",
    "Před spuštěním webu",
    "Mobilní navigace",
    "Retrospektiva týmu",
    "Tipy na knihy",
    "Zápis z konzultace",
    "Kontrola podkladů",
  ];
  const rows = names.map((title, i) => ({
    id: "item" + i,
    workspace_id: ws.id,
    title: i === 3 ? long : title,
    created_at: new Date().toISOString(),
    updated_at: new Date(Date.now() - i * 60000).toISOString(),
  }));
  const labels = [
    "Design",
    "Web",
    "Administrativa",
    "Revize",
    "Finance",
    "Klienti",
    "Nápady",
    "Inspirace",
    "Výzkum",
    "Osobní",
  ];
  const data = {
    workspace_members: [
      { workspaces: ws, workspace_id: ws.id, user_id: user.id, role: "owner" },
    ],
    user_profiles: [
      { ...user, display_name: "Jan Šíma", onboarded_at: "2026-01-01" },
    ],
    tasks: rows.map((r, i) => ({ ...r, status: i > 2 ? "deleted" : "todo" })),
    tags: rows.map((r, i) => ({
      ...r,
      name: i === 3 ? long : labels[i],
      color: ["#7551cc", "#146ae8", "#ed9048", "#ef4370"][i % 4],
    })),
    task_tags: rows.slice(0, 3).map((r, i) => ({
      task_id: r.id,
      tag_id: rows[i % 2].id,
      owner: user.id,
    })),
    quick_todos: rows.map((r, i) => ({
      ...r,
      text: r.title,
      priority: i % 3 === 0 ? "high" : null,
      description: i === 3 ? long : "",
      tags: i === 3 ? [long, ...labels] : [labels[i]],
      done: i > 7,
    })),
    notes: rows.map((r, i) => ({
      ...r,
      content: "<p>Podklady k návrhu a rozdělení dalších kroků.</p>",
      status: "active",
      pinned: i < 3,
      tags: i === 3 ? [long, ...labels] : [labels[i]],
    })),
  };
  return {
    auth: {
      getSession: async () => ({ data: { session: { user } } }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe() {} } },
      }),
    },
    channel() {
      return {
        on() {
          return this;
        },
        subscribe() {
          return this;
        },
      };
    },
    removeChannel() {},
    rpc: async (method) => ({
      data: method === "current_user_is_system_admin",
    }),
    from(table) {
      let list = data[table] || [];
      return new Proxy(
        {},
        {
          get(target, k, chain) {
            if (k === "eq")
              return (field, value) => {
                list = list.filter((r) => r[field] === value);
                return chain;
              };
            if (k === "then")
              return (resolve) => resolve({ data: list, error: null });
            if (k === "single" || k === "maybeSingle")
              return async () => ({ data: list[0] ?? null });
            return () => chain;
          },
        },
      );
    },
  };
}
const dir = "scratch/audit24/" + (process.env.AUDIT_RUN || "after");
await mkdir(dir, { recursive: true });
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, open: false },
  logLevel: "error",
});
let browser;
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await chromium.launch({
    executablePath:
      process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
  });
  const issues = [];
  for (const width of [320, 360, 390, 768, 1024, 1280, 1440]) {
    const context = await browser.newContext({
      viewport: { width, height: width < 500 ? 760 : 940 },
      colorScheme: [390, 1024].includes(width) ? "dark" : "light",
      hasTouch: width < 768,
      serviceWorkers: "block",
    });
    const font = width === 360 ? "inter" : width === 1280 ? "outfit" : null;
    if (font)
      await context.addInitScript(
        (font) =>
          localStorage.setItem(
            "mt3:settings",
            JSON.stringify({
              themeMode: "dark",
              accent: "amber",
              density: "compact",
              reducedMotion: true,
              "zentero.ui.v1": {
                audit: { font, accent: "yellow", reducedTransparency: true },
              },
            }),
          ),
        font,
      );
    await context.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/src/supabase.js")
        return route.fulfill({
          contentType: "application/javascript",
          body: "export const supabase=(" + fixture.toString() + ")()",
        });
      return route.continue();
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => issues.push(e.message));
    page.setDefaultTimeout(15000);
    await page.goto(origin + "/#tags", { waitUntil: "domcontentloaded" });
    await page.locator(".boot").waitFor({ state: "detached" });
    for (const [name, selector] of [
      ["tags", ".tg-main"],
      ["quick-todos", ".qq-root .tcard-title"],
      ["notes", ".nl-card"],
      ["admin", ".tr-main"],
    ]) {
      await page.evaluate((n) => (location.hash = "#" + n), name);
      if (name === "admin")
        await page.getByRole("button", { name: /Koš/ }).first().click();
      await page.locator(selector).first().waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(360);
      const shot = (label) =>
        page.screenshot({ path: dir + "/" + label + width + ".png" });
      await shot(name);
      const bad = await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            ".tg-body,.tg-row,.tg-filters,.tg-detail,.qq-root,.qq-hero,.quick-todo-swipe-card,.tcard-meta,.nl-library,.nl-card,.nl-toolbar,.nl-heading,.tr-content,.tr-row,.tr-tools",
          ),
        ]
          .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 2)
          .map((el) => el.className + "+" + (el.scrollWidth - el.clientWidth)),
      );
      if (bad.length) issues.push([width, name, bad]);
      if (font)
        assert(
          await page
            .locator(selector)
            .first()
            .evaluate(
              (el, f) => el.closest("[data-zt]").dataset.font === f,
              font,
            ),
          "font " + font + " in " + name,
        );
      if (name === "tags") {
        await page
          .locator(".tg-body")
          .getByRole("button", { name: "Kombinace", exact: true })
          .click();
        const pin = page.getByRole("switch", { name: "Připnout nad seznam" });
        await pin.waitFor();
        await pin.click();
        assert(
          await pin.evaluate((el) => {
            const label = el.firstElementChild,
              rail = el.lastElementChild;
            const a = label.getBoundingClientRect(),
              b = el.getBoundingClientRect();
            return (
              a.width > 100 &&
              a.top >= b.top - 1 &&
              a.bottom <= b.bottom + 1 &&
              rail.clientWidth === 44
            );
          }),
          "pin switch overlaps its label at " + width,
        );
        await shot("combination");
        await page.keyboard.press("Escape");
        await page.getByRole("dialog").waitFor({ state: "detached" });
      }
      if (name === "quick-todos") {
        const toggle = page.locator(".qq-expand").first();
        await toggle.click();
        assert.equal(
          await page
            .locator(".qq-root .tcard-body:has(.qq-expand) .qq-tag")
            .count(),
          11,
        );
        assert.equal(
          await page.locator(".qq-expand[aria-expanded=true]").count(),
          1,
        );
        await toggle.click();
      }
      if (name === "notes") {
        const shelf = page.locator(".nl-pinned");
        assert(
          await shelf.evaluate(
            (el) =>
              el.clientHeight >= 120 && el.scrollHeight <= el.clientHeight + 1,
          ),
          "collapsed pinned notes at " + width,
        );
        assert(
          await page
            .locator(".nl-heading")
            .evaluate((el) => el.clientHeight <= 60),
          "wrapped heading at " + width,
        );
        await page
          .getByRole("button", { name: "Nová poznámka", exact: true })
          .click();
        await page
          .getByRole("dialog", { name: "Nová poznámka" })
          .getByLabel("Název", { exact: true })
          .waitFor();
        await page.keyboard.press("Escape");
        await page.getByRole("dialog").waitFor({ state: "detached" });

        await page.locator(".nl-open").first().click();
        await page.locator(".note-ce").waitFor();
        await shot("editor");
      }
      if (name === "admin") {
        assert(
          await page
            .locator(".tr-tabs")
            .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          "clipped trash tabs at " + width,
        );
        await page.locator(".tr-main").first().click();
        await page.locator(".tr-dialog").waitFor();
        await shot("detail");
      }
    }
    console.log(width, JSON.stringify(issues.slice(-4)));
    await context.close();
  }
  assert.deepEqual(issues, []);
} finally {
  await browser?.close();
  await server.close();
}
