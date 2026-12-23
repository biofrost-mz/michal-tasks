// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DesignRoot } from "./DesignRoot.jsx";
import { Field } from "./Controls.jsx";
import { Calendar, DateField } from "./Calendar.jsx";
import { monthCells, moveKey } from "./calendarDays.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };

it("aplikace nikde neotevírá systémový výběr data", () => {
  const files = import.meta.glob("../**/*.jsx", { query: "?raw", import: "default", eager: true });
  const native = Object.keys(files).filter((f) => !f.includes(".test.") && /type=["'{]+(date|datetime-local|month|week)["'}]/.test(files[f]));
  expect(Object.keys(files).length).toBeGreaterThan(50);
  expect(native).toEqual([]);
});

describe("dny v kalendáři", () => {
  it("začíná pondělím a doplní sousední měsíce", () => {
    const cells = monthCells("2026-12");
    expect(cells).toHaveLength(35);
    expect(cells[0]).toEqual({ key: "2026-11-30", day: 30, outside: true });
    expect(cells[1]).toEqual({ key: "2026-12-01", day: 1, outside: false });
    expect(cells.at(-1).key).toBe("2027-01-03");
  });
  it("zvládne únor, který vyjde přesně na čtyři týdny", () => {
    expect(monthCells("2027-02")).toHaveLength(28);
  });
  it("posouvá dny přes změnu času a měsíce bez přetečení", () => {
    expect(moveKey("2026-03-28", { days: 2 })).toBe("2026-03-30");
    expect(moveKey("2026-10-24", { days: 2 })).toBe("2026-10-26");
    expect(moveKey("2026-12-31", { days: 1 })).toBe("2027-01-01");
    expect(moveKey("2026-01-31", { months: 1 })).toBe("2026-02-28");
    expect(moveKey("2028-02-29", { months: 12 })).toBe("2029-02-28");
  });
});

describe("kalendář", () => {
  let el, root;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 23, 12) });
    el = document.body.appendChild(document.createElement("div"));
    root = createRoot(el);
  });
  afterEach(() => { act(() => root.unmount()); el.remove(); vi.useRealTimers(); });
  const show = (node) => act(() => root.render(<DesignRoot>{node}</DesignRoot>));
  const button = (name) => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()) === name);
  const click = (node) => act(() => node.click());
  const press = (key, more) => act(() => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...more })));

  it("vybere den, rychlou volbu i Bez termínu", () => {
    const pick = vi.fn();
    show(<Calendar value="2026-12-29" onChange={pick} clearLabel="Bez termínu" />);
    expect(document.querySelector("[aria-pressed=true]").textContent).toBe("29");
    expect(document.querySelector("[aria-current=date]").textContent).toBe("23");
    click(button("středa 30. prosince 2026"));
    click(button("Zítra"));
    click(button("+7 dní"));
    click(button("Bez termínu"));
    expect(pick.mock.calls.flat()).toEqual(["2026-12-30", "2026-12-24", "2026-12-30", ""]);
  });
  it("bez hodnoty Bez termínu nenabízí a listuje měsíci", () => {
    show(<Calendar value="" onChange={() => {}} clearLabel="Bez termínu" />);
    expect(button("Bez termínu")).toBeUndefined();
    click(button("Další měsíc"));
    expect(el.textContent).toContain("Leden 2027");
  });
  it("nepustí dny mimo rozsah", () => {
    const pick = vi.fn();
    show(<Calendar value="" onChange={pick} min="2026-12-24" max="2026-12-28" />);
    expect(button("středa 23. prosince 2026").disabled).toBe(true);
    expect(button("Dnes").disabled).toBe(true);
    expect(button("+7 dní").disabled).toBe(true);
    click(button("čtvrtek 24. prosince 2026"));
    expect(pick).toHaveBeenCalledWith("2026-12-24");
  });
  it("ovládá se šipkami", () => {
    show(<Calendar value="2026-12-31" onChange={() => {}} />);
    act(() => document.querySelector("[aria-pressed=true]").focus());
    press("ArrowRight");
    expect(document.activeElement.getAttribute("aria-label")).toBe("pátek 1. ledna 2027");
    press("ArrowUp");
    expect(document.activeElement.getAttribute("aria-label")).toBe("pátek 25. prosince 2026");
    press("PageDown");
    expect(document.activeElement.getAttribute("aria-label")).toBe("pondělí 25. ledna 2027");
  });
  it("pole otevře kalendář, po výběru ho zavře a má název z popisku", () => {
    const pick = vi.fn();
    show(<Field label="Platnost do"><DateField value="" onChange={pick} /></Field>);
    const trigger = document.querySelector(".zt-date");
    expect(document.querySelector("label").htmlFor).toBe(trigger.id);
    click(trigger);
    expect(document.querySelector("[role=dialog]").getAttribute("aria-label")).toBe("Platnost do");
    click(button("čtvrtek 24. prosince 2026"));
    expect(pick).toHaveBeenCalledWith("2026-12-24");
    expect(document.querySelector("[role=dialog]")).toBeNull();
  });
});
