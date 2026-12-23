import { describe, expect, it } from "vitest";
import { addToast, confirmText, toastDuration, toToast } from "./toastQueue.js";

describe("fronta hlášek", () => {
  it("přijme text i objekt s popisem a akcí", () => {
    expect(toToast("Uloženo", "success")).toMatchObject({ title: "Uloženo", type: "success" });
    const run = () => {};
    expect(toToast({ title: "Hotovo", type: "success", action: { label: "Zpět", run } })).toMatchObject({ title: "Hotovo", action: { label: "Zpět", run } });
    expect(toToast("x", "nesmysl").type).toBe("info");
    expect(toToast({ title: "Pozor" }, "warning").type).toBe("warning");
  });
  it("stejnou hlášku neopakuje, jen ji obnoví; akce se nikdy neslučují", () => {
    const a = { ...toToast("Uloženo", "success"), id: 1 };
    const b = { ...toToast("Uloženo", "success"), id: 2 };
    expect(addToast([a], b)).toEqual([b]);
    const undo = (id) => ({ ...toToast({ title: "Hotovo", action: { label: "Zpět", run() {} } }), id });
    expect(addToast([undo(1)], undo(2)).map((t) => t.id)).toEqual([1, 2]);
  });
  it("ukáže nejvýš tři a chybu nevytlačí potvrzení", () => {
    const list = [["Chyba", "error"], ["1", "success"], ["2", "success"], ["3", "success"]]
      .map(([t, type], id) => ({ ...toToast(t, type), id })).reduce(addToast, []);
    expect(list.map((t) => t.title)).toEqual(["Chyba", "2", "3"]);
  });
  it("chyba a hláška s akcí zůstanou déle než potvrzení", () => {
    const d = (m, t) => toastDuration(toToast(m, t));
    expect(d("Uloženo", "success")).toBeLessThan(d("Pozor", "warning"));
    expect(d({ title: "Hotovo", action: { label: "Zpět" } }, "success")).toBeGreaterThanOrEqual(6000);
    expect(d("Nešlo to", "error")).toBeGreaterThanOrEqual(8000);
  });
});

describe("text potvrzení", () => {
  it("otázka je nadpis a zbytek vysvětlení", () => {
    expect(confirmText("Přesunout projekt do koše? Úkoly zůstanou propojené.")).toEqual({ title: "Přesunout projekt do koše?", description: "Úkoly zůstanou propojené." });
    expect(confirmText("Odhlásit se?")).toEqual({ title: "Odhlásit se?", description: "" });
  });
  it("vlastní nadpis a dlouhý název zůstanou v textu", () => {
    expect(confirmText("Opravdu?", "Koš")).toEqual({ title: "Koš", description: "Opravdu?" });
    const long = `Smazat položku „${"a".repeat(120)}“?`;
    expect(confirmText(long)).toEqual({ title: "Potvrdit akci", description: long });
  });
});
