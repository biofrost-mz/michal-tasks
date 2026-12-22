import React from "react";
import { CalendarClock } from "lucide-react";
import Icon from "../Icon.jsx";
import { taskDetailPilot } from "../tasks/taskPilot.js";
import { formatDate } from "../../locale.js";
import { getNextRecurrenceDueDate, localToday, RECURRENCE_LABELS } from "../../services/recurrenceService.js";

const RECURRENCE_OPTIONS = [
  { value: null, label: "Žádné" },
  { value: "daily", label: "Každý den" },
  { value: "weekdays", label: "Pracovní dny" },
  { value: "weekly", label: "Každý týden" },
  { value: "biweekly", label: "Každé 2 týdny" },
  { value: "monthly", label: "Každý měsíc" },
];

export function TaskReminderSection({ task, canEditContent, remindAtDraft, setRemindAtDraft, onUpdate }) {
  const handleBlur = (e) => {
    if (!canEditContent) return;
    const val = e.target.value ? new Date(e.target.value).toISOString() : null;
    if (val !== (task.remindAt ?? null)) onUpdate({ remindAt: val });
  };

  const inputEl = (
    <input
      type="datetime-local"
      disabled={!canEditContent}
      className={taskDetailPilot ? undefined : "detail-input"}
      aria-label={taskDetailPilot ? "Připomínka e-mailem" : undefined}
      value={remindAtDraft}
      onChange={(e) => setRemindAtDraft(e.target.value)}
      onBlur={handleBlur}
      style={taskDetailPilot ? undefined : { width: "auto" }}
    />
  );

  return (
    <div className="detail-sect td-reminder">
      <div className="detail-h">Připomínka e-mailem</div>
      <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        {taskDetailPilot ? (
          <label className="td-date" data-empty={!remindAtDraft || undefined} data-disabled={!canEditContent || undefined}>
            <CalendarClock size={16} aria-hidden="true" />
            <span aria-hidden="true">
              {remindAtDraft
                ? formatDate(new Date(remindAtDraft).toISOString(), { weekday: "short", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })
                : "Vybrat datum a čas"}
            </span>
            {inputEl}
          </label>
        ) : inputEl}
        {task.remindAt && canEditContent && (
          <button
            className="btn danger"
            onClick={() => { setRemindAtDraft(""); onUpdate({ remindAt: null }); }}
            style={{ fontSize: 12 }}
          >
            <Icon name="x" size={12} color="currentColor" strokeWidth={2} /> Zrušit
          </button>
        )}
      </div>
      {task.remindAt && (
        <div style={{ fontSize: 12, color: "var(--text-3)", marginTop: 5 }}>
          Nastaveno: {formatDate(task.remindAt, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}
        </div>
      )}
    </div>
  );
}

export function TaskRecurrenceSection({ task, canEditContent, updateTask }) {
  return (
    <div className="detail-sect td-repeat">
      <div className="detail-h">Opakování</div>
      <div className="row" style={{ flexWrap: "wrap", gap: 6 }}>
        {RECURRENCE_OPTIONS.map(({ value, label }) => {
          const active = (task.recurrence ?? null) === value;
          return (
            <span
              key={String(value)}
              className={`chip ${active ? "active" : ""}`}
              aria-disabled={!canEditContent || undefined}
              onClick={() => { if (canEditContent) updateTask(task.id, { recurrence: value }); }}
              style={{ cursor: canEditContent ? "pointer" : "default" }}
            >
              {label}
            </span>
          );
        })}
      </div>
      {task.recurrence && (
        <>
          <div style={{ marginTop: 8, fontSize: 12, color: "var(--text-3)" }}>
            ↺ Opakuje se <strong style={{ color: "var(--text-2)" }}>
              {(RECURRENCE_LABELS[task.recurrence] || task.recurrence).toLowerCase()}
            </strong> — po dokončení se automaticky vytvoří nový úkol.
          </div>
          {canEditContent && (
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              <button
                className="btn"
                style={{ fontSize: 12, gap: 5, display: "inline-flex", alignItems: "center" }}
                title="Přeskočí toto opakování a posune termín na příští"
                onClick={() => {
                  if (!task.dueDate) return;
                  const nextDue = getNextRecurrenceDueDate(task.recurrence, task.dueDate, undefined, localToday());
                  if (nextDue) updateTask(task.id, { dueDate: nextDue });
                }}
              >
                <Icon name="skip-forward" size={12} color="currentColor" strokeWidth={2} />
                Přeskočit
              </button>
              <button
                className="btn"
                style={{ fontSize: 12, gap: 5, display: "inline-flex", alignItems: "center", color: "var(--text-3)" }}
                title="Zastavit opakování tohoto úkolu"
                onClick={() => updateTask(task.id, { recurrence: null })}
              >
                <Icon name="x-circle" size={12} color="currentColor" strokeWidth={2} />
                Zastavit
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
