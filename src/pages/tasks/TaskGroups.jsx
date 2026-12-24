// Seznam a karty rozdělené do skupin, s hromadnými akcemi v hlavičkách.
import { useState } from "react";
import {
  AlarmClock, CalendarCheck, CalendarDays, CalendarRange, ChevronDown, CircleCheck, Flag, Hourglass, Inbox, Plus, Scale, Sun, Sunrise,
} from "lucide-react";
import { formatEstimate } from "../../utils/taskDetailFields.js";
import { ProjectGlyph } from "../../components/pickers/pickers.jsx";
import { StatusGlyph } from "../../components/tasks/StatusGlyph.jsx";
import { TaskCard, TaskRow } from "./TaskItem.jsx";

const icons = {
  when: { late: AlarmClock, today: Sun, tomorrow: Sunrise, next: CalendarDays, wait: Hourglass, none: Inbox, done: CircleCheck },
};
export function GroupIcon({ by, group, projects }) {
  if (by === "project") return <ProjectGlyph project={projects[group.key]} size={18} />;
  if (by === "state") return <StatusGlyph status={group.key} size={18} />;
  const _Icon = icons[by]?.[group.key] || Flag;
  return <_Icon aria-hidden="true" />;
}

function AddToday({ onAdd }) {
  const [text, setText] = useState(null);
  if (text === null) return <button type="button" className="mu-add" onClick={() => setText("")}><Plus aria-hidden="true" />Přidat na dnes</button>;
  return (
    <form className="mu-add" onSubmit={(e) => { e.preventDefault(); const title = text.trim(); if (!title) setText(null); else { onAdd(title); setText(""); } }}>
      <Plus aria-hidden="true" />
      <input autoFocus aria-label="Název nového úkolu" placeholder="Co je potřeba udělat?" autoComplete="off" value={text}
        onChange={(e) => setText(e.target.value)} onBlur={() => { if (!text.trim()) setText(null); }}
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setText(null); } }} />
      <button type="submit" onMouseDown={(e) => e.preventDefault()}>Přidat</button>
    </form>
  );
}

// Dlouhé skupiny začínají krátce, zbytek se ukáže na klepnutí.
const limits = { none: 3, done: 20 };

export function TaskGroups({ groups, ctx, cards, over, collapsed, onCollapse, onAdd, actions }) {
  const [more, setMore] = useState([]);
  const _Item = cards ? TaskCard : TaskRow;
  return groups.map((g) => {
    const shut = collapsed.includes(g.key), whenKey = ctx.by === "when" ? g.key : "";
    const limit = whenKey === "none" || g.key === "done" ? limits[g.key] : Infinity;
    const cut = !ctx.selection && !more.includes(g.key) && g.items.length > limit + 1;
    const shown = cut ? g.items.slice(0, limit) : g.items;
    return (
      <section key={g.key} className="mu-group" data-over={(whenKey === "today" && over > 0) || undefined} data-cards={cards || undefined} data-late={whenKey === "late" || undefined} aria-label={g.label}>
        <div className="mu-group-head">
          <button type="button" aria-expanded={!shut} onClick={() => onCollapse(g.key)}>
            <GroupIcon by={ctx.by} group={g} projects={ctx.projects} /><span>{g.label}</span><small className="mu-count">{g.items.length}</small><ChevronDown className="mu-chev" aria-hidden="true" />
          </button>
          {ctx.can && whenKey === "late" ? <button type="button" className="mu-act" onClick={() => actions.toToday(g.items)}><CalendarCheck aria-hidden="true" />Na dnes</button>
            : ctx.can && whenKey === "none" ? <button type="button" className="mu-act" onClick={() => actions.spread(g.items)}><CalendarRange aria-hidden="true" />Rozplánovat</button>
              : whenKey === "today" && over > 0 ? <><small className="mu-over">{ctx.phone ? "+ " + formatEstimate(over) : formatEstimate(over) + " navíc"}</small>{ctx.can && <button type="button" className="mu-act" onClick={actions.level}><Scale aria-hidden="true" />Vyrovnat</button>}</>
                : g.minutes > 0 && <small>{formatEstimate(g.minutes)}</small>}
        </div>
        {!shut && (
          <>
            <div className={cards ? "mu-grid" : "mu-rows"}>{shown.map((t) => <_Item key={t.id} task={t} ctx={ctx} />)}</div>
            {cut && <button type="button" className="mu-add" onClick={() => setMore([...more, g.key])}><ChevronDown aria-hidden="true" />Zobrazit další {g.items.length - shown.length}</button>}
            {onAdd && whenKey === "today" && <AddToday onAdd={onAdd} />}
          </>
        )}
      </section>
    );
  });
}
