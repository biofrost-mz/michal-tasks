// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useTaskLink } from "./useTaskLink.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root, props, worker;
function Probe(p) { useTaskLink(p); return null; }
const render = (over) => act(async () => { props = { ...props, ...over }; root.render(<Probe {...props} />); await new Promise((r) => setTimeout(r, 5)); });
beforeEach(() => {
  worker = new EventTarget();
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: worker });
  window.history.replaceState(null, "", "/#tasks");
  root = createRoot(document.createElement("div"));
  props = { loaded: true, tasks: [{ id: "a" }], refreshSilently: vi.fn(async () => true), setTaskDetail: vi.fn(), onMissing: vi.fn() };
});
afterEach(() => act(async () => root.unmount()));
const click = async (url) => {
  await act(async () => { worker.dispatchEvent(Object.assign(new Event("message"), { data: { type: "OPEN_LINK", url } })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
};

it("otevře úkol v běžící aplikaci", async () => {
  await render();
  await click("/?task=a");
  expect(props.setTaskDetail).toHaveBeenCalledExactlyOnceWith("a");
});
it("adresu při startu použije jednou a uklidí, stránku v ní nechá", async () => {
  window.history.replaceState(null, "", "/?task=a#tasks");
  await render({ loaded: false });
  expect(props.setTaskDetail).not.toHaveBeenCalled();
  await render({ loaded: true });
  expect(props.setTaskDetail).toHaveBeenCalledExactlyOnceWith("a");
  expect(window.location.search + window.location.hash).toBe("#tasks");
});
it("neznámý úkol nejdřív dotáhne ze serveru", async () => {
  props.refreshSilently = vi.fn(async () => { props.tasks = [{ id: "a" }, { id: "b" }]; root.render(<Probe {...props} />); return true; });
  await render();
  await click("/?task=b");
  expect(props.setTaskDetail).toHaveBeenCalledExactlyOnceWith("b");
  expect(props.onMissing).not.toHaveBeenCalled();
});
it("bez spojení netvrdí, že úkol neexistuje", async () => {
  await render({ refreshSilently: vi.fn(async () => false) });
  await click("/?task=nic");
  expect(props.onMissing).toHaveBeenCalledExactlyOnceWith(false);
});
it("když úkol neexistuje, řekne to", async () => {
  await render();
  await click("/?task=nic");
  expect(props.onMissing).toHaveBeenCalledExactlyOnceWith(true);
  expect(props.setTaskDetail).not.toHaveBeenCalled();
});
