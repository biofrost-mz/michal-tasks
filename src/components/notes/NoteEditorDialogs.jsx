import { useRef, useState } from "react";
import { Copy, Download, ExternalLink } from "lucide-react";
import { Dialog, Field } from "../../design/Controls.jsx";
import { Button } from "../ui/index.js";
import { cleanPaste, droppedTags, forEditor, formatHtml, initEditorContent, safeUrl } from "./noteContent.js";
import { downloadNote } from "./noteDownload.js";

export function LinkDialog({ editor, onClose }) {
  const input = useRef(null);
  const [href, setHref] = useState(() => editor.getAttributes("link").href || "");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const inside = editor.isActive("link");
  const needsText = editor.state.selection.empty && !inside;
  const save = (event) => {
    event.preventDefault();
    const url = safeUrl(href);
    if (!url) { setError("Zadej adresu webu nebo e-mail."); input.current?.focus(); return; }
    const chain = editor.chain().focus();
    if (needsText) chain.insertContent([{ type: "text", text: text.trim() || href.trim(), marks: [{ type: "link", attrs: { href: url } }] }, { type: "text", text: " " }]).run();
    else chain.extendMarkRange("link").setLink({ href: url }).run();
    onClose();
  };
  return (
    <Dialog open title="Odkaz" onClose={onClose} initialFocus={input} footer={<>
      {inside && <Button variant="secondary" onClick={() => { editor.chain().focus().extendMarkRange("link").unsetLink().run(); onClose(); }}>Odebrat</Button>}
      <Button type="submit" form="ne-link">Uložit</Button>
    </>}>
      <form id="ne-link" className="ne-form" onSubmit={save}>
        <Field label="Adresa" error={error}><input ref={input} className="detail-input" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="https://" value={href} onChange={(e) => { setHref(e.target.value); setError(""); }} /></Field>
        {needsText && <Field label="Text odkazu"><input className="detail-input" value={text} onChange={(e) => setText(e.target.value)} /></Field>}
        {inside && safeUrl(href) && <a className="nl-link" href={safeUrl(href)} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} aria-hidden="true" /> Otevřít odkaz</a>}
      </form>
    </Dialog>
  );
}

export function ImageDialog({ editor, onClose }) {
  const input = useRef(null);
  const [src, setSrc] = useState("");
  const [alt, setAlt] = useState("");
  const [error, setError] = useState("");
  const url = safeUrl(src);
  const save = (event) => {
    event.preventDefault();
    if (!/^https?:/.test(url)) { setError("Zadej adresu obrázku na webu."); input.current?.focus(); return; }
    editor.chain().focus().setImage({ src: url, alt: alt.trim() }).run();
    onClose();
  };
  return (
    <Dialog open title="Obrázek" onClose={onClose} initialFocus={input} footer={<Button type="submit" form="ne-image">Vložit</Button>}>
      <form id="ne-image" className="ne-form" onSubmit={save}>
        <Field label="Adresa obrázku" error={error}><input ref={input} className="detail-input" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="https://" value={src} onChange={(e) => { setSrc(e.target.value); setError(""); }} /></Field>
        <Field label="Popis"><input className="detail-input" value={alt} onChange={(e) => setAlt(e.target.value)} /></Field>
      </form>
    </Dialog>
  );
}

/* Zdrojové HTML: číst, upravit, vložit cizí kód, zkopírovat a stáhnout. */
export function SourceDialog({ editor, getContent, title, editable, onClose }) {
  const [content] = useState(getContent);
  const [start] = useState(() => formatHtml(content));
  const [html, setHtml] = useState(start);
  const [copied, setCopied] = useState(false);
  const dropped = html === start ? [] : droppedTags(html);
  const note = { title, content: html === start ? content : initEditorContent(html) };
  const copy = async () => {
    try { await navigator.clipboard.writeText(html); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { setCopied(false); }
  };
  const apply = () => {
    // Úprava jde vrátit tlačítkem Zpět a původní podoba je i v historii verzí.
    editor.chain().setContent(forEditor(/<(html|body|style|section|article|font)[\s>]/i.test(html) ? cleanPaste(html) : html), { emitUpdate: true }).focus("start").run();
    onClose();
  };
  return (
    <Dialog open title="HTML kód" className="ne-source" onClose={onClose} footer={<>
      <Button variant="secondary" onClick={onClose}>{editable ? "Zrušit" : "Zavřít"}</Button>
      {editable && <Button disabled={html === start} onClick={apply}>Použít</Button>}
    </>}>
      <textarea className="detail-input ne-code" aria-label="HTML kód poznámky" value={html} readOnly={!editable} spellCheck={false} autoCapitalize="none" autoCorrect="off" onChange={(e) => setHtml(e.target.value)} />
      {dropped.length > 0 && <p className="ne-dropped" role="status">Z bezpečnostních důvodů se odstraní: {dropped.map((name) => `<${name}>`).join(", ")}</p>}
      <div className="ne-actions">
        <button type="button" onClick={copy}><Copy size={16} aria-hidden="true" />{copied ? "Zkopírováno" : "Kopírovat"}</button>
        <button type="button" onClick={() => downloadNote(note, "html")}><Download size={16} aria-hidden="true" />HTML</button>
        <button type="button" onClick={() => downloadNote(note, "md")}><Download size={16} aria-hidden="true" />Markdown</button>
      </div>
    </Dialog>
  );
}
