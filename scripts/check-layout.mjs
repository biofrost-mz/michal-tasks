import { celyDetail } from "./ukoly-pomocne.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { createServer } from "vite";

// Only local Vite assets and synthetic data. Never forward a Supabase request.
const API = "https://test.invalid";
process.env.VITE_SUPABASE_URL = API;
process.env.VITE_SUPABASE_ANON_KEY = "test";
const dir =
  process.env.LAYOUT_BROWSER === "webkit"
    ? "scratch/layout-webkit"
    : "scratch/layout";
await mkdir(dir, { recursive: true });

const WS = "a0000000-0000-4000-8000-00000000000a";
const user = {
  id: "10000000-0000-4000-8000-000000000001",
  aud: "authenticated",
  role: "authenticated",
  email: "test@example.invalid",
  user_metadata: { display_name: "Jan Šíma" },
};
const session = {
  access_token: "a.b.c",
  refresh_token: "r",
  token_type: "bearer",
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user,
};
const row = (id, extra) => ({
  id,
  workspace_id: WS,
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
  ...extra,
});
const db = {
  workspace_members: [
    {
      workspace_id: WS,
      user_id: user.id,
      role: "owner",
      joined_at: "2026-01-01",
      workspaces: {
        id: WS,
        name: "Studio Forma",
        created_at: "2026-01-01",
        created_by: user.id,
        identity: null,
      },
    },
  ],
  user_profiles: [
    {
      id: user.id,
      email: user.email,
      display_name: "Jan Šíma",
      onboarded_at: "2026-01-01",
    },
  ],
  directory_entries: [
    row("person1", { kind: "person", name: "Petr Novák", aliases: [], revision: "r1" }),
    row("c1", {
      kind: "company",
      name: "Studio Forma",
      color: "#7552cf",
      icon: "code",
      revision: "r1",
      aliases: [],
    }),
  ],
  directory_links: [
    row("l1", {
      entry_id: "c1",
      task_id: "t1",
      directory_entries: { revision: "r1" },
    }),
  ],
  projects: [row("p1", { name: "Web Forma", status: "active", position: 0 })],
  tasks: [
    row("t1", {
      title: "Připravit nabídku",
      status: "todo",
      project_id: "p1",
      position: 0,
    }),
    row("t2", { title: "Zkontrolovat faktury", status: "todo", position: 1 }),
  ],
};
const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*",
  "access-control-allow-methods": "*",
  "access-control-expose-headers": "*",
};

