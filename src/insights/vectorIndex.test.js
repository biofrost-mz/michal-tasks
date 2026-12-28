import { it, expect } from "vitest";
import { vectorIndex, nearest } from "./vectorIndex.js";
import { ranked } from "./intelligence.js";

const samples = [
  ["Vyřídit faktury za březen", "splatnost"],
  ["Opravit kontaktní formulář", "nefunguje"],
  ["Připravit logo", "vizuální identita"],
  ["Nafotit produkty", "snímky"],
  ["Zveřejnit stránky", "nasazení webu"],
  ["Podepsat smlouvu", "kontrakt"],
  ["Prodloužit termín", "deadline"],
  ["Spustit kampaň", "marketing"],
  ["Vytisknout letáky", "polygrafie"],
  ["Vytvořit dokumentaci", "návod"],
  ["Zavolat klientovi", "telefon"],
  ["Domluvit schůzku", "porada"],
  ["Zpracovat kalkulaci", "nabídka"],
  ["Zkontrolovat přihlášení", "login"],
  ["Nahrát soubor", "příloha"],
  ["Připravit brožuru", "brozurra"],
];
const make = (title, i) => ({
  title,
  text: title,
  key: "task/" + i,
  type: "task",
});
const items = samples.map(([title], i) => make(title, i));
const index = vectorIndex(items);
it("porovná stejnou sadu českých dotazů s řazením 3.20", () => {
  const score = (search) =>
    samples.filter(([, q], i) => search(q)[0]?.key === items[i].key).length;
  const baseline = score((q) => ranked(items, q)),
    current = score((q) => nearest(index, q));

  expect(current).toBeGreaterThan(baseline);
  expect(current).toBeGreaterThanOrEqual(14);
});
it("udrží přesný název na prvním místě a nezaměňuje náhodný fragment", () => {
  expect(nearest(index, "Připravit logo")[0].key).toBe("task/2");
  expect(nearest(index, "lyžování")).toEqual([]);
  expect(nearest(index, "vo")).toEqual([]);
});
it("použije opakovanou vazbu v korpusu a nepočítá části téhož zápisu dvakrát", () => {
  const docs = [
    "Orion tisk katalogu",
    "Orion tisk pozvánek",
    "Tisk plakátů",
  ].map(make);
  const hits = nearest(vectorIndex(docs), "Orion");
  expect(hits.find((x) => x.key === "task/2")?.reason).toContain("souvislost");
  docs[0].key = "passage/n/330";
  docs[1].key = "passage/n/660";
  expect(
    nearest(vectorIndex(docs), "Orion").some((x) => x.key === "task/2"),
  ).toBe(false);
});
it("nezahrne paměť, data z předchozího indexu ani odstraněné položky", () => {
  const secret = { ...make("Soukromá poznámka", 1), type: "memory" };
  const next = vectorIndex([secret, items[0]]);
  expect(nearest(next, "soukromá")).toEqual([]);
  expect(nearest(next, "nasazení")).toEqual([]);
  expect(nearest(vectorIndex([]), "faktury")).toEqual([]);
});
it("umožní hledat přes jméno připojeného kontaktu", () => {
  const item = { ...items[1], hints: "Elischka" };
  expect(nearest(vectorIndex([item]), "Elischky")[0]?.key).toBe(item.key);
});
it("filtruje druh záznamu před omezením výsledků", () => {
  const docs = [
    ...Array.from({ length: 50 }, (_, i) => make("Orion", i)),
    { ...make("Orion", 51), type: "passage", key: "passage/n/330" },
  ];
  expect(nearest(vectorIndex(docs), "Orion", 1, "note")[0].key).toBe(
    "passage/n/330",
  );
});
it("jeden zápis a jeho výňatek nemají váhu dvou nezávislých zdrojů", () => {
  const docs = [
    "Orion tisk katalogu",
    "Orion tisk pozvánek",
    "Tisk plakátů",
  ].map(make);
  docs[0].key = "note/n";
  docs[1].key = "passage/n/330";
  expect(
    nearest(vectorIndex(docs), "Orion").some((x) => x.key === "task/2"),
  ).toBe(false);
});
