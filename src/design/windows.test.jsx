// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DesignRoot } from "./DesignRoot.jsx";
import { Dialog } from "./Controls.jsx";
import { ActionList, ChoiceList } from "./Choices.jsx";
import DetailSheet from "../components/task-drawer/DetailSheet.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let el, root;
beforeEach(() => {
  el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
});
afterEach(() => {
  act(() => root.unmount());
  el.remove();
});
const okna = () => [...document.querySelectorAll("[role=dialog]")];
const nazev = (okno) => document.getElementById(okno.getAttribute("aria-labelledby")).textContent;
const klik = (label) => act(() => document.querySelector(`[aria-label="${label}"]`).click());

function Formular({ zavrit }) {
  const [vyber, setVyber] = useState(false);
  return (
    <DesignRoot className="stranka" settings={{ dk: true }}>
      <Dialog open title="Formulář" onClose={zavrit} footer={<button>Uložit</button>}>
        <input aria-label="Název" defaultValue="" />
        <button aria-label="Otevřít výběr" onClick={() => setVyber(true)}>Stav</button>
        {vyber && (
          <Dialog open title="Stav" onClose={() => setVyber(false)}><p>Možnosti</p></Dialog>
        )}
      </Dialog>
    </DesignRoot>
  );
}

it("vykreslí okno mimo stránku a zachová její vzhled", () => {
  act(() => root.render(<Formular zavrit={() => {}} />));
  expect(okna()).toHaveLength(1);
  expect(el.contains(okna()[0])).toBe(false);
  const host = okna()[0].closest("[data-zt]");
  expect(host.classList.contains("stranka")).toBe(true);
  expect(host.dataset.mode).toBe("dark");
});

it("vnořené okno je další stránka téhož okna a rozepsaný formulář zůstane", () => {
  const zavrit = vi.fn();
  act(() => root.render(<Formular zavrit={zavrit} />));
  document.querySelector("[aria-label=Název]").value = "Rozepsáno";
  klik("Otevřít výběr");
  expect(okna()).toHaveLength(1);
  expect(nazev(okna()[0])).toBe("Stav");
  klik("Zpět");
  expect(nazev(okna()[0])).toBe("Formulář");
  expect(document.querySelector("[aria-label=Název]").value).toBe("Rozepsáno");
  expect(zavrit).not.toHaveBeenCalled();
});

it("Escape se nejdřív vrátí z výběru, teprve potom zavře okno", () => {
  const zavrit = vi.fn();
  act(() => root.render(<Formular zavrit={zavrit} />));
  klik("Otevřít výběr");
  const esc = () => act(() => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
  esc();
  expect(nazev(okna()[0])).toBe("Formulář");
  expect(zavrit).not.toHaveBeenCalled();
  esc();
  expect(zavrit).toHaveBeenCalledTimes(1);
});

it("výběr ukáže piktogram, označí volbu a předá hodnotu", () => {
  const zmena = vi.fn();
  act(() => root.render(
    <ChoiceList label="Priorita" value="low" onChange={zmena} options={[
      { value: "low", label: "Nízká", icon: <svg data-ikona /> },
      { value: "it", label: "IT", dot: "#e0a512" },
    ]} />,
  ));
  const [a, b] = el.querySelectorAll("[role=option]");
  expect(a.querySelector("[data-ikona]")).toBeTruthy();
  expect(b.querySelector(".zt-option-dot")).toBeTruthy();
  expect([a, b].map((x) => x.getAttribute("aria-selected"))).toEqual(["true", "false"]);
  act(() => b.click());
  expect(zmena).toHaveBeenCalledWith("it");
});

it("dlouhý výběr jde prohledat bez diakritiky", () => {
  act(() => root.render(
    <ChoiceList label="Projekt" search="Hledat projekt" value="" onChange={() => {}} options={[
      { value: "1", label: "Zahrada" }, { value: "2", label: "Účetnictví" },
      { value: "new", label: "Nový projekt", keepOnSearch: true },
    ]} />,
  ));
  const input = el.querySelector("[type=search]");
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "ucet");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect([...el.querySelectorAll("[role=option]")].map((x) => x.textContent)).toEqual(["Účetnictví", "Nový projekt"]);
});

it("mazání je v akcích oddělené od ostatních", () => {
  act(() => root.render(
    <ActionList actions={[{ label: "Upravit" }, { label: "Smazat", danger: true }, { label: "Duplikovat" }, null]} />,
  ));
  const skupiny = [...el.querySelectorAll(".zt-actionlist")].map((s) => [...s.querySelectorAll("button")].map((b) => b.textContent));
  expect(skupiny).toEqual([["Upravit", "Duplikovat"], ["Smazat"]]);
});

it("list v detailu úkolu je stejné okno a umí krok zpět", () => {
  const zpet = vi.fn();
  act(() => root.render(<DesignRoot><DetailSheet open title="Opakování" onBack={zpet} onClose={() => {}}>Obsah</DetailSheet></DesignRoot>));
  expect(okna()[0].classList.contains("zt-dialog")).toBe(true);
  klik("Zpět");
  expect(zpet).toHaveBeenCalled();
});

it("stránka s výběrem zaměří vybranou možnost, takže funguje klávesnice", () => {
  act(() => root.render(
    <DesignRoot settings={{}}>
      <Dialog open title="Připomínka" onClose={() => {}}>
        <Dialog open title="Čas" onClose={() => {}}>
          <ChoiceList label="Čas" value="b" onChange={() => {}} options={["a", "b", "c"].map((v) => ({ value: v, label: v }))} />
        </Dialog>
      </Dialog>
    </DesignRoot>,
  ));
  expect(document.activeElement.textContent).toBe("b");
  act(() => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true })));
  expect(document.activeElement.textContent).toBe("c");
});
