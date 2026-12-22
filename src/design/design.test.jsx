// @vitest-environment jsdom
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, it, expect, vi } from "vitest";
import { themeAttributes } from "./theme.js";
import { DesignBoundary, DesignRoot } from "./DesignRoot.jsx";
import { FeedbackProvider } from "./Feedback.jsx";
import { Field, Switch } from "./Controls.jsx";
import { useToast } from "../components/Toast.jsx";
import { useConfirm } from "../components/Confirm.jsx";
import Input from "../components/ui/Input.jsx";
import Button from "../components/ui/Button.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let el, root, notify, ask;
function Client() {
  const toast = useToast(),
    confirm = useConfirm();
  return (
    <button
      ref={(node) => {
        if (node) {
          notify = toast;
          ask = confirm;
        }
      }}
    >
      Akce
    </button>
  );
}
function render(manual = false) {
  act(() =>
    root.render(
      <DesignRoot>
        <FeedbackProvider manual={manual}>
          <Client />
        </FeedbackProvider>
      </DesignRoot>,
    ),
  );
}
beforeEach(() => {
  el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
});
afterEach(() => {
  act(() => root.unmount());
  el.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("preserves legacy values without mutating them and scopes the system fallback", () => {
  const legacy = Object.freeze({
    dk: true,
    accent: "amber",
    density: "compact",
    reducedMotion: true,
  });
  expect(themeAttributes(legacy)).toMatchObject({
    "data-mode": "dark",
    "data-accent": "amber",
    "data-density": "compact",
    "data-motion": "reduced",
  });
  expect(themeAttributes({ accent: "sky" })["data-accent"]).toBe("blue");
  expect(
    themeAttributes({ themeMode: "system", dk: false }, true)["data-mode"],
  ).toBe("dark");
  expect(
    themeAttributes({ font: "constructor", accent: "invalid", density: "abc" }),
  ).toEqual(themeAttributes());
  expect(themeAttributes(null)["data-mode"]).toBe("light");
});

it("reacts to OS changes, cleans up and leaves the document alone", () => {
  let dark = false,
    listener;
  const removeEventListener = vi.fn();
  vi.stubGlobal("matchMedia", () => ({
    matches: dark,
    addEventListener: (_, cb) => {
      listener = cb;
    },
    removeEventListener,
  }));
  act(() =>
    root.render(
      <DesignBoundary enabled fallback="old">
        new
      </DesignBoundary>,
    ),
  );
  expect(el.firstChild.dataset.mode).toBe("light");
  act(() => {
    dark = true;
    listener();
  });
  expect(el.firstChild.dataset.mode).toBe("dark");
  expect(document.documentElement.hasAttribute("data-zt")).toBe(false);
  act(() =>
    root.render(
      <DesignBoundary enabled={false} fallback="old">
        new
      </DesignBoundary>,
    ),
  );
  expect(el.textContent).toBe("old");
  expect(removeEventListener).toHaveBeenCalledWith("change", listener);
});

it("links the field name, hint and error and forwards the ref", () => {
  const ref = createRef();
  act(() =>
    root.render(
      <Field label="Název" hint="Krátký název" error="Chybí název">
        <Input ref={ref} id="name" />
      </Field>,
    ),
  );
  expect(ref.current.labels[0].textContent).toBe("Název");
  expect(ref.current.getAttribute("aria-describedby")).toBe(
    "name-hint name-error",
  );
  expect(ref.current.getAttribute("aria-invalid")).toBe("true");
});
it("prevents a second submit while loading and disables the switch", () => {
  const action = vi.fn();
  act(() =>
    root.render(
      <>
        <Button loading onClick={action}>
          Test
        </Button>
        <Switch disabled checked={false} onChange={action}>
          Akce
        </Switch>
      </>,
    ),
  );
  el.querySelectorAll("button").forEach((b) => b.click());
  expect(action).not.toHaveBeenCalled();
  expect(el.querySelector("[aria-busy=true] svg")).toBeTruthy();
});
it("coalesces repeated messages, keeps errors and respects the queue", () => {
  vi.useFakeTimers();
  render();
  act(() => {
    notify("Uloženo", "success");
    notify("Uloženo", "success");
    notify("Chyba", "error");
  });
  expect(el.querySelector("[role=status]").textContent).toBe("Uloženo");
  act(() => vi.advanceTimersByTime(5200));
  expect(el.querySelector("[role=alert]").textContent).toBe("Chyba");
  act(() => vi.advanceTimersByTime(60000));
  expect(el.querySelector("[role=alert]")).toBeTruthy();
  act(() => el.querySelector(".zt-toast button").click());
  expect(el.querySelector(".zt-toast")).toBeNull();
});
it("pauses messages while focused and when manual dismissal is on", () => {
  vi.useFakeTimers();
  render();
  act(() => notify("Zpráva"));
  const close = el.querySelector(".zt-toast button");
  act(() => close.focus());
  act(() => vi.advanceTimersByTime(6000));
  expect(close.isConnected).toBe(true);
  act(() => close.blur());
  act(() => vi.advanceTimersByTime(5200));
  expect(close.isConnected).toBe(false);
  render(true);
  act(() => notify("Ruční"));
  act(() => vi.advanceTimersByTime(60000));
  expect(el.textContent).toContain("Ruční");
});
it("does not re-run a failed undo or merge distinct actions", async () => {
  const run = vi.fn().mockRejectedValue(new Error("rollback"));
  render();
  act(() => {
    for (const label of ["První", "Druhá"])
      notify({ title: "Změna", action: { label, run } });
  });
  await act(async () => el.querySelector(".zt-toast button").click());
  expect(run).toHaveBeenCalledTimes(1);
  expect(el.querySelector("[role=alert]")).toBeTruthy();
  act(() => el.querySelector(".zt-toast button").click());
  expect(el.textContent).toContain("Druhá");
});
it("declines simultaneous confirmations and cancels pending requests on workspace change", async () => {
  render();
  let a, b;
  act(() => {
    a = ask("Opravdu?");
    b = ask("Jiná akce");
  });
  expect(await b).toBe(false);
  expect(document.querySelector("[role=dialog]")).toBeTruthy();
  act(() => root.render(null));
  expect(await a).toBe(false);
});
