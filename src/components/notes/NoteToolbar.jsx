import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useEditorState } from "@tiptap/react";
import { Bold, Check, ChevronDown, Code, CodeXml, Italic, KeyboardOff, Plus, Redo2, Strikethrough, Table2, Undo2 } from "lucide-react";
import { ALIGNS, INSERTS, LISTS, STYLES, TABLE_ACTIONS } from "./noteCommands.js";

const MARKS = [
  { id: "bold", label: "Tučně", icon: Bold, on: (e) => e.isActive("bold"), run: (c) => c.toggleBold() },
  { id: "italic", label: "Kurzíva", icon: Italic, on: (e) => e.isActive("italic"), run: (c) => c.toggleItalic() },
  { id: "strike", label: "Přeškrtnout", icon: Strikethrough, on: (e) => e.isActive("strike"), run: (c) => c.toggleStrike() },
  { id: "inline", label: "Kód v textu", icon: Code, on: (e) => e.isActive("code"), run: (c) => c.toggleCode() },
];
const LINK = INSERTS.find((x) => x.id === "link");
const keep = (event) => event.preventDefault(); // fokus zůstane v textu, na telefonu se neschová klávesnice

function Tool({ command, on, run, disabled }) {
  const _Icon = command.icon;
  return (
    <button type="button" className="ne-tool" title={command.label} aria-label={command.label} aria-pressed={command.on ? Boolean(on) : undefined} disabled={disabled} onMouseDown={keep} onClick={() => run(command)}>
      <_Icon size={18} aria-hidden="true" />
    </button>
  );
}

function Rows({ commands, active, index, onPick, onHover }) {
  return commands.map((command, i) => {
    const _Icon = command.icon;
    const on = active === command.id;
    return (
      <button type="button" role="menuitem" key={command.id} className={`ne-row${i === index ? " is-index" : ""}${on ? " is-on" : ""}`} onMouseDown={keep} onMouseEnter={() => onHover?.(i)} onClick={() => onPick(command)}>
        {_Icon && <_Icon size={18} aria-hidden="true" />}<span>{command.label}</span>{on && <Check size={16} aria-hidden="true" />}
      </button>
    );
  });
}

/* Nabídka vložení. U kurzoru ji otevře „/“, z lišty tlačítko plus. Vždy zůstane celá na obrazovce. */
export function InsertMenu({ label, commands, active, index = -1, at, onPick, onHover, onClose }) {
  const node = useRef(null);
  useLayoutEffect(() => {
    const el = node.current, view = window.visualViewport;
    const top = view?.offsetTop || 0, height = view?.height || window.innerHeight, width = window.innerWidth;
    const below = top + height - at.bottom - 16, above = at.top - top - 16;
    const up = below < Math.min(el.scrollHeight, 260) && above > below;
    el.style.maxHeight = `${Math.max(120, Math.min(360, up ? above : below))}px`;
    el.style.left = `${Math.max(8, Math.min(at.left, width - el.offsetWidth - 8))}px`;
    el.style.top = up ? "auto" : `${at.bottom + 8}px`;
    el.style.bottom = up ? `${window.innerHeight - at.top + 8}px` : "auto";
  }, [at, commands.length]);
  useEffect(() => { node.current?.querySelector(".is-index")?.scrollIntoView({ block: "nearest" }); }, [index]);
  useEffect(() => {
    if (!onClose) return undefined;
    const away = (event) => { if (!node.current?.contains(event.target) && !event.target.closest?.("[data-ne-open]")) onClose(); };
    const key = (event) => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key, true);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key, true); };
  }, [onClose]);
  const host = document.querySelector(".zt-dialog .zt-body")?.closest(".zt-dialog") || document.querySelector(".nl-root") || document.body;
  return createPortal(<div className="ne-menu" role="menu" aria-label={label} ref={node}><Rows commands={commands} active={active} index={index} onPick={onPick} onHover={onHover} /></div>, host);
}

