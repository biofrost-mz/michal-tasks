import { CalendarClock, CircleDot, CodeXml, Download, Folder, History, LayoutTemplate, Link2, Palette, Plus, SquareCheckBig, Tag } from "lucide-react";
import { ProjectGlyph } from "../../components/pickers/pickers.jsx";
import { NOTE_STATUSES } from "../../constants.js";
import { coverNames } from "./Cover.jsx";
import { noteShortDate, wordsLabel } from "./model.js";

function Row({ icon: _Icon, glyph, label, value, onClick, disabled }) {
  return (
    <button type="button" className="nl-side-row" aria-label={value ? `${label}: ${value}` : label} disabled={disabled} onClick={onClick}>
      {glyph || <_Icon size={17} aria-hidden="true" />}
      <span>{label}</span>
      {value && <b>{value}</b>}
    </button>
  );
}

/* Panel vlastností vedle poznámky na širokém displeji. */
export default function NoteSide({ note, cover, project, review, linked, related, words, canEdit, saved, onDialog, onOpenItem, onOpenNote, onTemplate, onExport, onSource }) {
  const tags = note.tags || [];
  return (
    <aside className="nl-side" aria-label="Vlastnosti poznámky">
      <h2>Vlastnosti</h2>
      <Row icon={CircleDot} label="Stav" value={(NOTE_STATUSES[note.status] || NOTE_STATUSES.draft).label} onClick={() => onDialog("properties")} />
      <Row glyph={<ProjectGlyph project={project} size={17} />} label="Projekt" value={project?.name || "Bez projektu"} onClick={() => onDialog("properties")} />
      <Row icon={Tag} label="Štítky" value={tags.length > 2 ? `${tags.slice(0, 2).join(", ")} +${tags.length - 2}` : tags.join(", ") || "Bez štítků"} onClick={() => onDialog("properties")} />
      <Row icon={CalendarClock} label="Vrátit se" value={noteShortDate(review) || "Nenastaveno"} onClick={() => onDialog("review")} />
      <Row icon={Palette} label="Vzhled" value={coverNames[cover?.color ?? 0]} onClick={() => onDialog("cover")} />
      <h2>Souvislosti</h2>
      {linked.map((item) => <Row key={`${item.type}:${item.id}`} icon={item.type === "task" ? SquareCheckBig : Folder} label={item.title} onClick={() => onOpenItem(item)} />)}
      {related.slice(0, 4).map(({ note: other }) => <Row key={other.id} icon={Link2} label={other.title || "Bez názvu"} onClick={() => onOpenNote(other.id)} />)}
      <Row icon={Plus} label="Připojit" onClick={() => onDialog("links")} />
      <h2>Další</h2>
      <Row icon={History} label="Historie verzí" onClick={() => onDialog("versions")} />
      {canEdit && <Row icon={LayoutTemplate} label="Uložit jako šablonu" disabled={!saved} onClick={onTemplate} />}
      <Row icon={CodeXml} label="HTML kód" onClick={onSource} />
      <Row icon={Download} label="Stáhnout HTML" onClick={() => onExport("html")} />
      <Row icon={Download} label="Stáhnout Markdown" onClick={() => onExport("md")} />
      <footer>{wordsLabel(words)}</footer>
    </aside>
  );
}
