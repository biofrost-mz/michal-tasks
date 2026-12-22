// Obsah poznámky jako HTML: převod z Markdownu, čištění a export. Bez závislosti na editoru.
import DOMPurify from "dompurify";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function mdToHtml(md = "") {
  if (!md) return "";
  const inline = (raw) => esc(raw)
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*\n]+)\*/g, "<em>$1</em>")
    .replace(/~~([^~]+)~~/g, "<del>$1</del>")
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, '<img src="$2" alt="$1">')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  const cells = (line) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => inline(c.trim()));
  const lines = String(md).replace(/\r/g, "").split("\n");
  let html = "", list = "";
  const close = () => { if (list) html += `</${list}>`; list = ""; };
  const open = (tag) => { if (list !== tag) { close(); html += `<${tag}>`; list = tag; } };
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    let m;
    if ((m = raw.match(/^\s*[-*] \[([ x])\] (.*)$/i))) {
      close();
      const done = m[1].toLowerCase() === "x";
      html += `<div data-type="todo"${done ? ' class="done"' : ""}><input type="checkbox"${done ? " checked" : ""}><span>${inline(m[2])}</span></div>`;
    } else if (raw.trim().startsWith("```")) {
      close();
      const code = [];
      while (++i < lines.length && !lines[i].trim().startsWith("```")) code.push(esc(lines[i]));
      html += `<pre><code>${code.join("\n")}</code></pre>`;
    } else if (/^\s*\|.*\|\s*$/.test(raw) && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] || "")) {
      close();
      html += `<table><tbody><tr>${cells(raw).map((c) => `<th>${c}</th>`).join("")}</tr>`;
      i++;
      while (/^\s*\|.*\|\s*$/.test(lines[i + 1] || "")) html += `<tr>${cells(lines[++i]).map((c) => `<td>${c}</td>`).join("")}</tr>`;
      html += "</tbody></table>";
    } else if ((m = raw.match(/^(#{1,4}) (.*)$/))) { close(); html += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`; }
    else if (/^\s*(---|\*\*\*)\s*$/.test(raw)) { close(); html += "<hr>"; }
    else if ((m = raw.match(/^> ?(.*)$/))) { close(); html += `<blockquote><p>${inline(m[1])}</p></blockquote>`; }
    else if ((m = raw.match(/^\s*[-*•] (.*)$/))) { open("ul"); html += `<li>${inline(m[1])}</li>`; }
    else if ((m = raw.match(/^\s*\d+[.)] (.*)$/))) { open("ol"); html += `<li>${inline(m[1])}</li>`; }
    else if (!raw.trim()) { close(); html += "<p><br></p>"; }
    else { close(); html += `<p>${inline(raw)}</p>`; }
  }
  close();
  return html;
}

export function initEditorContent(content) {
  if (!content) return "";
  const html = /<[a-z]/i.test(content) ? content : mdToHtml(content);
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      "p", "br", "strong", "b", "em", "i", "del", "s", "strike", "code", "pre", "blockquote",
      "h1", "h2", "h3", "h4", "ul", "ol", "li", "a", "img", "hr", "div", "span",
      "table", "thead", "tbody", "tr", "th", "td", "input",
    ],
    ALLOWED_ATTR: [
      "href", "target", "rel", "src", "alt", "class", "style", "data-type", "data-noteid",
      "type", "checked", "colspan", "rowspan",
    ],
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: ["script", "iframe", "object", "embed", "form"],
    FORBID_ATTR: ["onerror", "onload", "onclick", "onmouseover"],
  });
}

const parse = (html) => new DOMParser().parseFromString(html || "", "text/html");
const BLOCK = "p,h1,h2,h3,h4,h5,h6,ul,ol,li,table,blockquote,pre,div,hr";

/* Než editor starou poznámku přečte: <p><br></p> je prázdný řádek, ne dva řádky. */
export function forEditor(content) {
  const doc = parse(initEditorContent(content));
  for (const node of doc.body.querySelectorAll("p,h1,h2,h3,h4,li,td,th,div")) {
    if (node.childNodes.length === 1 && node.firstChild.nodeName === "BR") node.replaceChildren();
  }
  return doc.body.innerHTML;
}

