// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DesignRoot } from "../../design/DesignRoot.jsx";
import { Dialog } from "../../design/Controls.jsx";
import { Editor } from "./tasks.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView ??= () => {};
let root, el, save, update;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r)); });
const find = (name) => [...document.querySelectorAll("[role=dialog] button")].find((b) => (b.getAttribute("aria-label") || b.textContent).trim().startsWith(name) && !b.closest("[hidden]"));
const click = async (name) => { const b = find(name); if (!b) throw new Error("Chybí tlačítko " + name); await act(async () => b.click()); await settle(); };
const task = { id: "t1", title: "Natřít plot", desc: "", p: 0, due: "", priority: "none", status: "todo", min: 0, steps: [], tags: ["Doma"] };

beforeEach(async () => {
  save = vi.fn();
  update = vi.fn(async (v) => (v.newTag ? { id: "g3", ...v.newTag } : null));
  const data = { tasks: [], projects: [{ id: "p1", name: "Dílna", status: "active", color: "#17aa84" }], customTags: [{ id: "g1", name: "Doma", color: "#17aa84" }, { id: "g2", name: "Staré", color: "#17aa84", archived: true }], detail: vi.fn() };
  el = document.body.appendChild(document.createElement("div"));
  root = createRoot(el);
  await act(async () => root.render(<DesignRoot><Dialog open title="Upravit úkol" onClose={() => {}}><Editor data={data} save={save} t={task} back={() => {}} update={update} /></Dialog></DesignRoot>));
  await settle();
});
afterEach(async () => { await act(async () => root.unmount()); el.remove(); });

it("upraví úkol ve společné mřížce a předá jen názvy polí Přehledu", async () => {
  await click("Projekt");
  await click("Dílna");
  await click("Priorita");
  await click("Vysoká");
  await click("Další možnosti");
  await click("Odhad");
  await click("30 min");
  await click("Uložit úkol");
  expect(save.mock.calls[0][0]).toMatchObject({ title: "Natřít plot", p: "p1", priority: "high", min: 30, tags: ["Doma"], status: "todo" });
  expect(save.mock.calls[0][1]).toBe(task);
});

it("tlačítka okna jsou v pevné patičce a odesílají formulář", () => {
  expect(find("Uložit úkol").closest(".zt-actions")).toBeTruthy();
});
