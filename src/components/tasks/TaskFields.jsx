import { useTagMarks } from "../../pages/tags/useTagMarks.js";
import { Glyph } from "../../pages/tags/Elements.jsx";
// Pole úkolu v okně. Nový úkol, Upravit úkol i Převést na úkol je mají stejná a na stejném místě.
import { useRef, useState } from "react";
import { Bell, CalendarDays, ChevronDown, Flag, FolderPlus, Hourglass, Plus, Repeat, SlidersHorizontal, Tag, Timer, UserRound, X } from "lucide-react";
import { Dialog, Field, IconButton } from "../../design/Controls.jsx";
import { ActionList, ChoiceList, ChoiceTiles } from "../../design/Choices.jsx";
import Button from "../ui/Button.jsx";
import TagsPickerSheet from "../task-drawer/TagsPickerSheet.jsx";
import { DueChoice, ProjectChoice, ProjectGlyph, ReminderChoice, estimateOptions, priorityOptions, recurrenceOptions, statusOptions } from "../pickers/pickers.jsx";
import { dueText, formatMoment } from "../pickers/dates.js";
import { formatEstimate } from "../../utils/taskDetailFields.js";
import "./fields.css";

const option = (list, value) => list.find((o) => o.value === value);

// Dlaždice vlastnosti: všechny jsou stejně velké. Prázdná ukazuje název pole, vyplněná nad ním i hodnotu.
// ai = doplnila ji umělá inteligence.
function Tile({ icon, name, value, color, ai, ...props }) {
  return (
    <button type="button" className="nt-tile" data-set={Boolean(value) || undefined} data-ai={ai || undefined}
      aria-label={value ? `${name}: ${value}${ai ? ", návrh AI" : ""}` : name} {...props}>
      <span className="nt-tile-icon" style={value && color ? { color } : undefined} aria-hidden="true">{icon}</span>
      <span className="nt-tile-text">{value && <small>{name}</small>}<span>{value || name}</span></span>
    </button>
  );
}

function NewProject({ onCreate }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState("#3b82f6");
  if (!open) return <ActionList actions={[{ label: "Nový projekt", icon: FolderPlus, tone: "var(--zt-action)", onClick: () => setOpen(true) }]} />;
  // Bez <form>: v Přehledu by ležel uvnitř formuláře úkolu.
  const create = () => { if (name.trim()) onCreate(name.trim(), color); };
  return (
    <div className="nt-inline">
      <input className="nt-input" name="new-project-name" autoComplete="off" autoFocus placeholder="Název projektu" aria-label="Název nového projektu"
        value={name} onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); create(); } }} />
      <input type="color" className="nt-color" value={color} onChange={(e) => setColor(e.target.value)} aria-label="Barva projektu" />
      <Button disabled={!name.trim()} onClick={create}>Vytvořit</Button>
    </div>
  );
}

export function TitleField({ inputRef, value, onChange, children, ...props }) {
  return (
    <div className="nt-title">
      <input ref={inputRef} name="task-title" autoComplete="off" placeholder="Název úkolu" aria-label="Název úkolu" maxLength={200}
        value={value} onChange={(e) => onChange(e.target.value)} {...props} />
      {children}
    </div>
  );
}

/** steps: { id, title, done }. S onToggle jdou podúkoly i odškrtnout. */
export function StepsField({ label = "Podúkoly", steps, onRemove, onToggle, text, onText, onAdd, action, autoFocus }) {
  return (
    <section className="nt-steps-box">
      <div className="nt-head">
        <span className="zt-group-label">{label}{steps.length ? ` · ${steps.length}` : ""}</span>
        {action}
      </div>
      {steps.length > 0 && (
        <ul className="nt-steps">
          {steps.map((s, i) => (
            <li key={s.id || i} data-done={s.done || undefined}>
              {onToggle ? (
                <label><input type="checkbox" className="nt-check" checked={Boolean(s.done)} onChange={() => onToggle(s)} /><span>{s.title}</span></label>
              ) : <span>{s.title}</span>}
              <IconButton label={`Odebrat podúkol ${s.title}`} icon={X} onClick={() => onRemove(s)} />
            </li>
          ))}
        </ul>
      )}
      <div className="nt-add">
        <input className="nt-input" type="text" value={text} aria-label="Nový podúkol" placeholder="Přidat podúkol" autoFocus={autoFocus}
          onChange={(e) => onText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onAdd(); } }} />
        <IconButton label="Přidat podúkol" icon={Plus} onClick={onAdd} disabled={!text.trim()} />
      </div>
    </section>
  );
}

