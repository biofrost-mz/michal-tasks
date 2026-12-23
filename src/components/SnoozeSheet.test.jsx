// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const h = vi.hoisted(() => ({ updateTask: vi.fn() }));
vi.mock("../context/AppContext.jsx", () => ({ useApp: () => ({ updateTask: h.updateTask, uiSettings: {} }) }));
import SnoozeSheet from "./SnoozeSheet.jsx";

it("úkol jde odložit na vlastní datum a vrátit zpět", async () => {
  const onSnoozed = vi.fn(), onClose = vi.fn();
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<SnoozeSheet taskId="t1" task={{ title: "Úkol", dueDate: "2027-01-01" }} onSnoozed={onSnoozed} onClose={onClose} />));
  const click = (name) => act(async () => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent) === name).click());
  await click("Další měsíc");
  await click("Další měsíc");
  await click("pondělí 15. března 2027");
  expect(h.updateTask).toHaveBeenCalledWith("t1", { dueDate: "2027-03-15" }, { silent: true });
  expect(onSnoozed.mock.calls[0][0]).toMatchObject({ previousDueDate: "2027-01-01", nextDueDate: "2027-03-15" });
  expect(onClose).toHaveBeenCalledOnce();
  await act(async () => root.unmount());
});
