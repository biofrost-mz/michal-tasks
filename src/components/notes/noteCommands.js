import { AlignCenter, AlignLeft, AlignRight, Code2, Heading1, Heading2, Heading3, Image as ImageIcon, Lightbulb, Link2, List, ListOrdered, ListTodo, Minus, Quote, Table2, Type } from "lucide-react";
import { foldNote } from "../../pages/notes/model.js";

/* Styl odstavce v liště i v nabídce „/“. */
export const STYLES = [
  { id: "text", label: "Text", icon: Type, on: (e) => e.isActive("paragraph"), run: (c) => c.setNode("paragraph") },
  { id: "h1", label: "Nadpis 1", icon: Heading1, on: (e) => e.isActive("heading", { level: 1 }), run: (c) => c.setNode("heading", { level: 1 }) },
  { id: "h2", label: "Nadpis 2", icon: Heading2, on: (e) => e.isActive("heading", { level: 2 }), run: (c) => c.setNode("heading", { level: 2 }) },
  { id: "h3", label: "Nadpis 3", icon: Heading3, on: (e) => e.isActive("heading", { level: 3 }), run: (c) => c.setNode("heading", { level: 3 }) },
];

export const LISTS = [
  { id: "todo", label: "Úkolový seznam", words: "checklist kontrolni bod", icon: ListTodo, on: (e) => e.isActive("todo"), run: (c) => c.toggleTodo() },
  { id: "ul", label: "Odrážky", words: "seznam body", icon: List, on: (e) => e.isActive("bulletList"), run: (c) => c.toggleBulletList() },
  { id: "ol", label: "Číslovaný seznam", words: "cisla poradi", icon: ListOrdered, on: (e) => e.isActive("orderedList"), run: (c) => c.toggleOrderedList() },
];

export const INSERTS = [
  { id: "table", label: "Tabulka", icon: Table2, on: (e) => e.isActive("table"), run: (c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }) },
  { id: "link", label: "Odkaz", words: "url web", icon: Link2, dialog: "link", on: (e) => e.isActive("link") },
  { id: "image", label: "Obrázek", words: "foto fotka", icon: ImageIcon, dialog: "image" },
  { id: "callout", label: "Rámeček", words: "tip poznamka zvyrazneni", icon: Lightbulb, on: (e) => e.isActive("callout"), run: (c) => c.toggleCallout() },
  { id: "quote", label: "Citace", icon: Quote, on: (e) => e.isActive("blockquote"), run: (c) => c.toggleBlockquote() },
  { id: "code", label: "Kód", words: "program", icon: Code2, on: (e) => e.isActive("codeBlock"), run: (c) => c.toggleCodeBlock() },
  { id: "line", label: "Oddělovač", words: "cara", icon: Minus, run: (c) => c.setHorizontalRule() },
];

export const ALIGNS = [
  { id: "left", label: "Zarovnat vlevo", icon: AlignLeft, on: (e) => !e.isActive({ align: "center" }) && !e.isActive({ align: "right" }), run: (c) => c.setAlign(null) },
  { id: "center", label: "Zarovnat na střed", icon: AlignCenter, on: (e) => e.isActive({ align: "center" }), run: (c) => c.setAlign("center") },
  { id: "right", label: "Zarovnat vpravo", icon: AlignRight, on: (e) => e.isActive({ align: "right" }), run: (c) => c.setAlign("right") },
];

export const TABLE_ACTIONS = [
  { id: "row", label: "Přidat řádek", run: (c) => c.addRowAfter() },
  { id: "col", label: "Přidat sloupec", run: (c) => c.addColumnAfter() },
  { id: "row-x", label: "Smazat řádek", run: (c) => c.deleteRow() },
  { id: "col-x", label: "Smazat sloupec", run: (c) => c.deleteColumn() },
  { id: "table-x", label: "Smazat tabulku", run: (c) => c.deleteTable() },
];

const ALL = [...STYLES.slice(1), ...LISTS, ...INSERTS, STYLES[0]];

export function findCommands(query) {
  const q = foldNote(query).trim();
  return q ? ALL.filter((x) => foldNote(`${x.label} ${x.words || ""}`).split(/\s+/).some((w) => w.startsWith(q)) || foldNote(x.label).startsWith(q)) : ALL;
}

/* Text za „/“ před kurzorem, nebo null, když nabídka nemá být otevřená. */
export function slashQuery(before) {
  const m = /(?:^|\s)\/([\p{L}\d ]{0,20})$/u.exec(before);
  return m && !/^ | {2}/.test(m[1]) ? m[1] : null;
}
