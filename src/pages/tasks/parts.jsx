import { Glyph } from "../tags/Elements.jsx";
// Drobné části úkolu společné pro řádek, kartu, tabulku i hlavní plochu.
import { CalendarPlus, Flag, Folder, Pin } from "lucide-react";
import { StatusGlyph } from "../../components/tasks/StatusGlyph.jsx";
import { ProjectIcon, colors } from "../projects/ProjectArt.jsx";
import { theme } from "../projects/projectTheme.js";
import { STATUS_SHORT } from "../../constants.js";
import { whenLabel } from "./board.js";

export function Tick({ task: t, ctx }) {
  if (ctx.selection)
    return (
      <label className="mu-tick">
        <input type="checkbox" aria-label={"Vybrat " + t.title} checked={ctx.selection.includes(t.id)} onChange={() => ctx.toggle(t.id)} />
      </label>
    );
  const done = t.status === "done";
  return (
    <button type="button" className="mu-tick" data-status={t.status} disabled={!ctx.can}
      aria-label={(done ? "Vrátit mezi aktivní" : "Označit jako hotové") + " · " + t.title} onClick={(e) => ctx.finish(t, e)}>
      <StatusGlyph status={t.status} size={25} />
    </button>
  );
}

export function StateChip({ task: t, ctx }) {
  return (
    <button type="button" className="mu-chip" data-status={t.status} disabled={!ctx.can}
      aria-label={`Stav ${STATUS_SHORT[t.status]}, změnit · ${t.title}`} onClick={() => ctx.ask("status", t.id)}>
      <span><StatusGlyph status={t.status} size={17} />{STATUS_SHORT[t.status]}</span>
    </button>
  );
}

export function When({ task: t, ctx, card }) {
  const at = ctx.at(t);
  if (at.kind === "done") return card ? null : <span />;
  const label = whenLabel(t, at, ctx.today, ctx.by === "when" ? ctx.starts[t.id] : undefined);
  const fixed = at.at != null && ["today", "tomorrow", "next"].includes(at.kind);
  return (
    <button type="button" className="mu-when" data-kind={label ? at.kind : "none"} data-fixed={fixed || undefined} disabled={!ctx.can}
      aria-label={`Naplánovat · ${t.title}${label ? ` · teď ${label}` : ""}`} onClick={() => ctx.ask("plan", t.id)}>
      {fixed && <Pin aria-hidden="true" className="mu-pin" />}
      {label || <CalendarPlus aria-hidden="true" />}
    </button>
  );
}

export const projectColor = (p) => (p ? colors[theme(p)] || "var(--zt-action)" : "var(--zt-muted)");
export function FirstTag({ task, ctx }) {
  const tag = task.tagIds.map(id => ctx.tagMarks?.[id]).find(Boolean);
  return tag?.icon && <span style={{color:tag.color, display:"inline-flex", verticalAlign:"middle", marginRight:4}}>
    <Glyph name={tag.icon} size={14} />
  </span>;
}
export function ProjectName({ project: p }) {
  return (
    <span className="mu-project" style={{ "--pc": projectColor(p) }}>
      {p ? <ProjectIcon project={p} fallbackIndex={theme(p)} size={15} /> : <Folder size={15} aria-hidden="true" />}
      <span>{p?.name || "Bez projektu"}</span>
    </span>
  );
}
export const HighFlag = () => <span className="mu-high" role="img" aria-label="Vysoká priorita"><Flag fill="currentColor" /></span>;
