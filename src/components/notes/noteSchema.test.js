// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import { convertNote, noteExtensions, trimEnd } from "./noteSchema.js";
import { checklistItems, toggleChecklistItem } from "../../pages/notes/model.js";

const text = (html) => new DOMParser().parseFromString(html.replace(/<\/(p|div|li|h\d|td|th|pre)>|<br\s*\/?>/g, " $&"), "text/html").body.textContent.replace(/\s+/g, "");
const count = (html, sel) => new DOMParser().parseFromString(html, "text/html").querySelectorAll(sel).length;
const STARE = {
  "základní text": "<h1>A</h1><p>x <b>b</b> <i>i</i> <del>d</del> <code>k</code></p>",
  "checklist": '<div data-type="todo" class="done"><input type="checkbox" checked=""><span>Koupit <strong>x</strong></span></div><div data-type="todo"><input type="checkbox"><span>Y</span></div>',
  "řádky v div": "<div>řádek 1</div><div>řádek 2<br>3</div>",
  "text bez obalu": "bez obalu<br>druhý",
  "vnořený seznam": "<ul><li>a<ul><li>b</li></ul></li></ul>",
  "seznam vložený přímo do seznamu": "<ul><li>a</li><ul><li>b</li></ul></ul>",
  "rámeček": '<div class="callout"><span class="callout-icon">🔥</span><div>Tip</div></div>',
  "tabulka": '<table><thead><tr><th>A</th><th>B</th></tr></thead><tbody><tr><td colspan="2">C</td></tr></tbody></table>',
  "obrázek": '<p>před <img src="https://x.cz/a.png" alt="k"> za</p>',
  "odkaz": '<p>a <a href="https://x.cz" target="_blank">o</a></p>',
  "odkaz na poznámku": '<p><a data-noteid="n1" class="note-link">Odkaz</a></p>',
  "zarovnání": '<p style="text-align: center">střed</p>',
  "kód a citace": "<pre><code>k\n  j</code></pre><hr><blockquote>c</blockquote>",
  "úkol v citaci": '<blockquote><div data-type="todo"><input type="checkbox"><span>z</span></div></blockquote>',
  "Markdown": "# Nadpis\n- [ ] úkol\n- bod\n\nText **tučně**",
};

describe("převod starých poznámek", () => {
  it.each(Object.entries(STARE))("%s: nic se neztratí", (_, stare) => {
    const nove = convertNote(stare), puvodni = /<[a-z]/i.test(stare) ? stare : null;
    if (puvodni) {
      expect(text(nove)).toBe(text(puvodni));
      for (const sel of ["img", "a", '[data-type="todo"] input', "[checked]", "td,th", ".callout", "pre", "hr"]) expect([sel, count(nove, sel)]).toEqual([sel, count(puvodni, sel)]);
    } else expect(text(nove)).toBe("NadpisúkolbodTexttučně");
    expect(convertNote(nove)).toBe(nove);
  });
  it("vydrží i velkou poznámku", () => {
    const html = Array.from({ length: 1500 }, (_, i) => `<p>Odstavec ${i}</p>`).join("");
    expect(count(convertNote(html), "p")).toBe(1500);
  });
  it("karta dál čte a přepíná checklist z nového HTML", () => {
    const html = convertNote(STARE.checklist);
    expect(checklistItems(html)).toEqual([{ index: 0, checked: true, text: "Koupit x" }, { index: 1, checked: false, text: "Y" }]);
    expect(checklistItems(convertNote(toggleChecklistItem(html, 1, true)))[1].checked).toBe(true);
  });
});

describe("psaní", () => {
  const editor = (content = "") => new Editor({ element: document.createElement("div"), extensions: noteExtensions(), content });
  const html = (e) => trimEnd(e.getHTML());
  it("Enter založí další nezaškrtnutý bod a na prázdném seznam ukončí", () => {
    const e = editor('<div data-type="todo"><input type="checkbox" checked><span>a</span></div>');
    e.commands.focus("start"); e.commands.setTextSelection(2);
    e.commands.keyboardShortcut("Enter");
    expect(checklistItems(html(e)).map((x) => x.checked)).toEqual([true, false]);
    e.commands.keyboardShortcut("Enter");
    expect(checklistItems(html(e))).toHaveLength(1);
    e.destroy();
  });
  it("Backspace na začátku bodu z něj udělá text", () => {
    const e = editor('<div data-type="todo"><input type="checkbox"><span>a</span></div>');
    e.commands.setTextSelection(1); e.commands.keyboardShortcut("Backspace");
    expect(html(e)).toBe("<p>a</p>");
    e.destroy();
  });
  it("otevření a kliknutí poznámku nezmění", () => {
    const e = editor("<table><tbody><tr><td>x</td></tr></tbody></table>"), pred = html(e);
    e.commands.setTextSelection(3);
    expect(html(e)).toBe(pred);
    e.destroy();
  });
  it("nebezpečný odkaz nejde vložit", () => {
    const e = editor("<p>abc</p>");
    e.chain().selectAll().setLink({ href: "javascript:alert(1)" }).run();
    expect(html(e)).not.toContain("javascript");
    e.destroy();
  });
});
