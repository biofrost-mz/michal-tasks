import React, { useState } from "react";
import {
  AlarmClock, ArrowLeft, ArrowRight, CalendarArrowUp, CalendarClock, CalendarDays, Check,
  CheckCircle2, Circle, CircleDot, Ellipsis, Flag, ListChecks, Play, SkipForward, Timer, UserPlus, UserRound, X, Zap,
} from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import { PRIORITIES, STATUSES } from "../constants.js";
import { ProjectGlyph } from "../components/pickers/pickers.jsx";
import { dayKey, dueText, formatMoment } from "../components/pickers/dates.js";
import { Calendar } from "../design/Calendar.jsx";
import { formatEstimate } from "../utils/taskDetailFields.js";
import { dateKey, relativeLabel, snoozeUntil, SNOOZE_OPTIONS } from "../navigation/notifications.js";

const TONE = { remind: "gold", due: "red", assigned: "green", quick: "purple" };
const ICON = { remind: AlarmClock, due: CalendarClock, assigned: UserPlus, quick: Zap };

function formatDueShort(dueDate, now) {
  if (!dueDate) return "Bez termínu";
  const key = String(dueDate).slice(0, 10);
  const today = dateKey(now);
  if (key === today) return "Dnes";
  const yest = dateKey(now - 86400000);
  if (key === yest) return "Včera";
  const tom = dateKey(now + 86400000);
  if (key === tom) return "Zítra";
  const [, m, d] = key.split("-").map(Number);
  return `${d}. ${m}.`;
}

const timeOf = (at) => new Date(at).toLocaleTimeString("cs-CZ", { hour: "numeric", minute: "2-digit" });

/** Dny do nejbližšího pondělí (v pondělí až to příští). */
const daysToMonday = (now) => (8 - new Date(now).getDay()) % 7 || 7;

function Fact({ icon, label, children, late = false }) {
  return (
    <div>
      <dt>{icon}{label}</dt>
      <dd className={late ? "is-late" : ""}>{children}</dd>
    </div>
  );
}

