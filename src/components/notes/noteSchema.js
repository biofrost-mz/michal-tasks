// Prvky editoru poznámek. Ukládá se stejné HTML jako dřív, takže karty, checklisty i export fungují dál.
import { Extension, InputRule, Node, generateHTML, generateJSON, mergeAttributes } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import Link from "@tiptap/extension-link";
import { TableKit } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import { forEditor, safeUrl } from "./noteContent.js";

export const Todo = Node.create({
  name: "todo",
  group: "block",
  content: "inline*",
  defining: true,
  addAttributes() { return { checked: { default: false, rendered: false } }; },
  parseHTML() {
    return [{
      tag: 'div[data-type="todo"]', priority: 60,
      contentElement: (el) => el.querySelector("span") || el,
      getAttrs: (el) => ({ checked: Boolean(el.querySelector("input")?.hasAttribute("checked")) }),
    }];
  },
  renderHTML({ node }) {
    const { checked } = node.attrs;
    return ["div", { "data-type": "todo", ...(checked ? { class: "done" } : {}) },
      ["input", { type: "checkbox", ...(checked ? { checked: "checked" } : {}) }], ["span", 0]];
  },
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement("div"), box = document.createElement("input"), contentDOM = document.createElement("span");
      const label = document.createElement("label");
      dom.dataset.type = "todo"; box.type = "checkbox"; box.setAttribute("aria-label", "Hotovo"); label.contentEditable = "false";
      label.append(box); dom.append(label, contentDOM);
      const show = (n) => { box.checked = n.attrs.checked; dom.classList.toggle("done", n.attrs.checked); };
      show(node);
      box.addEventListener("change", () => {
        const pos = getPos();
        if (!editor.isEditable || typeof pos !== "number") { box.checked = !box.checked; return; }
        editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { checked: box.checked }));
      });
      return {
        dom, contentDOM,
        ignoreMutation: (m) => m.type !== "selection" && !contentDOM.contains(m.target),
        stopEvent: (e) => label.contains(e.target),
        update: (next) => { if (next.type.name !== "todo") return false; show(next); return true; },
      };
    };
  },
  addCommands() {
    return { toggleTodo: () => ({ commands }) => commands.toggleNode("todo", "paragraph") };
  },
  addKeyboardShortcuts() {
    const here = () => { const { $from, empty } = this.editor.state.selection; return $from.parent.type.name === "todo" ? { $from, empty } : null; };
    return {
      Enter: () => {
        const at = here();
        if (!at) return false;
        if (!at.$from.parent.content.size) return this.editor.commands.setNode("paragraph");
        return this.editor.commands.command(({ tr, state, dispatch }) => {
          if (dispatch) {
            tr.deleteSelection();
            tr.split(tr.selection.from, 1, [{ type: state.schema.nodes.todo, attrs: { checked: false } }]).scrollIntoView();
          }
          return true;
        });
      },
      Backspace: () => { const at = here(); return Boolean(at?.empty && !at.$from.parentOffset) && this.editor.commands.setNode("paragraph"); },
      "Mod-Enter": () => { const at = here(); return Boolean(at) && this.editor.commands.updateAttributes("todo", { checked: !at.$from.parent.attrs.checked }); },
    };
  },
  addInputRules() {
    return [new InputRule({
      find: /^\s*\[([ xX]?)\]\s$/,
      handler: ({ range, match, chain }) => { chain().deleteRange(range).setNode("todo", { checked: /x/i.test(match[1]) }).run(); },
    })];
  },
});

export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "paragraph+",
  defining: true,
  addAttributes() { return { icon: { default: "💡", rendered: false } }; },
  parseHTML() {
    return [{
      tag: "div.callout", priority: 60,
      contentElement: (el) => el.querySelector(":scope > div") || el,
      getAttrs: (el) => ({ icon: el.querySelector(".callout-icon")?.textContent.trim() || "💡" }),
    }];
  },
  renderHTML({ node }) {
    return ["div", { class: "callout" }, ["span", { class: "callout-icon", contenteditable: "false" }, node.attrs.icon], ["div", 0]];
  },
  addCommands() { return { toggleCallout: () => ({ commands }) => commands.toggleWrap("callout") }; },
});

/* Zarovnání nadpisů a odstavců. Uloží se jako text-align, které poznámky znaly i dřív. */
const Align = Extension.create({
  name: "align",
  addGlobalAttributes() {
    return [{
      types: ["paragraph", "heading"],
      attributes: { align: {
        default: null,
        parseHTML: (el) => (/^(center|right)$/.test(el.style.textAlign) ? el.style.textAlign : null),
        renderHTML: ({ align }) => (align ? { style: `text-align: ${align}` } : {}),
      } },
    }];
  },
  addCommands() {
    return { setAlign: (align) => ({ commands }) => ["paragraph", "heading"].map((type) => commands.updateAttributes(type, { align })).some(Boolean) };
  },
});

/* Staré vnitřní odkazy mezi poznámkami nemají adresu, jen data-noteid. */
const NoteLink = Link.extend({
  addAttributes() { return { ...this.parent?.(), noteid: { default: null, parseHTML: (el) => el.getAttribute("data-noteid"), renderHTML: ({ noteid }) => (noteid ? { "data-noteid": noteid } : {}) } }; },
  parseHTML() { return [...(this.parent?.() || []), { tag: "a[data-noteid]" }]; },
  renderHTML({ HTMLAttributes }) {
    if (HTMLAttributes["data-noteid"] && !HTMLAttributes.href) return ["a", { "data-noteid": HTMLAttributes["data-noteid"], class: "note-link" }, 0];
    return ["a", mergeAttributes({ target: "_blank", rel: "noopener noreferrer" }, { href: HTMLAttributes.href, "data-noteid": HTMLAttributes["data-noteid"] || undefined }), 0];
  },
});

export const noteExtensions = ({ placeholder = "Začni psát… nebo napiš / pro nabídku" } = {}) => [
  StarterKit.configure({ heading: { levels: [1, 2, 3, 4] }, link: false, underline: false }),
  NoteLink.configure({ openOnClick: false, autolink: true, defaultProtocol: "https", isAllowedUri: (url) => Boolean(safeUrl(url)) }),
  Image.configure({ inline: true }), TableKit.configure({ table: { resizable: false, renderWrapper: true } }),
  Todo, Callout, Align,
  Placeholder.configure({ placeholder }),
];

/* HTML z editoru bez prázdného odstavce, který si editor drží na konci pro psaní. */
export const trimEnd = (html) => String(html || "").replace(/(<p><\/p>)+$/, "");

/* Podoba poznámky po převodu. Porovnáním s původní se pozná, že se něco změní. */
export function convertNote(content) {
  const extensions = noteExtensions();
  return trimEnd(generateHTML(generateJSON(forEditor(content) || "<p></p>", extensions), extensions));
}
