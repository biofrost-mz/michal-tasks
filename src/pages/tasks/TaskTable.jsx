// Tabulka: název zůstává na místě a celý se zalamuje, sloupce jdou seřadit klepnutím.
import { ArrowDown, ArrowUp } from "lucide-react";
import { PRIORITIES } from "../../constants.js";
import { formatEstimate } from "../../utils/taskDetailFields.js";
import { PriorityGlyph } from "../../components/tasks/TaskDetailControls.jsx";
import { columns, dateLabel } from "./collection.js";
import { stepsDone } from "./board.js";
import { FirstTag, ProjectName, StateChip, Tick, When } from "./parts.jsx";

export function TaskTable({ rows, ctx, order, sort, onSort, dense }) {
  const cell = {
    project: (t) => <button type="button" disabled={!ctx.can} onClick={() => ctx.ask("project", t.id)}><ProjectName project={ctx.projects[t.projectId]} /></button>,
    when: (t) => (t.status === "done" ? "Hotovo" : <When task={t} ctx={ctx} />),
    date: (t) => <button type="button" disabled={!ctx.can} className={ctx.at(t).overdue ? "mu-late" : undefined} onClick={() => ctx.ask("date", t.id)}>{t.dueDate ? dateLabel(t.dueDate, ctx.today) : "—"}</button>,
    estimate: (t) => <button type="button" disabled={!ctx.can} onClick={() => ctx.ask("estimate", t.id)}>{t.estimateMinutes ? formatEstimate(t.estimateMinutes) : "—"}</button>,
    priority: (t) => <button type="button" disabled={!ctx.can} onClick={() => ctx.ask("priority", t.id)}>{t.priority ? <span className="mu-priority" data-priority={t.priority}><PriorityGlyph priority={t.priority} size={15} />{PRIORITIES[t.priority].label}</span> : "—"}</button>,
    steps: (t) => <button type="button" onClick={() => ctx.ask("steps", t.id)}>{t.subtasks.length ? stepsDone(t) + "/" + t.subtasks.length : "—"}</button>,
    tags: (t) => { const tags = t.tagIds.map((id) => ctx.lookup.tag[id]).filter(Boolean); return <button type="button" disabled={!ctx.can} onClick={() => ctx.ask("tags", t.id)}><FirstTag task={t} ctx={ctx} />{tags.length ? tags[0] + (tags.length > 1 ? " +" + (tags.length - 1) : "") : "—"}</button>; },
    person: (t) => <button type="button" disabled={!ctx.can} onClick={() => ctx.ask("person", t.id)}>{ctx.lookup.person[t.assigneeUserId] || "—"}</button>,
  };
  const head = (key, name) => {
    const dir = sort === key ? "ascending" : sort === "-" + key ? "descending" : "none";
    return (
      <th key={key} scope="col" aria-sort={dir}>
        <button type="button" onClick={() => onSort(dir === "none" ? key : dir === "ascending" ? "-" + key : "default")}>{name}{dir !== "none" && (dir === "ascending" ? <ArrowUp aria-hidden="true" /> : <ArrowDown aria-hidden="true" />)}</button>
      </th>
    );
  };
  return (
    <div className="mu-table" data-dense={dense || undefined} tabIndex={0} role="region" aria-label="Tabulka úkolů">
      <table>
        <thead><tr>{head("title", "Název")}{head("status", "Stav")}{order.map((k) => head(k, columns[k]))}</tr></thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id} data-task={t.id} data-status={t.status} data-focused={ctx.focused === t.id || undefined} onContextMenu={(e) => { if (ctx.can && !ctx.phone) { e.preventDefault(); ctx.ask("more", t.id); } }}>
              <td><div><Tick task={t} ctx={ctx} /><button type="button" className="mu-main" onClick={() => (ctx.selection ? ctx.toggle(t.id) : ctx.open(t.id))}>{t.title}</button></div></td>
              <td><StateChip task={t} ctx={ctx} /></td>
              {order.map((k) => <td key={k} data-cell={k}>{cell[k](t)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