/* Vložení z webu, Wordu a Google Dokumentů: zůstane struktura, zmizí cizí vzhled. */
export function cleanPaste(html) {
  const doc = parse(String(html || "").replace(/<!--\[if !supportLists\]-->([\s\S]*?)<!--\[endif\]-->/g, "<i data-znak>$1</i>"));
  const { body } = doc;
  for (const node of body.querySelectorAll("style,script,meta,link,title,head,xml,svg,button,noscript")) node.remove();
  const swap = (node, tag) => {
    const next = doc.createElement(tag);
    next.append(...node.childNodes);
    node.replaceWith(next);
    return next;
  };
  // Word posílá seznam jako obyčejné odstavce se značkou na začátku.
  for (const p of [...body.querySelectorAll("p")]) {
    if (!/mso-list:\s*l\d/i.test(p.getAttribute("style") || "")) continue;
    const mark = p.querySelector("[data-znak]");
    const tag = /\d|^[a-z][.)]/i.test((mark?.textContent || "").trim()) ? "ol" : "ul";
    mark?.remove();
    const li = doc.createElement("li");
    li.append(...p.childNodes);
    let list = p.previousElementSibling;
    if (list?.dataset.word !== tag) {
      list = doc.createElement(tag);
      list.dataset.word = tag;
      p.before(list);
    }
    list.append(li);
    p.remove();
  }
  for (const node of body.querySelectorAll("[data-znak]")) node.replaceWith(...node.childNodes);
  for (const node of [...body.querySelectorAll("b,strong,i,em,span,font")]) {
    const { fontWeight, fontStyle, textDecoration, textDecorationLine } = node.style;
    const bold = fontWeight === "bold" || Number(fontWeight) >= 600;
    if (/^(B|STRONG)$/.test(node.tagName)) {
      if (fontWeight === "normal" || Number(fontWeight) === 400) node.replaceWith(...node.childNodes);
      continue;
    }
    if (!/^(SPAN|FONT)$/.test(node.tagName)) continue;
    const wrap = [bold && !node.closest("h1,h2,h3,h4,th,strong,b") && "strong", fontStyle === "italic" && "em", /line-through/.test(textDecoration || textDecorationLine) && "del"].filter(Boolean);
    let last = node;
    for (const tag of wrap) { const el = doc.createElement(tag); el.append(...last.childNodes); last.append(el); last = el; }
    node.replaceWith(...node.childNodes);
  }
  for (const node of [...body.querySelectorAll("h5,h6")]) swap(node, "h4");
  for (const node of [...body.querySelectorAll("section,article,main,header,footer,aside,figure,figcaption,center")]) swap(node, "div");
  for (const node of [...body.querySelectorAll("div")].reverse()) {
    if (node.dataset.type === "todo") continue;
    if (node.querySelector(BLOCK)) node.replaceWith(...node.childNodes);
    else if (node.textContent.trim() || node.querySelector("img")) swap(node, "p");
    else node.remove();
  }
  for (const node of body.querySelectorAll("*")) {
    const todo = node.closest('[data-type="todo"]');
    const align = /^(P|H[1-4])$/.test(node.tagName) && /^(center|right)$/.test(node.style.textAlign) ? node.style.textAlign : "";
    for (const { name } of [...node.attributes]) {
      if (!["href", "src", "alt", "colspan", "rowspan"].includes(name) && !(todo && ["data-type", "class", "type", "checked"].includes(name))) node.removeAttribute(name);
    }
    if (align) node.style.textAlign = align;
    if (node.tagName === "P" && !node.textContent.replace(/\u00a0/g, " ").trim() && !node.querySelector("img,input")) node.remove();
  }
  return initEditorContent(body.innerHTML);
}

