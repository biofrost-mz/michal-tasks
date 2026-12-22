import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { EditorContent, useEditor } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import { noteExtensions, trimEnd } from "./noteSchema.js";
import { cleanPaste, forEditor, initEditorContent, looksLikeMarkdown, mdToHtml } from "./noteContent.js";
import { findCommands, slashQuery } from "./noteCommands.js";
import NoteToolbar, { InsertMenu } from "./NoteToolbar.jsx";
import { ImageDialog, LinkDialog, SourceDialog } from "./NoteEditorDialogs.jsx";
import "./noteEditor.css";

/**
 * Editor poznámky. Dokud uživatel nic nezmění, vrací přesně původní obsah,
 * takže otevřením se starší poznámka nepřepíše.
 */
const NoteBlockEditor = forwardRef(function NoteBlockEditor({
  noteId, content, onContentChange, onFocusChange, editable = true, toolbar = true, toolbarHost, toolbarEnd, compact = false, title = "",
}, ref) {
  const latest = useRef(initEditorContent(content));
  const baseline = useRef("");
  const change = useRef(onContentChange);
  const focus = useRef(onFocusChange);
  useEffect(() => { change.current = onContentChange; focus.current = onFocusChange; });
  const [dialog, setDialog] = useState("");
  const [slash, setSlash] = useState(null);
  const keys = useRef(null);

  const read = (editor) => initEditorContent(trimEnd(editor.getHTML()));

  const editor = useEditor({
    extensions: noteExtensions(),
    content: forEditor(content),
    editable,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: { class: "note-ce", role: "textbox", "aria-multiline": "true", "aria-label": "Obsah poznámky" },
      scrollMargin: 72,
      scrollThreshold: 72,
      transformPastedHTML: cleanPaste,
      handleKeyDown: (_, event) => keys.current?.(event) || false,
      handleClick: (view, pos, event) => {
        const link = event.target.closest?.("a[href]");
        if (!link) return false;
        if (view.editable && !(event.metaKey || event.ctrlKey)) {
          // Na telefonu není ⌘, proto klepnutí nabídne otevření i úpravu odkazu.
          if (!window.matchMedia("(pointer: coarse)").matches) return false;
          view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)));
          setDialog("link");
          return true;
        }
        window.open(link.href, "_blank", "noopener,noreferrer");
        return true;
      },
    },
    onCreate: ({ editor: e }) => { baseline.current = read(e); },
    onUpdate: ({ editor: e }) => {
      const next = read(e);
      // Editor si sám doplňuje třeba prázdný řádek za tabulku; to není změna od uživatele.
      if (next === baseline.current || next === latest.current) return;
      baseline.current = "";
      latest.current = next;
      change.current?.(next);
    },
    onFocus: () => focus.current?.(true),
    onBlur: () => focus.current?.(false),
    onTransaction: ({ editor: e }) => {
      const { $from, empty } = e.state.selection;
      const query = empty && e.isEditable && e.isFocused && $from.parent.isTextblock && $from.parent.type.name !== "codeBlock"
        ? slashQuery($from.parent.textBetween(0, $from.parentOffset, " ", " ")) : null;
      setSlash((prev) => {
        if (query === null) return null;
        if (prev?.query === query) return prev;
        const at = e.view.coordsAtPos($from.pos);
        return { query, from: $from.pos - query.length - 1, at: { left: at.left, top: at.top, bottom: at.bottom }, closed: Boolean(prev?.closed) };
      });
    },
  });

  // Prostý text ve formátu Markdown se vloží naformátovaný.
  useEffect(() => {
    editor?.setOptions({
      editorProps: {
        ...editor.options.editorProps,
        handlePaste: (_, event) => {
          const text = event.clipboardData?.getData("text/plain") || "";
          if (event.clipboardData?.getData("text/html") || editor.isActive("codeBlock") || !looksLikeMarkdown(text)) return false;
          return editor.commands.insertContent(forEditor(mdToHtml(text)));
        },
      },
    });
  }, [editor]);

  const loaded = useRef(noteId);
  useEffect(() => {
    if (!editor || loaded.current === noteId) return;
    loaded.current = noteId;
    latest.current = initEditorContent(content);
    editor.commands.setContent(forEditor(content), { emitUpdate: false });
    baseline.current = read(editor);
  }, [editor, noteId, content]);
  useEffect(() => { if (editor && editor.isEditable !== editable) editor.setEditable(editable, false); }, [editor, editable]);

  const run = useCallback((command, range) => {
    if (!editor) return;
    if (range) editor.chain().focus().deleteRange(range).run();
    if (command.dialog) setDialog(command.dialog);
    else command.run(editor.chain().focus()).run();
  }, [editor]);

  const appendParagraphs = useCallback((text) => {
    if (!editor) return;
    const rows = String(text).split(/\n+/).map((line) => line.trim()).filter(Boolean);
    if (!rows.length) return;
    const nodes = rows.map((row) => ({ type: "paragraph", content: [{ type: "text", text: row }] }));
    if (!editor.getText().trim() && !/<(img|table|hr|input)/.test(editor.getHTML())) editor.commands.setContent({ type: "doc", content: nodes });
    else {
      const last = editor.state.doc.lastChild;
      const end = editor.state.doc.content.size;
      const empty = last?.type.name === "paragraph" && !last.content.size;
      editor.commands.insertContentAt(empty ? { from: end - last.nodeSize, to: end } : end, nodes);
    }
    editor.commands.focus("end");
  }, [editor]);

  useImperativeHandle(ref, () => ({
    appendParagraphs,
    getContent: () => latest.current,
    getText: () => editor?.getText({ blockSeparator: "\n" }).trim() || "",
    openSource: () => setDialog("source"),
  }), [appendParagraphs, editor]);

  const commands = slash && !slash.closed ? findCommands(slash.query) : [];
  const [picked, setPicked] = useState(0);
  const index = Math.min(picked, Math.max(0, commands.length - 1));
  const choose = (command) => { setPicked(0); setSlash(null); run(command, { from: slash.from, to: slash.from + slash.query.length + 1 }); };
  useEffect(() => {
    keys.current = commands.length ? (event) => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        setPicked((index + (event.key === "ArrowDown" ? 1 : commands.length - 1)) % commands.length);
        return true;
      }
      if (event.key === "Enter" || event.key === "Tab") { choose(commands[index]); return true; }
      if (event.key === "Escape") { event.stopPropagation(); setSlash({ ...slash, closed: true }); return true; }
      return false;
    } : null;
  });

  if (!editor) return <div className="note-ce" aria-busy="true" />;
  const bar = editable && toolbar && <NoteToolbar editor={editor} run={run} compact={compact} end={toolbarEnd} onSource={() => setDialog("source")} />;
  return (
    <div className="ne">
      {bar && (toolbarHost === undefined ? bar : toolbarHost && createPortal(bar, toolbarHost))}
      <EditorContent editor={editor} className="ne-page" onMouseDown={(event) => {
        // Klepnutí do prázdné plochy pod textem pokračuje v psaní na konci.
        if (!editable || event.target !== event.currentTarget) return;
        event.preventDefault();
        editor.commands.focus("end");
      }} />
      {commands.length > 0 && <InsertMenu label="Vložit" commands={commands} index={index} at={slash.at} onPick={choose} onHover={setPicked} />}
      {dialog === "link" && <LinkDialog editor={editor} onClose={() => setDialog("")} />}
      {dialog === "image" && <ImageDialog editor={editor} onClose={() => setDialog("")} />}
      {dialog === "source" && <SourceDialog editor={editor} title={title} editable={editable} getContent={() => latest.current} onClose={() => setDialog("")} />}
    </div>
  );
});

export default NoteBlockEditor;
