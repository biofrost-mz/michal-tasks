// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DesignRoot } from "../../design/DesignRoot.jsx";
import QuickPromoteDialog from "./QuickPromoteDialog.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView ??= () => {};
let root, el, save;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r)); });
const find = (name) => [...document.querySelectorAll("[role=dialog] button")].find((b) => (b.getAttribute("aria-label") || b.textContent).trim().startsWith(name) && !b.closest("[hidden]"));
const click = async (name) => { const b = find(name); if (!b) throw new Error("Chybí tlačítko " + name); await act(async () => b.click()); await settle(); };

beforeEach(async () => {
  save = vi.fn();
  el = document.body.appendChild(document.createElement("div"));
  root = createRoot(el);
  await act(async () => root.render(
    <DesignRoot><QuickPromoteDialog todo={{ id: "q1", text: "Koupit barvu", tags: ["rychle"], priority: "low" }}
      projects={[{ id: "p1", name: "Dílna", status: "active" }]} tags={[{ id: "g1", name: "Rychlé" }, { id: "g2", name: "Doma" }]} members={[]} onClose={() => {}} onPromote={save} /></DesignRoot>,
  ));
  await settle();
});
afterEach(async () => { await act(async () => root.unmount()); el.remove(); });

it("převede položku s hodnotami vybranými ve stejné mřížce jako Nový úkol", async () => {
  expect(find("Priorita: Nízká")).toBeTruthy();
  expect(find("Štítky: Rychlé")).toBeTruthy();
  await click("Projekt");
  await click("Dílna");
  await click("Štítky");
  await click("Doma");
  await click("Zpět");
  await click("Další možnosti");
  await click("Opakování");
  await click("Každý týden");
  await click("Připomínka");
  await click("Zítra");
  await click("Vytvořit úkol");
  expect(save.mock.calls[0][0]).toMatchObject({ id: "q1", text: "Koupit barvu", priority: "low" });
  expect(save.mock.calls[0][1]).toMatchObject({ projectId: "p1", tagIds: ["g1", "g2"], recurrence: "weekly", remindAt: expect.any(String), status: "todo" });
});