/* Prostý text, který vypadá jako Markdown, se vloží naformátovaný. */
export const looksLikeMarkdown = (text) =>
  /^(#{1,4} |\s*[-*] |\s*\d+[.)] |> |```|\s*\|.+\|\s*$)/m.test(text || "") || /\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:[^)\s]+\)/.test(text || "");

/* Adresa odkazu: doplní https:// a odmítne nebezpečná schémata. */
export function safeUrl(value) {
  const text = String(value || "").trim();
  if (!text || /\s/.test(text)) return "";
  if (/^[^\s@/:]+@[^\s@/:]+\.[^\s@]+$/.test(text)) return `mailto:${text}`;
  const url = /^[a-z][a-z\d+.-]*:/i.test(text) && !/^[\w.-]+\.[a-z]{2,}:\d/i.test(text) ? text : `https://${text.replace(/^\/+/, "")}`;
  return /^(https?:\/\/[^/]+|mailto:.+|tel:.+)/i.test(url) ? url : "";
}

/* Zdrojové HTML po řádcích, ať se dá číst a upravit. */
export function formatHtml(html) {
  const out = [];
  const isBlock = (n) => n.nodeType === 1 && n.matches(`${BLOCK},thead,tbody,tr,th,td`);
  const tagOf = (n) => n.cloneNode(false).outerHTML.replace(/<\/[^>]+>$/, "");
  const walk = (node, depth) => {
    const pad = "  ".repeat(depth);
    let inline = "";
    const flush = () => { if (inline.trim()) out.push(pad + inline.trim()); inline = ""; };
    for (const child of node.childNodes) {
      if (!isBlock(child)) { inline += child.nodeType === 3 ? esc(child.data).replace(/&quot;/g, '"') : child.outerHTML || ""; continue; }
      flush();
      if (child.tagName === "PRE" || ![...child.childNodes].some(isBlock)) out.push(pad + child.outerHTML);
      else { out.push(pad + tagOf(child)); walk(child, depth + 1); out.push(`${pad}</${child.tagName.toLowerCase()}>`); }
    }
    flush();
  };
  walk(parse(html).body, 0);
  return out.join("\n");
}

/* Názvy prvků, které se při čištění vyhodí. Uživatel je uvidí předem. */
export function droppedTags(html) {
  const names = (value) => new Set([...parse(value).querySelectorAll("body *, head *")].map((n) => n.tagName.toLowerCase()));
  const kept = names(initEditorContent(html));
  return [...names(html)].filter((name) => !kept.has(name));
}

export function noteToMarkdown(note) {
  const heading = `# ${(note?.title || "Bez názvu").trim()}\n\n`;
  if (!note?.content) return heading;
  const inline = (node) => {
    if (node.nodeType === 3) return node.textContent.replace(/\s+/g, " ");
    if (node.nodeType !== 1) return "";
    const tag = node.tagName.toLowerCase();
    const inner = [...node.childNodes].map(inline).join("");
    const mark = (sign) => (inner.trim() ? `${sign}${inner.trim()}${sign}${/\s$/.test(inner) ? " " : ""}` : "");
    if (tag === "strong" || tag === "b") return mark("**");
    if (tag === "em" || tag === "i") return mark("*");
    if (["del", "s", "strike"].includes(tag)) return mark("~~");
    if (tag === "code") return `\`${node.textContent}\``;
    if (tag === "br") return "\n";
    if (tag === "img") return `![${node.getAttribute("alt") || ""}](${node.getAttribute("src") || ""})`;
    if (tag === "a") return node.getAttribute("href") ? `[${inner}](${node.getAttribute("href")})` : inner;
    return inner;
  };
  const isBlock = (n) => n.nodeType === 1 && n.matches(BLOCK);
  const list = (node, depth) => [...node.children].map((li, i) => {
    const own = [...li.childNodes].filter((n) => !(n.nodeType === 1 && n.matches("ul,ol"))).map(inline).join(" ").trim();
    const nested = [...li.children].filter((n) => n.matches("ul,ol")).map((n) => `\n${list(n, depth + 1)}`).join("");
    return `${"  ".repeat(depth)}${node.tagName === "OL" ? `${i + 1}.` : "-"} ${own}${nested}`;
  }).join("\n");
  const blocks = [];
  const walk = (parent) => {
    let text = "";
    const flush = () => { if (text.trim()) blocks.push(text.trim()); text = ""; };
    for (const node of parent.childNodes) {
      if (!isBlock(node)) { text += inline(node); continue; }
      flush();
      const tag = node.tagName.toLowerCase();
      if (/^h[1-6]$/.test(tag)) blocks.push(`${"#".repeat(Number(tag[1]))} ${inline(node).trim()}`);
      else if (node.dataset.type === "todo") {
        const row = `- [${node.querySelector("input")?.hasAttribute("checked") ? "x" : " "}] ${inline(node).trim()}`;
        if (/^- \[[ x]\] /.test(blocks.at(-1) || "")) blocks[blocks.length - 1] += `\n${row}`; else blocks.push(row);
      } else if (tag === "ul" || tag === "ol") blocks.push(list(node, 0));
      else if (tag === "pre") blocks.push(`\`\`\`\n${node.textContent.replace(/\n$/, "")}\n\`\`\``);
      else if (tag === "hr") blocks.push("---");
      else if (tag === "blockquote") {
        const start = blocks.length;
        walk(node);
        blocks.push(blocks.splice(start).join("\n\n").split("\n").map((l) => `> ${l}`.trimEnd()).join("\n"));
      } else if (tag === "table") {
        const rows = [...node.querySelectorAll("tr")].map((tr) => `| ${[...tr.children].map((c) => inline(c).trim().replace(/\|/g, "\\|").replace(/\n/g, " ")).join(" | ")} |`);
        if (rows.length) rows.splice(1, 0, `|${" --- |".repeat(node.querySelector("tr").children.length)}`);
        blocks.push(rows.join("\n"));
      } else if ([...node.childNodes].some(isBlock)) walk(node);
      else if (inline(node).trim()) blocks.push(inline(node).trim());
    }
    flush();
  };
  walk(parse(note.content).body);
  return `${heading}${blocks.join("\n\n")}\n`;
}

/* Samostatná stránka, která se otevře v prohlížeči i ve Wordu a jde vytisknout. */
export function noteToHtmlPage(note) {
  const title = esc((note?.title || "Bez názvu").trim());
  return `<!doctype html>
<html lang="cs">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
body{max-width:46rem;margin:3rem auto;padding:0 1.25rem;font:17px/1.65 system-ui,sans-serif;color:#17211d}
h1,h2,h3,h4{line-height:1.25;margin:1.6em 0 .5em}
img{max-width:100%;height:auto;border-radius:8px}
table{width:100%;border-collapse:collapse}th,td{border:1px solid #cfd8d3;padding:.45rem .7rem;text-align:left;vertical-align:top}th{background:#eef3f0}
pre{padding:1rem;overflow:auto;border-radius:8px;background:#eef3f0}code{font-family:ui-monospace,monospace;font-size:.9em}
blockquote{margin:1em 0;padding:.2em 1em;border-left:4px solid #14805e}
[data-type=todo]{display:flex;gap:.6rem;align-items:baseline;margin:.35em 0}.done span{text-decoration:line-through;opacity:.65}
.callout{display:flex;gap:.8rem;margin:1em 0;padding:.8rem 1rem;border-radius:10px;background:#eef3f0}.callout p{margin:0}
</style>
</head>
<body>
<h1>${title}</h1>
${formatHtml(initEditorContent(note?.content || ""))}
</body>
</html>
`;
}

/* Nová verze do historie: ne při každém uložení, a podoba před prvním převodem se nikdy nevytlačí. */
export function nextVersions(versions, previous, now, { converted = false, gap = 10 * 60_000, limit = 10 } = {}) {
  const list = Array.isArray(versions) ? versions : [];
  if (list.some((v) => v.title === previous.title && v.content === previous.content)) return list;
  const keep = converted && !list.some((v) => v.keep);
  if (!keep && list[0] && now - (list[0].saved ?? list[0].at) < gap) return list;
  const next = [{ title: previous.title, content: previous.content, at: previous.updatedAt || now, saved: now, ...(keep ? { keep: true } : {}) }, ...list];
  const kept = next.find((v) => v.keep);
  const rest = next.filter((v) => v !== kept).slice(0, kept ? limit - 1 : limit);
  return next.filter((v) => v === kept || rest.includes(v));
}
