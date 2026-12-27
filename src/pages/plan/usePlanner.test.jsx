// @vitest-environment jsdom
import React, { act, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const { server, toast } = vi.hoisted(() => ({ server: {}, toast: vi.fn() }));
vi.mock("../../components/Toast.jsx", () => ({ useToast: () => toast }));
vi.mock("../../services/workPlanService.js", () => ({
  fetchPlan: vi.fn(() => server.wait.then(() => ({ plan: { dates: {} }, revision: 1 }))),
  savePlan: vi.fn(async (_scope, changes) => {
    if (server.broken) throw new Error("conflict");
    const plan = structuredClone(server.plan || { dates: {} });
    for (const { item, after } of changes) {
      if (after) plan.dates[item] = after;
      else delete plan.dates[item];
    }
    server.plan = plan;
    return { plan, revision: ++server.revision };
  }),
}));
import { usePlanner } from "./usePlanner.js";

let root, planner, other, open;
const app = { userId: "u", activeWorkspaceId: "w" + Math.random(), canEditContent: true, tasks: [{ id: "a", status: "waiting" }], updateTask: vi.fn() };
function Page() { const value = usePlanner(app); useLayoutEffect(() => { planner = value; }); return null; }
function Detail() { const value = usePlanner(app); useLayoutEffect(() => { other = value; }); return null; }
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 150)); });
beforeEach(async () => {
  Object.assign(server, { revision: 1, plan: null, broken: false, wait: new Promise((r) => { open = r; }) });
  toast.mockReset(); app.updateTask.mockReset();
  root = createRoot(document.createElement("div"));
  await act(async () => { root.render(<><Page /><Detail /></>); });
});
afterEach(() => act(async () => root.unmount()));

it("dvě změny rychle po sobě se uloží obě a vidí je i druhé místo", async () => {
  open(); await settle();
  await act(async () => { planner.schedule([{ id: "a", date: "2026-12-24" }]); planner.schedule([{ id: "b", date: "2026-12-25" }]); });
  await settle();
  expect(server.plan.dates.a.date).toBe("2026-12-24");
  expect(server.plan.dates.b.date).toBe("2026-12-25");
  expect(other.plan.dates.b.date).toBe("2026-12-25");
  // Druhé místo navazuje na uloženou verzi, ne na svou starou.
  await act(async () => { await other.schedule([{ id: "c", date: "2026-12-26" }]); });
  expect(Object.keys(server.plan.dates)).toEqual(["a", "b", "c"]);
  expect(planner.plan.dates.c.date).toBe("2026-12-26");
});
it("klepnutí před načtením plánu se neztratí", async () => {
  await act(async () => { planner.schedule([{ id: "a", date: "2026-12-24" }]); });
  expect(planner.plan.dates.a.date).toBe("2026-12-24");
  open(); await settle(); await settle();
  expect(server.plan.dates.a.date).toBe("2026-12-24");
});
it("vrácení obnoví den i stav úkolu", async () => {
  open(); await settle();
  await act(async () => { await planner.schedule([{ id: "a", date: "2026-12-24" }], { title: "Dnes", patches: { a: { status: "todo" } } }); });
  await act(async () => { await toast.mock.calls[0][0].action.run(); });
  expect(server.plan.dates.a).toBeUndefined();
  expect(app.updateTask).toHaveBeenLastCalledWith("a", { status: "waiting" }, { silent: true });
});
it("neuložená změna se vrátí zpátky a ohlásí", async () => {
  open(); await settle();
  server.broken = true;
  await act(async () => { await planner.schedule([{ id: "a", date: "2026-12-24" }], { title: "Dnes" }); });
  await settle();
  expect(planner.plan.dates.a).toBeUndefined();
  expect(toast).toHaveBeenCalledTimes(1);
  expect(toast.mock.calls[0][1]).toBe("error");
});
it("po novém otevření ukáže poslední plán hned, bez čekání na server", async () => {
  open(); await settle();
  await act(async () => { await planner.schedule([{ id: "a", date: "2026-12-24" }]); });
  await act(async () => root.unmount());
  vi.resetModules(); // jako nové spuštění aplikace
  const fresh = await import("./usePlanner.js");
  server.wait = new Promise(() => {});
  function Again() { const value = fresh.usePlanner(app); useLayoutEffect(() => { planner = value; }); return null; }
  root = createRoot(document.createElement("div"));
  await act(async () => { root.render(<Again />); });
  expect(planner.plan.dates.a.date).toBe("2026-12-24");
});
