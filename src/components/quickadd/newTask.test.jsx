// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
Element.prototype.scrollIntoView ??= () => {};
const h = vi.hoisted(() => ({ invoke: vi.fn(), app: null }));
vi.mock("../../services/aiService.js", () => ({ invokeAiFunction: h.invoke }));
vi.mock("../../context/AppContext.jsx", () => ({ useApp: () => h.app }));
vi.mock("../Toast.jsx", () => ({ useToast: () => vi.fn() }));
vi.mock("../../hooks/useTagAssignment.js", () => ({ useTagAssignment: () => async (task) => task }));
import { defaults, keyFor } from "../../context/workspacePreferences.js";
import QuickAdd from "../QuickAdd.jsx";
import { openQuickAdd } from "./openQuickAdd.js";

let root, el;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r)); });
const byLabel = (name) => [...document.querySelectorAll("[role=dialog] button")].find((b) => (b.getAttribute("aria-label") || b.textContent).trim().startsWith(name) && !b.closest("[hidden]"));
const click = async (name) => { const b = byLabel(name); if (!b) throw new Error("Chybí tlačítko " + name); await act(async () => b.click()); await settle(); };
const open = async (detail) => { await act(async () => window.dispatchEvent(new CustomEvent("openQuickAddModal", { detail }))); await settle(); };
const reply = (tasks) => h.invoke.mockResolvedValueOnce({ data: { result: JSON.stringify({ tasks }) }, error: null });

beforeEach(async () => {
  h.invoke.mockReset();
  h.app = {
    addTask: vi.fn((t) => ({ ...t, id: "new", persistPromise: Promise.resolve({ ok: true }) })), updateTask: vi.fn(), setTaskDetail: vi.fn(),
    addProject: vi.fn((p) => ({ ...p, id: "p-new" })), addTag: vi.fn((t) => ({ ...t, id: "g-new" })),
    projects: [{ id: "p1", name: "Dílna", status: "active", color: "#17aa84" }], tags: [{ id: "g1", name: "Rychlé", color: "#17aa84" }],
    tasks: [], isMobile: false, activeWorkspaceId: "w", userId: "u", workspaceMembers: [], uiSettings: {},
  };
  el = document.body.appendChild(document.createElement("div"));
  root = createRoot(el);
  await act(async () => root.render(<QuickAdd />));
});
afterEach(async () => { await act(async () => root.unmount()); el.remove(); });

it("hvězdičky doplní prázdná pole, označí je a návrh jde zrušit", async () => {
  await open({ title: "Natřít plot" });
  reply([{ title: "Jiný název", suggestedProject: "Dílna", priority: "high", dueDate: "2027-03-01", suggestedTags: ["Rychlé"], subtasks: ["Koupit barvu"] }]);
  await click("Doplnit pomocí AI");
  expect(h.invoke.mock.calls[0][1].body).toMatchObject({ action: "draft_task", text: "Natřít plot" });
  expect(document.querySelector('input[name="task-title"]').value).toBe("Natřít plot");
  expect(byLabel("Projekt: Dílna").dataset.ai).toBe("true");
  expect(byLabel("Priorita: Vysoká").dataset.ai).toBe("true");
  await click("Zrušit návrh");
  expect(byLabel("Projekt: Dílna")).toBeUndefined();
  await click("Založit úkol");
  expect(h.app.addTask.mock.calls[0][0]).toMatchObject({ title: "Natřít plot", projectId: null, priority: null, dueDate: null, subtasks: [] });
});

it("ruční změna se při zrušení návrhu nevrátí", async () => {
  await open({ title: "Natřít plot" });
  reply([{ title: "x", suggestedProject: "Dílna", priority: "high" }]);
  await click("Doplnit pomocí AI");
  await click("Priorita: Vysoká");
  await click("Nízká");
  expect(byLabel("Priorita: Nízká").dataset.ai).toBeUndefined();
  await click("Zrušit návrh");
  expect(byLabel("Priorita: Nízká")).toBeTruthy();
});

it("více návrhů i možná duplicita jde do kontroly", async () => {
  await open({ title: "Dvě věci" });
  reply([{ title: "První" }, { title: "Druhá" }]);
  await click("Doplnit pomocí AI");
  expect(document.querySelector("[role=dialog]").textContent).toContain("Návrh úkolů z AI");
  expect(h.app.addTask).not.toHaveBeenCalled();
});

