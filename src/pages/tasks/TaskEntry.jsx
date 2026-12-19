import { useState } from "react";
import {
  CalendarDays,
  ChevronDown,
  Clock,
  CornerDownRight,
  Ellipsis,
  Hourglass,
  Layers,
  ListChecks,
  Star,
  UserPlus,
  Tags,
} from "lucide-react";
import {
  StatusGlyph,
  PriorityGlyph,
} from "../../components/tasks/TaskDetailControls.jsx";
import SwipeTaskCard from "../../components/SwipeTaskCard.jsx";
import { Select } from "../../design/Controls.jsx";
import { STATUSES, PRIORITIES } from "../../constants.js";
import { formatEstimate } from "../../utils/taskDetailFields.js";
import { dateLabel, nextStep, waitingDays } from "./collection.js";

const statuses = Object.entries(STATUSES).map(([value, { label }]) => ({
  value,
  label: (
    <span className="td-option-label" data-status={value}>
      <StatusGlyph status={value} />
      {label}
    </span>
  ),
}));
export default function TaskEntry({
  task: t,
  app,
  lookup,
  order,
  card,
  phone,
  open,
  selecting,
  selected,
  toggle,
  focused,
  today,
}) {
  const [expanded, setExpanded] = useState(false);
  const [editing, edit] = useState(false);
  const canEdit = app.canEditContent && !selecting;
  const done = t.subtasks.filter((s) => s.done).length;
  const person = lookup.person[t.assigneeUserId];
  const tags = t.tagIds.map((id) => lookup.tag[id]).filter(Boolean);
  const days = waitingDays(t);
  const late = t.dueDate && t.dueDate < today && t.status !== "done";
  const show = () => (selecting ? toggle(t.id) : app.setTaskDetail(t.id));
  const update = (patch) => app.updateTask(t.id, patch);
  function cell(name, content, title) {
    return (
      <button
        key={name}
        data-cell={name}
        title={title}
        aria-label={title}
        disabled={!canEdit && name !== "steps"}
        onClick={() =>
          name === "steps" && t.subtasks.length
            ? setExpanded(!expanded)
            : open(name, t.id)
        }
      >
        {content}
      </button>
    );
  }
  const cells = {
    priority: cell(
      "priority",
      <span data-priority={t.priority || "none"}>
        <PriorityGlyph priority={t.priority} size={15} />
        <span>{PRIORITIES[t.priority]?.label || "—"}</span>
      </span>,
      "Priorita · " + (PRIORITIES[t.priority]?.label || "Bez priority"),
    ),
    date: cell(
      "date",
      <>
        <CalendarDays size={15} />
        {t.dueDate ? dateLabel(t.dueDate, today) : "—"}
      </>,
      "Termín · " + dateLabel(t.dueDate, today),
    ),
    steps: cell(
      "steps",
      t.subtasks.length ? (
        <>
          <ListChecks size={16} />
          {done}/{t.subtasks.length}
          <ChevronDown size={12} />
        </>
      ) : (
        "—"
      ),
      "Podúkoly · " + done + "/" + t.subtasks.length,
    ),
    project: cell(
      "project",
      <>
        <Layers size={15} />
        <span>{lookup.project[t.projectId] || "Bez projektu"}</span>
      </>,
      "Projekt · " + (lookup.project[t.projectId] || "Bez projektu"),
    ),
    tags: cell(
      "tags",
      tags.length ? (
        <span className="tc-tag">
          {tags[0]}
          {tags.length > 1 ? " +" + (tags.length - 1) : ""}
        </span>
      ) : (
        <Tags size={15} />
      ),
      "Štítky · " + tags.join(", "),
    ),
    person: cell(
      "person",
      person ? (
        <span className="tc-avatar">
          {person
            .split(/\s+/)
            .slice(0, 2)
            .map((s) => s[0])
            .join("")
            .toUpperCase()}
        </span>
      ) : (
        <UserPlus size={16} />
      ),
      "Řešitel · " + (person || "Nepřiřazeno"),
    ),
  };
  const entry = (
    <article
      data-status={t.status}
      data-late={late || undefined}
      data-selected={selected}
      className="tc-entry"
      onContextMenu={(e) => {
        e.preventDefault();
        open("more", t.id);
      }}
      onClick={(e) => {
        if (!e.target.closest("button,input")) show();
      }}
    >
      <div className="tc-row">
        {selecting ? (
          <input
            type="checkbox"
            aria-label={"Vybrat " + t.title}
            checked={selected}
            onChange={() => toggle(t.id)}
          />
        ) : (
          <div className="tc-state" data-swipe-ignore="true">
            <StatusGlyph status={t.status} size={25} />
            <Select
              aria-label={
                "Stav · " + STATUSES[t.status]?.label + " · " + t.title
              }
              value={t.status}
              disabled={!canEdit}
              onChange={(status) => update({ status })}
              options={statuses}
            />
          </div>
        )}
        {editing ? (
          <input
            aria-label="Název úkolu"
            autoFocus
            defaultValue={t.title}
            onBlur={(e) => {
              const title = e.target.value.trim();
              if (title && title !== t.title) update({ title });
              edit(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.target.blur();
              if (e.key === "Escape") {
                e.target.value = t.title;
                e.target.blur();
              }
            }}
          />
        ) : (
          <button
            className="tc-title"
            title={t.title}
            onClick={show}
            onKeyDown={(e) => {
              if (canEdit && e.key === "F2") edit(true);
            }}
          >
            {t.starred && <Star size={15} fill="currentColor" />}
            <span className="tc-title-text">{t.title}</span>
            {!card && days >= 3 && <small className="tc-danger">{days} d bez reakce</small>}
            {!card && (t.dueDate || lookup.project[t.projectId]) && (
              <small className="tc-sub" data-late={late || undefined}>
                {t.dueDate && <span><CalendarDays size={12} />{dateLabel(t.dueDate, today)}</span>}
                {lookup.project[t.projectId] && <span><Layers size={12} />{lookup.project[t.projectId]}</span>}
              </small>
            )}
          </button>
        )}
        {!card && order.map((key) => cells[key])}
        <button
          className="tc-more"
          aria-label={"Možnosti · " + t.title}
          onClick={() => open("more", t.id)}
        >
          <Ellipsis size={19} />
        </button>
      </div>
      {card && (
        <>
          <div className="tc-meta tc-card-meta">
            {lookup.project[t.projectId] && cells.project}
            {t.estimateMinutes > 0 && (
              <span className="tc-duration">
                <Clock size={13} />
                {formatEstimate(t.estimateMinutes)}
              </span>
            )}
            {t.status !== "done" && t.waitingFor?.includes(":") && (
              <span className="tc-duration">
                <Hourglass size={13} />
                {t.waitingFor.split(":")[0]}
              </span>
            )}
          </div>
          <p className="tc-card-note">
            {days >= 3 && <strong className="tc-danger">{days} d bez reakce · </strong>}
            {t.status !== "done" && t.waitingFor ? (
              t.waitingFor.includes(":") ? t.waitingFor.split(":").slice(1).join(":").trim() : t.waitingFor
            ) : nextStep(t) ? (
              <><CornerDownRight size={13} />{nextStep(t).text}</>
            ) : t.description}
          </p>
          <div className="tc-meta tc-card-foot">
            <span className="tc-pill" data-status={t.status}>
              <StatusGlyph status={t.status} size={14} />
              {STATUSES[t.status]?.label}
            </span>
            <span className="tc-card-icons">
              {t.subtasks.length > 0 && cells.steps}
              {t.priority && cells.priority}
              {person && cells.person}
            </span>
          </div>
          {(t.dueDate || tags.length > 0) && (
            <div className="tc-meta tc-card-bottom">
              {t.dueDate ? cells.date : <span />}
              {tags.length > 0 && cells.tags}
            </div>
          )}
        </>
      )}
    </article>
  );
  return (
    <div className="tc-item" data-focused={focused} data-task={t.id}>
      {phone && canEdit ? (
        <SwipeTaskCard
          task={t}
          onStatusChange={(id, status, options) =>
            app.updateTask(id, { status }, options)
          }
          onClick={(e) => {
            if (!e?.target.closest("button,input")) show();
          }}
        >
          {entry}
        </SwipeTaskCard>
      ) : (
        entry
      )}
      {expanded && (
        <div className="tc-steps">
          {t.subtasks.map((s, i) => (
            <label key={s.id || i}>
              <input
                disabled={!canEdit}
                type="checkbox"
                checked={!!s.done}
                onChange={() =>
                  update((current) => ({
                    subtasks: current.subtasks.map((step, index) =>
                      index === i && step.id === s.id
                        ? { ...step, done: !step.done, pinnedNext: false }
                        : step,
                    ),
                  }))
                }
              />
              {s.text}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
