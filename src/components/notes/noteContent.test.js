// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { cleanPaste, droppedTags, forEditor, formatHtml, initEditorContent, looksLikeMarkdown, mdToHtml, nextVersions, noteToHtmlPage, noteToMarkdown, safeUrl } from "./noteContent.js";

describe("vložení odjinud", () => {
  it("z webu nechá strukturu a zahodí cizí vzhled", () => {
    const html = cleanPaste('<div class="x" style="color:red"><h2 id="a" style="font-size:40px">Nadpis</h2><div><span style="font-weight:700">Tučně</span> text</div><script>alert(1)</script></div>');
    expect(html).toBe("<h2>Nadpis</h2><p><strong>Tučně</strong> text</p>");
  });
  it("z Wordu udělá z odstavců se značkou skutečný seznam", () => {
    const li = (t, z) => `<p class="MsoListParagraph" style="mso-list:l0 level1 lfo1"><!--[if !supportLists]--><span>${z}&nbsp;</span><!--[endif]-->${t}</p>`;
    expect(cleanPaste(`<p class="MsoNormal">Úvod<o:p></o:p></p>${li("Jedna", "·")}${li("Dvě", "·")}<p class="MsoNormal">Konec</p>`)).toBe("<p>Úvod</p><ul><li>Jedna</li><li>Dvě</li></ul><p>Konec</p>");
    expect(cleanPaste(li("Jedna", "1."))).toBe("<ol><li>Jedna</li></ol>");
  });
  it("z Google Dokumentů neztuční celý text", () => {
    expect(cleanPaste('<b style="font-weight:normal" id="docs-internal-guid-1"><p><span style="font-weight:400">Běžný</span></p></b>')).toBe("<p>Běžný</p>");
  });
  it("odkazy zůstanou, nebezpečné zmizí", () => {
    expect(cleanPaste('<p><a href="https://x.cz" onclick="a()">x</a> <a href="javascript:alert(1)">y</a></p>')).toBe('<p><a href="https://x.cz">x</a> <a>y</a></p>');
  });
  it("pozná Markdown v prostém textu", () => {
    expect(looksLikeMarkdown("# Nadpis\n- bod")).toBe(true);
    expect(looksLikeMarkdown("Obyčejná věta, nic víc.")).toBe(false);
  });
});

describe("odkazy", () => {
  it.each([["priklad.cz", "https://priklad.cz"], ["https://a.cz/b", "https://a.cz/b"], ["jan@a.cz", "mailto:jan@a.cz"], ["localhost.cz:3000", "https://localhost.cz:3000"], ["javascript:alert(1)", ""], ["data:text/html,x", ""], ["dvě slova", ""]])("%s → %s", (a, b) => expect(safeUrl(a)).toBe(b));
});

describe("HTML", () => {
  it("zdroj je po řádcích a po uložení stejný", () => {
    const html = "<h2>A &amp; B</h2><ul><li>jedna <strong>x</strong></li></ul><pre><code>a\n  b</code></pre>";
    const text = formatHtml(html);
    expect(text.split("\n").slice(0, 4)).toEqual(["<h2>A &amp; B</h2>", "<ul>", "  <li>jedna <strong>x</strong></li>", "</ul>"]);
    expect(initEditorContent(text).replace(/>\s*\n\s*</g, "><")).toBe(html);
  });
  it("řekne, co se při použití odstraní", () => expect(droppedTags("<p>a</p><iframe></iframe><script></script>").sort()).toEqual(["iframe", "script"]));
  it("stažená stránka má název a neobsahuje skripty", () => {
    const page = noteToHtmlPage({ title: "A <b>", content: "<p>x</p><script>1</script>" });
    expect(page).toContain("<title>A &lt;b&gt;</title>");
    expect(page).not.toContain("<script");
  });
  it("prázdný řádek není řádek navíc", () => expect(forEditor("<p>a</p><p><br></p>")).toBe("<p>a</p><p></p>"));
});

describe("Markdown", () => {
  it("zachová odkazy, čísla, vnoření, tabulku, kód i checklist", () => {
    const md = noteToMarkdown({ title: "T", content: '<p>a <a href="https://x.cz">o</a> <s>z</s></p><ol><li><p>jedna</p><ul><li><p>pod</p></li></ul></li><li><p>dvě</p></li></ol><div data-type="todo" class="done"><input type="checkbox" checked="checked"><span>H</span></div><div data-type="todo"><input type="checkbox"><span>N</span></div><table><tbody><tr><th><p>A</p></th><th><p>B</p></th></tr><tr><td><p>1</p></td><td><p>2</p></td></tr></tbody></table><pre><code>k\n  j</code></pre><hr>' });
    expect(md).toBe("# T\n\na [o](https://x.cz) ~~z~~\n\n1. jedna\n  - pod\n2. dvě\n\n- [x] H\n- [ ] N\n\n| A | B |\n| --- | --- |\n| 1 | 2 |\n\n```\nk\n  j\n```\n\n---\n");
  });
  it("tam a zpět nechá checklist i tabulku", () => {
    const html = mdToHtml("- [x] Hotovo\n- [ ] Ne\n| A | B |\n|---|---|\n| 1 | 2 |");
    expect(html).toContain('class="done"');
    expect(html).toContain("<td>2</td>");
  });
});

describe("historie verzí", () => {
  const v = (content, extra) => ({ title: "T", content, updatedAt: 1, ...extra });
  it("rychlé ukládání nevytlačí starší verze", () => {
    let list = nextVersions([], v("a"), 1000);
    list = nextVersions(list, v("b"), 2000);
    expect(list.map((x) => x.content)).toEqual(["a"]);
    list = nextVersions(list, v("c"), 1000 + 11 * 60_000);
    expect(list.map((x) => x.content)).toEqual(["c", "a"]);
  });
  it("podoba před prvním převodem zůstane vždy", () => {
    let list = nextVersions([], v("původní"), 0, { converted: true });
    for (let i = 1; i < 30; i++) list = nextVersions(list, v(`v${i}`), i * 11 * 60_000);
    expect(list).toHaveLength(10);
    expect(list.at(-1)).toMatchObject({ content: "původní", keep: true });
  });
});