/**
 * Mřížka vlastností. Projekt, termín, priorita a štítky jsou vidět vždy, extra a more až pod „Další možnosti“.
 * value: { projectId, dueDate, priority, tagIds, status, waitingFor, estimateMinutes, recurrence, remindAt, assignee }
 * onChange(klíč, hodnota); prázdná hodnota je null, u termínu "". more jsou vlastní dlaždice okna.
 */
export function TaskFields({ value: v, onChange, projects, tags, members = [], userId, extra = [], statuses = statusOptions, more = [], aiFilled = {}, disabled = false, onCreateProject, onCreateTag }) {
  const [expanded, setExpanded] = useState(false);
  const [sheet, setSheet] = useState("");
  const waitingRef = useRef(null);
  const back = () => setSheet("");
  // Výběr jedné hodnoty zavře stránku a vrátí se do formuláře.
  const pick = (key, empty = null) => (value) => { onChange(key, value || empty); back(); };
  const project = projects.find((p) => p.id === v.projectId);
  const marks = useTagMarks();
  const chosenTags = tags.filter((t) => v.tagIds.includes(t.id));
  const priority = v.priority && option(priorityOptions, v.priority);
  const status = option(statusOptions, v.status) || statusOptions[0];
  const assignee = members.find((x) => x.userId === v.assignee);
  const memberName = (x) => (x.userId === userId ? "Já" : x.displayName || x.email || "Člen týmu");
  const tile = {
    status: { icon: status.icon, name: "Stav", value: v.status === "todo" ? "" : status.label, color: status.color },
    waitingFor: { icon: <Hourglass />, name: "Čekám na", value: v.waitingFor?.trim() },
    estimateMinutes: { icon: <Timer />, name: "Odhad", value: v.estimateMinutes ? formatEstimate(v.estimateMinutes) : "" },
    recurrence: { icon: <Repeat />, name: "Opakování", value: v.recurrence ? option(recurrenceOptions, v.recurrence)?.label : "" },
    remindAt: { icon: <Bell />, name: "Připomínka", value: v.remindAt ? formatMoment(v.remindAt) : "" },
    assignee: { icon: <UserRound />, name: "Řešitel", value: v.assignee ? (assignee ? memberName(assignee) : "Člen týmu") : "" },
  };
  const extras = [
    ...extra
      .filter((key) => key !== "assignee" || members.length > 1 || v.assignee)
      .flatMap((key) => (key === "status" && v.status === "waiting" ? ["status", "waitingFor"] : [key]))
      .map((key) => ({ key, ai: key in aiFilled, onClick: () => setSheet(key), ...tile[key] })),
    ...more,
  ];
  // Co je nastavené pod „Další možnosti“, je vidět i po sbalení.
  const extrasText = extras.map((x) => x.value).filter(Boolean).join(" · ");
  const main = (key, props) => <Tile disabled={disabled} ai={key in aiFilled} onClick={() => setSheet(key)} {...props} />;
  return (
    <>
      <div className="nt-tiles">
        {main("projectId", { icon: <ProjectGlyph project={project} />, name: "Projekt", value: project?.name })}
        {main("dueDate", { icon: <CalendarDays />, name: "Termín", value: dueText(v.dueDate) })}
        {main("priority", { icon: priority ? priority.icon : <Flag />, name: "Priorita", value: priority?.label, color: priority?.color })}
        {main("tagIds", { icon: marks[chosenTags[0]?.id]?.icon ? <Glyph name={marks[chosenTags[0].id].icon} /> : <Tag />, name: "Štítky", color: chosenTags[0]?.color, value: chosenTags.length > 2 ? `${chosenTags[0].name} +${chosenTags.length - 1}` : chosenTags.map((t) => t.name).join(", ") })}
      </div>
      <button type="button" className="nt-more" aria-expanded={expanded} aria-label={!expanded && extrasText ? `Další možnosti: ${extrasText}` : undefined}
        data-ai={(!expanded && "status" in aiFilled) || undefined} onClick={() => setExpanded(!expanded)}>
        <SlidersHorizontal aria-hidden="true" />
        <span>Další možnosti</span>
        {!expanded && extrasText && <small>{extrasText}</small>}
        <ChevronDown aria-hidden="true" />
      </button>
      {expanded && <div className="nt-tiles">{extras.map(({ key, ...x }) => <Tile key={key} disabled={disabled} {...x} />)}</div>}

      <Dialog open={sheet === "projectId"} title="Projekt" onClose={back}>
        <ProjectChoice projects={projects.filter((p) => p.status === "active" || !p.status || p.id === v.projectId)} value={v.projectId || ""} onChange={pick("projectId")} />
        {onCreateProject && <NewProject onCreate={async (name, color) => { if (await onCreateProject(name, color)) back(); }} />}
      </Dialog>
      <Dialog open={sheet === "dueDate"} title="Termín" onClose={back}>
        <DueChoice value={v.dueDate} onChange={pick("dueDate", "")} />
      </Dialog>
      <Dialog open={sheet === "priority"} title="Priorita" onClose={back}>
        <ChoiceList label="Priorita" options={priorityOptions} value={v.priority || ""} onChange={pick("priority")} />
      </Dialog>
      <Dialog open={sheet === "tagIds"} title="Štítky" onClose={back}>
        <TagsPickerSheet selectedIds={v.tagIds} tags={tags} canEditContent onDone={back} onCreateTag={onCreateTag}
          onToggleTag={(id) => onChange("tagIds", v.tagIds.includes(id) ? v.tagIds.filter((x) => x !== id) : [...v.tagIds, id])} />
      </Dialog>
      <Dialog open={sheet === "status"} title="Stav" onClose={back}>
        <ChoiceList label="Stav" options={statuses} value={v.status}
          onChange={(value) => { onChange("status", value); setSheet(value === "waiting" ? "waitingFor" : ""); }} />
      </Dialog>
      <Dialog open={sheet === "waitingFor"} title="Čekám na" icon={Hourglass} onClose={back} initialFocus={waitingRef} footer={<Button onClick={back}>Hotovo</Button>}>
        <Field label="Na koho nebo na co čekám" hint="Nepovinné, můžeš doplnit později.">
          <input ref={waitingRef} className="nt-input" name="waiting-for" autoComplete="off" maxLength={200} value={v.waitingFor || ""}
            onChange={(e) => onChange("waitingFor", e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); back(); } }} />
        </Field>
      </Dialog>
      <Dialog open={sheet === "estimateMinutes"} title="Odhad" onClose={back}>
        <ChoiceTiles label="Odhad" options={option(estimateOptions, v.estimateMinutes || null) ? estimateOptions : [{ value: v.estimateMinutes, label: formatEstimate(v.estimateMinutes), icon: <Timer /> }, ...estimateOptions]}
          value={v.estimateMinutes || null} onChange={pick("estimateMinutes")} />
      </Dialog>
      <Dialog open={sheet === "recurrence"} title="Opakování" onClose={back}>
        <ChoiceList label="Opakování" options={recurrenceOptions} value={v.recurrence || ""} onChange={pick("recurrence")} />
      </Dialog>
      <Dialog open={sheet === "remindAt"} title="Připomínka" onClose={back}>
        <ReminderChoice value={v.remindAt} onChange={pick("remindAt")} />
      </Dialog>
      <Dialog open={sheet === "assignee"} title="Řešitel" onClose={back}>
        <ChoiceList label="Řešitel" value={v.assignee || ""} onChange={pick("assignee")}
          options={[{ value: "", label: "Nepřiřazeno", icon: <UserRound /> }, ...members.map((x) => ({ value: x.userId, label: memberName(x), icon: <UserRound /> }))]} />
      </Dialog>
    </>
  );
}