it("odpověď, která přijde po zavření, nový úkol nezmění", async () => {
  let done;
  h.invoke.mockReturnValueOnce(new Promise((r) => { done = r; }));
  await open({ title: "Starý" });
  await click("Doplnit pomocí AI");
  await click("Zavřít");
  await click("Zahodit");
  await open({ title: "Nový" });
  await act(async () => done({ data: { result: JSON.stringify({ tasks: [{ title: "Starý", priority: "high" }] }) }, error: null }));
  await settle();
  expect(byLabel("Priorita: Vysoká")).toBeUndefined();
  expect(byLabel("Doplnit pomocí AI").disabled).toBe(false);
});

it("Přehled okno předvyplní a rychlé pole se smaže až po založení", async () => {
  const onCreated = vi.fn();
  await open({ title: "Zavolat zítra", fields: { projectId: "p1", dueDate: "2027-01-05", priority: "low", tagIds: ["g1"], remindAt: "2027-01-05T08:00:00.000Z" }, onCreated });
  expect(document.querySelector('input[name="task-title"]').value).toBe("Zavolat zítra");
  expect(onCreated).not.toHaveBeenCalled();
  await click("Založit úkol");
  expect(h.app.addTask.mock.calls[0][0]).toMatchObject({ title: "Zavolat zítra", projectId: "p1", dueDate: "2027-01-05", priority: "low", tagIds: ["g1"], remindAt: "2027-01-05T08:00:00.000Z" });
  expect(onCreated).toHaveBeenCalledOnce();
});

it("odhad a opakování se uloží, výběr se vrátí do stejného okna", async () => {
  await open({ title: "Zalít kytky" });
  await click("Další možnosti");
  await click("Opakování");
  expect(document.querySelectorAll("[role=dialog]")).toHaveLength(1);
  await click("Každý týden");
  await click("Odhad");
  await click("30 min");
  await click("Další možnosti");
  expect(byLabel("Odhad")).toBeUndefined();
  expect(byLabel("Další možnosti").textContent).toContain("30 min · Každý týden");
  await click("Založit úkol");
  expect(h.app.addTask.mock.calls[0][0]).toMatchObject({ recurrence: "weekly", estimateMinutes: 30 });
});