export default function NotificationDetail({
  n,
  related = [],
  wsName,
  now,
  walk,
  onClose,
  onUpdate,
  onAct,
  onOpenTarget,
}) {
  const { tasks, projects, workspaceMembers, canEditContent, isMobile, updateTask } = useApp();
  const [menu, setMenu] = useState(null);

  if (!n) return null;

  const task = n.taskId ? tasks.find((t) => t.id === n.taskId) : null;
  const project = task?.projectId ? projects.find((p) => p.id === task.projectId) : null;
  const assignee = task?.assigneeUserId
    ? workspaceMembers?.find((m) => m.userId === task.assigneeUserId)
    : null;
  const status = task ? STATUSES[task.status] : null;
  const priority = task ? PRIORITIES[task.priority] : null;
  const subtasks = Array.isArray(task?.subtasks) ? task.subtasks : [];
  const subDoneCount = subtasks.filter((s) => s.done).length;
  const tone = n.severity === "high" ? "red" : (TONE[n.kind] || "gold");
  const KindIcon = ICON[n.kind] || CalendarClock;
  const isOverdue = task?.dueDate && String(task.dueDate).slice(0, 10) < dateKey(now) && task.status !== "done";

  const advanceOrClose = () => {
    if (walk?.active) walk.next();
    else onClose();
  };

  const finish = (patch, title, change) => {
    onAct([n.id], patch, title, change);
    setMenu(null);
    advanceOrClose();
  };
  const RESOLVED = { resolved: true, read: true };
  const handleDone = () => finish(RESOLVED, "Úkol dokončen", { task, patch: { status: "done" } });
  const handleResolve = () => finish(RESOLVED, "Vyřízeno");
  const handleSnooze = (until) => finish({ snoozedUntil: until, read: false }, `Odloženo: ${formatMoment(until)}`);
  const handleReschedule = (dueDate) => finish(RESOLVED, `Termín: ${dueText(dueDate)}`, { task, patch: { dueDate } });

  const toggleSubtask = (subId) => {
    if (!task) return;
    const nextSubs = subtasks.map((s) => (s.id === subId ? { ...s, done: !s.done } : s));
    updateTask?.(task.id, { subtasks: nextSubs });
  };

  return (
    <>
      <div className="zn-detail-scrim" aria-hidden="true" onClick={onClose} />
      <aside className="zn-detail-sheet zn-vars" role="dialog" aria-modal="true" aria-label={n.title}>
        {walk?.active && (
          <div className="zn-walk-bar">
            <Play size={14} aria-hidden="true" />
            <span>
              Postupně <b>{walk.index + 1}</b> z {walk.total}
            </span>
            <span className="zn-walk-track">
              <i style={{ width: `${((walk.index + 1) / Math.max(1, walk.total)) * 100}%` }} />
            </span>
            <button
              type="button"
              className="zn-peek-link"
              onClick={walk.next}
            >
              <SkipForward size={14} /> Přeskočit
            </button>
          </div>
        )}

        <div className="zn-detail-head">
          <button type="button" className="zn-icon-btn" aria-label="Zavřít detail" onClick={onClose}>
            {isMobile ? <ArrowLeft size={20} /> : <X size={19} />}
          </button>
          <b className="zn-detail-head-title">Upozornění</b>
          <div className="zn-menu-anchor">
            <button
              type="button"
              className="zn-icon-btn"
              aria-label="Další možnosti"
              onClick={() => setMenu(menu === "more" ? null : "more")}
            >
              <Ellipsis size={18} />
            </button>
            {menu === "more" && (
              <div className="zn-menu-pop" role="menu">
                <button
                  type="button"
                  className="zn-menu-item"
                  onClick={() => { onUpdate([n.id], { read: !n.read }); setMenu(null); }}
                >
                  {n.read ? "Označit jako nepřečtené" : "Označit jako přečtené"}
                </button>
                <button
                  type="button"
                  className="zn-menu-item"
                  onClick={() => { setMenu(null); onOpenTarget(n); }}
                >
                  {n.kind === "quick" ? "Otevřít Rychlý seznam" : "Otevřít celý úkol"}
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="zn-detail-intro">
          <span className={`zn-icon tone-${tone}`} aria-hidden="true"><KindIcon size={22} /></span>
          <div>
            <span className={`zn-detail-reason tone-${tone}`}>{n.reason}</span>
            <h2 className="zn-detail-title">{n.title}</h2>
            {!task && n.meta ? <p>{n.meta}</p> : null}
          </div>
        </div>

        <div className="zn-detail-actions">
          {!task ? (
            <button type="button" className="zn-btn-primary" onClick={() => onOpenTarget(n)}>
              <Zap size={18} aria-hidden="true" /> Roztřídit
            </button>
          ) : canEditContent ? (
            <button type="button" className="zn-btn-primary" onClick={handleDone}>
              <CheckCircle2 size={18} aria-hidden="true" /> Dokončit úkol
            </button>
          ) : null}
          <div className="zn-detail-more">
            {task && canEditContent && (
              <button type="button" className="zn-btn-tile" aria-expanded={menu === "resched"} onClick={() => setMenu(menu === "resched" ? null : "resched")}>
                <CalendarArrowUp size={20} aria-hidden="true" /> Posunout
              </button>
            )}
            <button type="button" className="zn-btn-tile" aria-expanded={menu === "snooze" || menu === "snooze-day"} onClick={() => setMenu(menu === "snooze" ? null : "snooze")}>
              <AlarmClock size={20} aria-hidden="true" /> Odložit
            </button>
            <button type="button" className="zn-btn-tile" title="Skrýt z upozornění, úkol zůstane otevřený" onClick={handleResolve}>
              <Check size={20} aria-hidden="true" /> Vyřízeno
            </button>
          </div>
          {menu === "resched" && (
            <div className="zn-calendar" role="group" aria-label="Nový termín">
              <Calendar value={task.dueDate} min={dayKey(0)} onChange={handleReschedule}
                presets={[{ label: "Dnes", days: 0 }, { label: "Zítra", days: 1 }, { label: "Pondělí", days: daysToMonday(now) }, { label: "+7 dní", days: 7 }]} />
            </div>
          )}
          {menu === "snooze" && (
            <div className="zn-choices" role="group" aria-label="Připomenout znovu">
              {SNOOZE_OPTIONS.map((opt) => (
                <button key={opt.id} type="button" onClick={() => handleSnooze(snoozeUntil(opt.id, now))}>
                  <span>{opt.label}</span><small>{timeOf(snoozeUntil(opt.id, now))}</small>
                </button>
              ))}
              <button type="button" onClick={() => setMenu("snooze-day")}><span>Jiný den</span><small>8:00</small></button>
            </div>
          )}
          {menu === "snooze-day" && (
            <div className="zn-calendar" role="group" aria-label="Připomenout znovu">
              <Calendar min={dayKey(1)} presets={[]} onChange={(day) => handleSnooze(new Date(`${day}T08:00`).getTime())} />
            </div>
          )}
        </div>

        {task && (
          <div className="zn-task-card">
            <dl className="zn-facts">
              <Fact icon={<CalendarDays size={18} aria-hidden="true" />} label="Termín" late={isOverdue}>{formatDueShort(task.dueDate, now)}</Fact>
              <Fact icon={<ProjectGlyph project={project} size={18} />} label="Projekt">{project?.name || "Bez projektu"}</Fact>
              {status && <Fact icon={<CircleDot size={18} style={{ color: status.color }} aria-hidden="true" />} label="Stav">{status.label}</Fact>}
              {priority && <Fact icon={<Flag size={18} style={{ color: priority.color }} aria-hidden="true" />} label="Priorita">{priority.label}</Fact>}
              {task.estimateMinutes ? <Fact icon={<Timer size={18} aria-hidden="true" />} label="Odhad">{formatEstimate(task.estimateMinutes)}</Fact> : null}
              {assignee && workspaceMembers.length > 1 ? <Fact icon={<UserRound size={18} aria-hidden="true" />} label="Řeší">{assignee.displayName || assignee.email || "Člen prostoru"}</Fact> : null}
            </dl>

            {subtasks.length > 0 && (
              <div className="zn-subtasks">
                <div className="zn-subhead">
                  <ListChecks size={18} aria-hidden="true" /> Podúkoly
                  <span>{subDoneCount} / {subtasks.length}</span>
                </div>
                {subtasks.map((s) => (
                  <button key={s.id} type="button" className={`zn-subitem ${s.done ? "is-done" : ""}`} aria-pressed={Boolean(s.done)}
                    disabled={!canEditContent} onClick={() => toggleSubtask(s.id)}>
                    {s.done
                      ? <CheckCircle2 size={18} style={{ color: "var(--zn-accent)", flex: "0 0 auto" }} aria-hidden="true" />
                      : <Circle size={18} style={{ color: "var(--zn-muted)", flex: "0 0 auto" }} aria-hidden="true" />}
                    <span>{s.title || s.text}</span>
                  </button>
                ))}
              </div>
            )}
            <button type="button" className="zn-open-task" onClick={() => onOpenTarget(n)}>
              Otevřít úkol <ArrowRight size={18} aria-hidden="true" />
            </button>
          </div>
        )}

        {related.length > 0 && (
          <div className="zn-context">
            <h3 className="zn-context-title">Souvislosti · {related.length}</h3>
            {related.map((r) => {
              const Icon = ICON[r.kind] || CalendarClock;
              const rTone = r.severity === "high" ? "red" : (TONE[r.kind] || "blue");
              return (
                <div key={r.id} className="zn-context-row">
                  <span className={`zn-icon tone-${rTone}`}>
                    <Icon size={15} />
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{r.reason}</div>
                    <div style={{ color: "var(--zn-muted)", fontSize: 12.5 }}>{r.meta || wsName}</div>
                  </div>
                  <small style={{ color: "var(--zn-muted)", whiteSpace: "nowrap" }}>
                    {relativeLabel(r.at, now)}
                  </small>
                </div>
              );
            })}
          </div>
        )}
      </aside>
    </>
  );
}
