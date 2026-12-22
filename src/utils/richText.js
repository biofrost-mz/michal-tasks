import DOMPurify from "dompurify";

// Sanitize HTML produced by markdown renderers before using dangerouslySetInnerHTML.
// Allows a safe subset of tags; strips event handlers and unsafe URIs.
export function sanitizeHtml(html) {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      "p", "br", "strong", "em", "del", "code", "pre", "blockquote",
      "h1", "h2", "h3", "ul", "ol", "li", "a", "img",
      "hr", "div", "span", "table", "thead", "tbody", "tr", "th", "td",
    ],
    ALLOWED_ATTR: [
      "href", "target", "rel",       // links
      "src", "alt",                   // images
      "class", "style",              // styling (our own classes/inline)
      "data-lang", "data-noteid",    // our custom attributes
    ],
    ALLOW_DATA_ATTR: false,
    FORBID_ATTR: ["onerror", "onload", "onclick", "onmouseover"],
    FORCE_BODY: false,
  });
}

export function renderMarkdown(md) {
  if (!md) return "";
  const lines = md.split("\n");
  let html = "";
  let inList = false;
  let listType = "ul";

  const escHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  // Vstup do processInline je už HTML-escapovaný na úrovni řádku (escHtml(raw)),
  // takže <>& jsou entity. Pro hodnotu atributu (alt/href/src) proto stačí
  // doescapovat jen uvozovky — to je vektor vylomení z atributu, který escHtml
  // neřeší. Znovu escapovat <>& by dvojitě zakódovalo & (rozbité query stringy
  // v URL a doslovné "&amp;" ve výstupu). Sanitizace DOMPurify běží až potom.
  const escAttr = (s) => String(s).replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  const safeUrl = (url) => {
    try {
      const u = new URL(url, location.href);
      return /^https?:$/.test(u.protocol) ? url : "#";
    } catch {
      return url.startsWith("/") || url.startsWith("#") ? url : "#";
    }
  };

  const processInline = (s) => {
    // code blocks first to avoid processing their internals
    s = s.replace(/`([^`]+)`/g, '<code style="background:#1e293b22;padding:1px 5px;border-radius:4px;font-family:monospace;font-size:0.9em">$1</code>');
    s = s.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, url) => `<img src="${escAttr(safeUrl(url))}" alt="${escAttr(alt)}" style="max-width:100%;border-radius:8px;margin:6px 0;display:block">`);
    s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, text, url) => `<a href="${escAttr(safeUrl(url))}" target="_blank" rel="noopener noreferrer" style="color:#3b82f6;text-decoration:underline">${text}</a>`);
    s = s.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    return s;
  };

  const closeList = () => {
    if (inList) {
      html += listType === "ul" ? "</ul>" : "</ol>";
      inList = false;
    }
  };

  let i = 0;
  while (i < lines.length) {
    const raw = lines[i];

    // Fenced code block
    if (raw.trim().startsWith("```")) {
      closeList();
      const lang = raw.trim().slice(3).trim();
      void lang;
      i++;
      let code = "";
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        code += escHtml(lines[i]) + "\n";
        i++;
      }
      html += `<pre style="background:#1e293b18;border-radius:8px;padding:12px 16px;overflow-x:auto;font-family:monospace;font-size:13px;line-height:1.6;margin:0 0 12px"><code>${code.trimEnd()}</code></pre>`;
      i++;
      continue;
    }

    const line = escHtml(raw);

    // Headings
    if (line.startsWith("### ")) {
      closeList();
      html += `<h3 style="font-size:16px;font-weight:700;margin:16px 0 6px;line-height:1.4">${processInline(line.slice(4))}</h3>`;
    } else if (line.startsWith("## ")) {
      closeList();
      html += `<h2 style="font-size:19px;font-weight:700;margin:20px 0 8px;line-height:1.4">${processInline(line.slice(3))}</h2>`;
    } else if (line.startsWith("# ")) {
      closeList();
      html += `<h1 style="font-size:24px;font-weight:800;margin:24px 0 10px;line-height:1.3">${processInline(line.slice(2))}</h1>`;
    // Horizontal rule
    } else if (line.trim() === "---") {
      closeList();
      html += `<hr style="border:none;border-top:1px solid #e2e8f0;margin:16px 0">`;
    // Checkbox list
    } else if (/^- \[x\] /i.test(raw)) {
      if (!inList || listType !== "ul") { closeList(); html += '<ul style="margin:0 0 8px;padding-left:24px;list-style:none">'; inList = true; listType = "ul"; }
      html += `<li style="margin:2px 0;display:flex;align-items:flex-start;gap:6px"><span style="color:#22c55e;flex-shrink:0">☑</span><span style="text-decoration:line-through;color:#94a3b8">${processInline(escHtml(raw.replace(/^- \[x\] /i, "")))}</span></li>`;
    } else if (/^- \[ \] /.test(raw)) {
      if (!inList || listType !== "ul") { closeList(); html += '<ul style="margin:0 0 8px;padding-left:24px;list-style:none">'; inList = true; listType = "ul"; }
      html += `<li style="margin:2px 0;display:flex;align-items:flex-start;gap:6px"><span style="color:#94a3b8;flex-shrink:0">☐</span><span>${processInline(escHtml(raw.replace(/^- \[ \] /, "")))}</span></li>`;
    // Unordered list
    } else if (/^- /.test(raw)) {
      if (!inList || listType !== "ul") { closeList(); html += '<ul style="margin:0 0 8px;padding-left:24px">'; inList = true; listType = "ul"; }
      html += `<li style="margin:2px 0;line-height:1.7">${processInline(escHtml(raw.slice(2)))}</li>`;
    // Ordered list
    } else if (/^\d+\. /.test(raw)) {
      if (!inList || listType !== "ol") { closeList(); html += '<ol style="margin:0 0 8px;padding-left:24px">'; inList = true; listType = "ol"; }
      html += `<li style="margin:2px 0;line-height:1.7">${processInline(escHtml(raw.replace(/^\d+\. /, "")))}</li>`;
    // Empty line
    } else if (line.trim() === "") {
      closeList();
      html += `<div style="height:8px"></div>`;
    // Regular paragraph
    } else {
      closeList();
      html += `<p style="margin:0 0 6px;line-height:1.8">${processInline(line)}</p>`;
    }

    i++;
  }

  closeList();
  return html;
}