const typeTitle = (text) => act(async () => {
  const input = document.querySelector('input[name="task-title"]');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, text);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
const blurTitle = () => act(async () => { document.querySelector('input[name="task-title"]').dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
const titleValue = () => document.querySelector('input[name="task-title"]').value;

it("bez potvrzení se z části dne nestane připomínka", async () => {
  await open({});
  await typeTitle("Zavolat Petrovi zítra dopoledne");
  expect(byLabel("Připomenout v 10:00")).toBeTruthy();
  await click("Založit úkol");
  expect(h.app.addTask.mock.calls[0][0]).toMatchObject({
    title: "Zavolat Petrovi dopoledne", remindAt: null, priority: null,
  });
});

it("čas dne a naléhavost nabídne až k potvrzení", async () => {
  await open({});
  await typeTitle("Urgentně zavolat Petrovi zítra dopoledne");
  expect(byLabel("Termín: Zítra")).toBeTruthy();
  await blurTitle();
  await click("Připomenout v 10:00");
  await click("Vysoká priorita");
  await click("Založit úkol");
  const saved = h.app.addTask.mock.calls[0][0];
  expect(saved.priority).toBe("high");
  expect(new Date(saved.remindAt).getHours()).toBe(10);
});

it("psaný název rozpozná termín, prioritu, projekt i štítek a uloží se bez nich", async () => {
  await open({});
  await typeTitle("Zavolat Petrovi zítra !vysoka @dilna #rychle");
  expect(byLabel("Termín: Zítra")).toBeTruthy();
  expect(byLabel("Priorita: Vysoká")).toBeTruthy();
  expect(titleValue()).toContain("zítra");
  await click("Založit úkol");
  const { title, dueDate, priority, projectId, tagIds } = h.app.addTask.mock.calls[0][0];
  expect({ title, priority, projectId, tagIds }).toEqual({ title: "Zavolat Petrovi", priority: "high", projectId: "p1", tagIds: ["g1"] });
  expect(dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

it("po opuštění názvu se rozpoznaný text uklidí a ruční volba termínu má přednost", async () => {
  await open({});
  await typeTitle("Zavolat zítra");
  await blurTitle();
  expect(titleValue()).toBe("Zavolat");
  await click("Termín: Zítra");
  await click("Bez termínu");
  await typeTitle("Zavolat zítra");
  await click("Založit úkol");
  expect(h.app.addTask.mock.calls[0][0]).toMatchObject({ title: "Zavolat zítra", dueDate: null });
});

it("samotné datum zůstane názvem a předvyplněný název se nemění", async () => {
  await open({ title: "Zpráva 15.12.", fields: {} });
  await click("Založit úkol");
  expect(h.app.addTask.mock.calls[0][0]).toMatchObject({ title: "Zpráva 15.12.", dueDate: null });
  await open({});
  await typeTitle("zítra");
  await click("Založit úkol");
  expect(h.app.addTask.mock.calls[1][0]).toMatchObject({ title: "zítra", dueDate: null });
});

it("Založit a další nechá okno otevřené, ponechá projekt a vyčistí zbytek", async () => {
  await open({ title: "První", fields: { projectId: "p1", priority: "high" } });
  await click("Založit a další");
  expect(h.app.addTask).toHaveBeenCalledOnce();
  expect(titleValue()).toBe("");
  expect(byLabel("Projekt: Dílna")).toBeTruthy();
  expect(byLabel("Priorita: Vysoká")).toBeUndefined();
  expect(document.querySelector("[role=status]").textContent).toContain("První");
  await typeTitle("Druhý");
  await click("Založit úkol");
  expect(h.app.addTask.mock.calls[1][0]).toMatchObject({ title: "Druhý", projectId: "p1", priority: null });
  expect(document.querySelector("[role=dialog]")).toBeNull();
});

it("stav Čekám se rovnou zeptá, na koho", async () => {
  await open({ title: "Smlouva" });
  await click("Další možnosti");
  await click("Stav");
  await click("Čekám");
  const input = document.querySelector('input[name="waiting-for"]');
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "Eva Malá");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click("Hotovo");
  expect(byLabel("Čekám na: Eva Malá")).toBeTruthy();
  await click("Založit úkol");
  expect(h.app.addTask.mock.calls[0][0]).toMatchObject({ status: "waiting", waitingFor: "Eva Malá" });
});

it("klepnutí na plus se neztratí, když se stránka teprve načítá", async () => {
  await act(async () => root.unmount());
  openQuickAdd();
  root = createRoot(el);
  await act(async () => root.render(<QuickAdd />));
  await settle();
  expect(document.querySelectorAll("[role=dialog]")).toHaveLength(1);
  await click("Zavřít");
  await act(async () => root.unmount());
  root = createRoot(el);
  await act(async () => root.render(<QuickAdd />));
  expect(document.querySelector("[role=dialog]")).toBeNull();
});

it("lokální doporučení doplní úkol až na vyžádání, bez volání AI", async () => {
  h.app.tasks = [1,2].map(id => ({ id, workspaceId:"w", createdBy:"u", projectId:"p1", title:"Natřít plot", status:"done", tagIds:["g1"], subtasks:[{text:"Koupit barvu"}] }));
  await open({});
  await typeTitle("Natrit plot u domu");
  expect(byLabel("Projekt: Dílna")).toBeUndefined();
  await click("Použít vše");
  await click("Založit úkol");
  expect(h.invoke).not.toHaveBeenCalled();
  expect(h.app.addTask.mock.calls[0][0]).toMatchObject({title:"Natrit plot u domu",projectId:"p1",tagIds:["g1"],subtasks:[{text:"Koupit barvu",done:false}]});
});

it("při otevření duplicity chrání rozepsaný úkol", async () => {
  h.app.tasks = [{ id:"existing", title:"Odeslat nabídku", status:"doing", workspaceId:"w" }];
  await open({title:"Odeslat nabidku"});
  await click("Otevřít úkol");
  expect(h.app.setTaskDetail).not.toHaveBeenCalled();
  await click("Zahodit a otevřít");
  expect(h.app.setTaskDetail).toHaveBeenCalledWith("existing");
  expect(h.app.addTask).not.toHaveBeenCalled();
});

it("po zapnutí přidá kontext projektu jen na žádost a neuloží jej do názvu", async () => {
  const key = keyFor("u","w");
  localStorage.setItem(key, JSON.stringify({ ...defaults, ai:{ ...defaults.ai, entryHistory:true } }));
  try {
    h.app.tasks = [{ id:"past", title:"Natřít stůl", projectId:"p1", status:"done", workspaceId:"w", createdBy:"u", subtasks:[{text:"Obrousit"}] }];
    await open({title:"Natřít plot", fields:{projectId:"p1"}});
    expect(h.invoke).not.toHaveBeenCalled();
    reply([{ title:"Natřít plot", subtasks:["Obrousit"] }]);
    await click("Doplnit pomocí AI");
    expect(h.invoke.mock.calls[0][1].body.text).toContain("Natřít stůl");
    await click("Založit úkol");
    expect(h.app.addTask.mock.calls[0][0]).toMatchObject({title:"Natřít plot",projectId:"p1",subtasks:[{text:"Obrousit"}]});
  } finally { localStorage.removeItem(key); }
});