export default function NoteToolbar({ editor, run, compact, end, onSource }) {
  const [open, setOpen] = useState(null);
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      style: STYLES.slice(1).find((x) => x.on(e))?.id || "text",
      on: [...MARKS, ...LISTS, ...INSERTS, ...ALIGNS].filter((x) => x.on?.(e)).map((x) => x.id).join(" "),
      undo: e.can().undo(), redo: e.can().redo(),
    }),
  });
  const on = new Set(state.on.split(" "));
  const tool = (command) => <Tool key={command.id} command={command} on={on.has(command.id)} run={run} />;
  const toggle = (kind) => (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    setOpen((prev) => (prev?.kind === kind ? null : { kind, at: { left: box.left, top: box.top, bottom: box.bottom } }));
  };
  const style = STYLES.find((x) => x.id === state.style);
  const align = ALIGNS.findLast((x) => on.has(x.id)) || ALIGNS[0];
  const inTable = on.has("table");
  const menu = open?.kind === "style" ? STYLES : open?.kind === "table" ? TABLE_ACTIONS : open?.kind === "align" ? ALIGNS : compact ? [LISTS[2], MARKS[2], ...INSERTS] : [...INSERTS.filter((x) => x.id !== "link"), MARKS[3]];
  return (
    <div className={`nl-format-bar ne-bar${compact ? " is-compact" : ""}`} role="toolbar" aria-label="Formátování textu">
      <div className="nl-format">
        <button type="button" className="ne-style" data-ne-open aria-haspopup="menu" aria-expanded={open?.kind === "style"} aria-label={`Styl: ${style.label}`} onMouseDown={keep} onClick={toggle("style")}>{compact ? "Aa" : style.label}<ChevronDown size={15} aria-hidden="true" /></button>
        {MARKS.slice(0, compact ? 2 : 3).map(tool)}
        <i className="ne-gap" />
        {LISTS.slice(0, compact ? (inTable ? 1 : 2) : 3).map(tool)}
        {!compact && <><i className="ne-gap" /><button type="button" className="ne-tool" data-ne-open title="Zarovnání" aria-label={align.label} aria-haspopup="menu" aria-expanded={open?.kind === "align"} onMouseDown={keep} onClick={toggle("align")}><align.icon size={18} aria-hidden="true" /></button>{tool(LINK)}</>}
        {inTable && <button type="button" className="ne-tool is-table" data-ne-open title="Tabulka" aria-label="Tabulka" aria-haspopup="menu" aria-expanded={open?.kind === "table"} onMouseDown={keep} onClick={toggle("table")}><Table2 size={18} aria-hidden="true" /></button>}
        <button type="button" className="ne-tool ne-insert" data-ne-open title="Vložit" aria-label="Vložit" aria-haspopup="menu" aria-expanded={open?.kind === "insert"} onMouseDown={keep} onClick={toggle("insert")}><Plus size={19} aria-hidden="true" /></button>
        <i className="ne-gap" />
        <Tool command={{ label: "Zpět", icon: Undo2, run: (c) => c.undo() }} run={run} disabled={!state.undo} />
        {!compact && <Tool command={{ label: "Vpřed", icon: Redo2, run: (c) => c.redo() }} run={run} disabled={!state.redo} />}
        {!compact && <button type="button" className="ne-tool" title="HTML kód" aria-label="HTML kód" onMouseDown={keep} onClick={onSource}><CodeXml size={18} aria-hidden="true" /></button>}
        {compact && <button type="button" className="ne-tool" aria-label="Skrýt klávesnici" title="Skrýt klávesnici" onMouseDown={keep} onClick={() => editor.commands.blur()}><KeyboardOff size={18} aria-hidden="true" /></button>}
      </div>
      {end}
      {open && <InsertMenu label={{ style: "Styl", table: "Tabulka", align: "Zarovnání", insert: "Vložit" }[open.kind]} commands={menu} active={open.kind === "style" ? state.style : open.kind === "align" ? align.id : undefined} at={open.at} onClose={() => setOpen(null)} onPick={(command) => { setOpen(null); run(command); }} />}
    </div>
  );
}
