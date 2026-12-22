import { noteToHtmlPage, noteToMarkdown } from "./noteContent.js";

export function downloadNote(note, format = "md") {
  if (!note || typeof document === "undefined") return false;
  const html = format === "html";
  const blob = new Blob([html ? noteToHtmlPage(note) : noteToMarkdown(note)], { type: `text/${html ? "html" : "markdown"};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const name = (note.title || "poznamka").replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 80) || "poznamka";
  Object.assign(document.createElement("a"), { href: url, download: `${name}.${html ? "html" : "md"}` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}
