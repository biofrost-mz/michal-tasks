// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import NoteAssistant from "./NoteAssistant.jsx";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("../../services/aiService.js", () => ({ invokeAiTaskAssist: invoke }));
vi.mock("../../components/Toast.jsx", () => ({ useToast: () => vi.fn() }));
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let box, root, props;
const show = (over) => act(async () => { props = { ...props, ...over }; root.render(<NoteAssistant {...props} />); });
const press = (label) => act(async () => { [...box.querySelectorAll("button")].find((b) => b.textContent.includes(label)).click(); });
beforeEach(() => {
  invoke.mockReset();
  box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  props = { enabled: true, getNote: () => ({ title: "Chata", content: "Koupit dveře" }), onAppend: vi.fn(), onTasks: vi.fn() };
});
afterEach(async () => { await act(async () => root.unmount()); box.remove(); });

it("pošle obsah poznámky AI a do poznámky přidá až po potvrzení, bez nebezpečného HTML", async () => {
  invoke.mockResolvedValue({ data: { result: "- **dveře**\n<img src=x onerror=alert(1)>" }, error: null });
  await show();
  await press("Do odrážek");
  expect(invoke).toHaveBeenCalledWith({ action: "note_summary_bullet", note: { title: "Chata", content: "Koupit dveře" } });
  expect(props.onAppend).not.toHaveBeenCalled();
  await press("Přidat na konec");
  const html = props.onAppend.mock.calls[0][0];
  expect(html).toContain("dveře");
  const parsed = new DOMParser().parseFromString(html, "text/html");
  expect(parsed.querySelector("[onerror]")).toBeNull();
});
it("z nalezených úkolů přidá jen vybrané", async () => {
  invoke.mockResolvedValue({ data: { result: '["Koupit dveře","Zavolat tesaři"]' }, error: null });
  await show();
  await press("Najít úkoly");
  await act(async () => box.querySelector("input[type=checkbox]").click());
  await press("Přidat úkoly");
  expect(props.onTasks).toHaveBeenCalledWith(["Zavolat tesaři"]);
});
it("chybu vysvětlí, prázdnou poznámku neposílá a vypnutou AI nenabídne", async () => {
  invoke.mockResolvedValue({ data: null, error: new TypeError("Failed to fetch") });
  await show();
  await press("Shrnout");
  expect(box.querySelector(".ta-proposal")).toBeNull();
  expect(box.textContent.length).toBeGreaterThan(60);
  invoke.mockClear();
  await show({ getNote: () => ({ title: "", content: " " }) });
  await press("Shrnout");
  expect(invoke).not.toHaveBeenCalled();
  await show({ enabled: false });
  expect(box.querySelectorAll("button")).toHaveLength(0);
});