async function api(route) {
  const request = route.request(),
    url = new URL(request.url());
  const send = (status, body) =>
    route.fulfill({
      status,
      headers: cors,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  if (request.method() === "OPTIONS")
    return route.fulfill({ status: 204, headers: cors });
  if (url.pathname.startsWith("/auth/v1/"))
    return send(200, url.pathname.endsWith("/user") ? user : session);

  const table = url.pathname.split("/").pop();
  const rows = request.method() === "GET" ? db[table] || [] : [];
  return send(
    200,
    (request.headers().accept || "").includes("vnd.pgrst.object")
      ? (rows[0] ?? null)
      : rows,
  );
}
const target = db.tasks[0].title;
const today = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Prague",
}).format(Date.now());
db.tasks[1].due_date = today;
db.tasks[1].project_id = "p1";
db.projects[0].name = "Rekonstrukce firemního webu a zákaznického portálu";
db.projects.push(
  row("p2", { name: "Studio Forma", status: "active", position: 1 }),
);
db.tasks.push(
  ...[
    "Schválit nové fotografie pro úvodní stránku a připomínky k mobilní navigaci",
    "Koordinace se studiem",
    "Odeslat podklady",
    "Zpracovat připomínky",
  ].map((title, i) =>
    row("a" + i, {
      title,
      status: i === 1 ? "waiting" : "doing",
      waiting_for: "Studio Forma",
      priority: "high",
      position: i + 4,
      project_id: "p1",
      due_date: today,
    }),
  ),
);
db.notes = [
  row("n1", {
    title: "Schůzka s vývojáři zákaznického portálu",
    content: "<p>Prověřit změny</p>",
    primary_project_id: "p1",
    status: "active",
  }),
];
db.tags = [
  row("blue", { name: "Uživatelské testování a připomínky", color: "#2563eb" }),
  row("red", { name: "Grafika", color: "#e05050" }),
];
db.task_tags = [{ task_id: "t2", tag_id: "blue", owner: user.id }];
db.personal_work_plans = [
  {
    revision: "r1",
    plan: {
      capacity: 360,
      dates: { a0: { date: today }, a1: { date: today } },
      exceptions: {},
    },
  },
];
const safari = process.env.LAYOUT_BROWSER === "webkit";
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, open: false },
  logLevel: "error",
});
let browser;
try {
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  browser = await (safari ? webkit : chromium).launch({
    executablePath: safari
      ? undefined
      : process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
  });
  const widths = process.env.LAYOUT_WIDTHS?.split(",").map(Number) || [
    320, 390, 768, 1024, 1440,
  ];
  for (const width of widths) {
    const mobile = width < 768;
    const page = await browser.newPage({
      viewport: { width, height: width === 320 ? 640 : 900 },
      hasTouch: mobile,
      colorScheme: [320, 1024].includes(width) ? "dark" : "light",
      serviceWorkers: "block",
    });
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.setDefaultTimeout(20000);
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.origin === API) return api(route);
      return url.origin === origin ? route.continue() : route.abort();
    });
    await page.addInitScript((s) => {
      localStorage.setItem("sb-test-auth-token", JSON.stringify(s));
      localStorage.setItem("zentero:seen-version", "99.0.0");
      localStorage.setItem("mt3:onboarding_done", "1");
      if (innerWidth === 390) localStorage.setItem("mt3:settings", JSON.stringify({
        accent: "amber", themeMode: "light",
        "zentero.ui.v1": { [s.user.id]: { accent: "yellow", font: "space" } },
      }));
    }, session);
    const $ = (sel) => page.locator(sel).first();
    async function ready(sel) {
      await $(sel).waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(350);
    }
    async function go(hash, sel) {
      await page.evaluate((h) => (location.hash = h), hash);
      await ready(sel);
    }
    async function snap(name) {
      await page.screenshot({
        path: dir + "/" + width + "-" + name + ".png",
        animations: "disabled",
      });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        name + " horizontal overflow",
      );
    }
    async function topmost(sel) {
      await ready(sel);
      assert.ok(
        await $(sel).evaluate((el) => {
          const r = el.getBoundingClientRect();
          return [45, 80, 120, 165, 220].every((y) =>
            el.contains(document.elementFromPoint(r.left + 35, r.top + y)),
          );
        }),
        width + " " + sel + " covered",
      );
      if (!mobile) assert.ok(await $(".zs-rail").evaluate((el) => el.inert));
    }
    try {
      await page.goto(origin + "/#tasks", {
        waitUntil: "domcontentloaded",
        timeout: 60000,
      });
      await ready(".mu-tag-text");
      await snap("tasks");
      assert.ok(
        await page
          .locator(".mu-tabs button")
          .evaluateAll(
            (els) =>
              els.length === 4 &&
              els.every((el) => el.scrollWidth <= el.clientWidth + 1),
          ),
      );
      assert.ok(
        await $(".mu-tag-text").evaluate(
          (el) =>
            getComputedStyle(el).textOverflow === "ellipsis" &&
            el.scrollWidth > el.clientWidth,
        ),
      );
      await celyDetail(page, target);
      await topmost(".td-detail");
      await snap("detail");
      await page.keyboard.press("Control+k");
      await topmost(".zs-palette");
      await page.getByRole("button", { name: "Zavřít hledání" }).click();
      await $(".zs-palette").waitFor({ state: "detached" });
      await topmost(".td-detail");
      await page.getByRole("button", { name: "Zavřít detail úkolu" }).click();
      await $(".td-detail").waitFor({ state: "detached" });
      await page.keyboard.press("Control+k");
      await topmost(".zs-palette");
      const close = page.getByRole("button", { name: "Zavřít hledání" });
      const box = await close.boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44);
      await snap("search");
      await close.click();
      await $(".zs-palette").waitFor({ state: "detached" });
      if (!mobile) assert.ok(await $(".zs-rail").evaluate((el) => !el.inert));
      await page
        .getByRole("button", { name: /^(Nový úkol|Přidat úkol)$/ })
        .first()
        .click();
      await ready(".nt-root .zt-dialog");
      await snap("new");
      const titleInput = $('.nt-root input[name="task-title"]');
      await titleInput.fill("Urgentně zavolat Petrovi zítra dopoledne");
      await ready(".nt-root .zt-suggestions");
      await page.getByRole("button", { name: /Petr Novák/ }).first().waitFor();
      await page.getByRole("button", { name: "Připomenout v 10:00" }).waitFor();
      await snap("smart-entry");
      if (width === 390) assert.equal(await $(".nt-root").getAttribute("data-accent"), "yellow");
      if (mobile) assert.ok(await $(".nt-root .zt-suggestions").evaluate(panel =>
        panel.scrollWidth <= panel.clientWidth + 1 &&
        [...panel.querySelectorAll("button")].every(button => button.getBoundingClientRect().height >= 44)
      ));
      await titleInput.fill("");
      assert.ok(
        await $(".nt-root .zt-dialog").evaluate((el) => {
          const canvas = document.createElement("canvas").getContext("2d");
          canvas.fillStyle = getComputedStyle(el).backgroundColor;
          canvas.fillRect(0, 0, 1, 1);
          return canvas.getImageData(0, 0, 1, 1).data[3] === 255;
        }),
      );
      await page.keyboard.press("Escape");
      await $(".nt-root .zt-dialog").waitFor({ state: "detached" });
      await go("projects", ".pj-collection-title");
      await snap("projects");
      const tabs = page.locator(".pj-collection-title .pj-tabs button");
      assert.equal(await tabs.count(), 2);
      assert.ok(
        await tabs.evaluateAll(
          (els, phone) =>
            els.every(
              (e) =>
                e.querySelector("svg").getBoundingClientRect().width >= 16 &&
                (!phone || e.clientWidth >= 44),
            ),
          mobile,
        ),
      );
      if (mobile)
        assert.ok(
          await $(".pj-collection-title").evaluate((el) => {
            const rect = (sel) => el.querySelector(sel).getBoundingClientRect();
            return (
              Math.abs(
                rect('[aria-label="Nový projekt"]').right -
                  rect(".pj-tabs").right,
              ) < 2 &&
              Math.abs(rect(".pj-search").top - rect(".pj-tabs").top) < 2
            );
          }),
          "project actions misaligned",
        );
      await tabs.last().click();
      assert.equal(await tabs.last().getAttribute("aria-pressed"), "true");
      await go("workspace-settings", ".ws-tab");
      await snap("settings");
      assert.ok(
        await page
          .locator(".ws-tab span")
          .evaluateAll((els) =>
            els.every(
              (el) =>
                el.clientHeight < 24 && el.scrollWidth <= el.clientWidth + 1,
            ),
          ),
      );
      assert.equal(await page.locator(".ws-tab").count(), 6);
      assert.ok(
        await $(".ws-settings-tabs-inner").evaluate(
          (el) => el.clientHeight <= 48 && (innerWidth < 768 || el.scrollWidth <= el.clientWidth + 1),
        ),
      );
      await go("dashboard", ".heropair");
      await snap("dashboard");
      if (width === 1024) {
        assert.equal(
          await $("#metrics").evaluate(
            (el) => getComputedStyle(el).gridTemplateColumns.split(" ").length,
          ),
          3,
        );
        assert.ok(
          await $(".heropair").evaluate(
            (el) =>
              getComputedStyle(el).gridTemplateColumns.split(" ").length === 1,
          ),
        );
      }
      await go("timeline", ".pv-status");
      await snap("plan");
      assert.ok(
        await $(".pv-project-label > span").evaluate(
          (el) =>
            getComputedStyle(el).display === "block" &&
            getComputedStyle(el).textOverflow === "ellipsis",
        ),
      );
      const status = await $(".pv-status").boundingBox();
      assert.ok(Math.min(status.width, status.height) >= (mobile ? 44 : 32));
      if (!mobile) {
        const right = page.getByRole("button", {
          name: "Posunout dny doprava",
        });
        if (
          await $(".pv-board-scroll").evaluate(
            (el) => el.scrollWidth > el.clientWidth + 1,
          )
        ) {
          await right.click();
          await page.waitForFunction(
            () => document.querySelector(".pv-board-scroll").scrollLeft > 0,
          );
        }
        assert.ok(
          await $(".pv-board-scroll").evaluate((el) => {
            const day = el.querySelector(".pv-day-column:not(.compact)");
            const last = el.querySelector(".pv-day-column:last-child");
            el.scrollLeft = el.scrollWidth;
            return (
              day.clientWidth >= 160 &&
              last.getBoundingClientRect().right <=
                el.getBoundingClientRect().right + 1
            );
          }),
        );
      }
      await go("notifications", ".zn-row-project");
      await snap("notifications");
      assert.ok(
        await page
          .locator(".zn-row-meta")
          .evaluateAll((els) =>
            els.every(
              (el) =>
                el.lastElementChild.getBoundingClientRect().right <=
                el.closest(".zn-row").getBoundingClientRect().right,
            ),
          ),
      );
      assert.deepEqual(errors, []);
      console.log(width, "OK");
    } catch (error) {
      await page.screenshot({ path: dir + "/failure-" + width + ".png" });
      throw error;
    } finally {
      await page.close();
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
