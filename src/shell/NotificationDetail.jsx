import React, { useState } from "react";
import {
  AlarmClock, ArrowRight, CalendarArrowUp, CalendarClock, Check,
  CheckCircle2, Circle, Ellipsis, Play, SkipForward, UserPlus, X, Zap,
} from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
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

export default function NotificationDetail({
  n,
  related = [],
  wsName,
  wsColor,
  now,
  walk,
  onClose,
  onUpdate,
  onOpenTarget,
}) {
  const { tasks, projects, members, updateTask } = useApp();
  const [menu, setMenu] = useState(null);

  if (!n) return null;

  const task = n.taskId ? tasks.find((t) => t.id === n.taskId) : null;
  const project = task?.projectId ? projects.find((p) => p.id === task.projectId) : null;
  const assignee = task?.assigneeUserId
    ? members?.find((m) => m.userId === task.assigneeUserId || m.id === task.assigneeUserId)
    : null;
  const subtasks = Array.isArray(task?.subtasks) ? task.subtasks : [];
  const subDoneCount = subtasks.filter((s) => s.done).length;
  const tone = n.severity === "high" ? "red" : (TONE[n.kind] || "gold");
  const isOverdue = task?.dueDate && String(task.dueDate).slice(0, 10) < dateKey(now) && task.status !== "done";

  const advanceOrClose = () => {
    if (walk?.active) walk.next();
    else onClose();
  };

  const handleDone = () => {
    if (task && task.status !== "done") {
      updateTask?.(task.id, { status: "done" });
    }
    onUpdate([n.id], { resolved: true, read: true });
    advanceOrClose();
  };

  const handleResolve = () => {
    onUpdate([n.id], { resolved: true, read: true });
    advanceOrClose();
  };

  const handleSnooze = (optId) => {
    onUpdate([n.id], { snoozedUntil: snoozeUntil(optId, now), read: false });
    setMenu(null);
    advanceOrClose();
  };

  const handleReschedule = (days) => {
    if (!task) return;
    const targetDate = dateKey(now + days * 86400000);
    updateTask?.(task.id, { dueDate: targetDate });
    onUpdate([n.id], { resolved: true, read: true });
    setMenu(null);
    advanceOrClose();
  };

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
              style={{ padding: "4px 6px", fontSize: 12 }}
              onClick={walk.next}
            >
              <SkipForward size={14} /> Přeskočit
            </button>
          </div>
        )}

        <div className="zn-detail-head">
          <button type="button" className="zn-icon-btn" aria-label="Zavřít detail" onClick={onClose}>
            <X size={19} />
          </button>
          <span className={`zn-pill tone-${tone}`}>{n.reason}</span>
          <span className="zn-detail-head-meta">
            <span className="zn-space-dot" style={{ background: wsColor }} />
            <span>{wsName} · {relativeLabel(n.at, now)}</span>
          </span>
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

        <h2 className="zn-detail-title">{n.title}</h2>

        <div className="zn-detail-callout">
          {n.kind === "quick" && (
            <>
              <div>{n.title}.</div>
              {n.meta && <div style={{ color: "var(--zn-muted)", marginTop: 4 }}>{n.meta}.</div>}
            </>
          )}
          {n.kind !== "quick" && (
            <div>
              {n.reason}
              {task?.dueDate ? ` · Termín: ${formatDueShort(task.dueDate, now)}` : ""}
              {project ? ` · Projekt ${project.name}` : ""}
            </div>
          )}
        </div>

        <div className="zn-detail-actions">
          <button type="button" className="zn-btn-primary" onClick={handleDone}>
            <CheckCircle2 size={17} />
            {task ? "Hotovo" : "Roztřídit / Hotovo"}
          </button>

          {task && (
            <div className="zn-menu-anchor" style={{ flex: "1 1 auto", display: "flex" }}>
              <button
                type="button"
                className="zn-btn-ghost"
                onClick={() => setMenu(menu === "resched" ? null : "resched")}
              >
                <CalendarArrowUp size={16} />
                Posunout termín
              </button>
              {menu === "resched" && (
                <div className="zn-menu-pop" role="menu">
                  <button type="button" className="zn-menu-item" onClick={() => handleReschedule(0)}>
                    Dnes
                  </button>
                  <button type="button" className="zn-menu-item" onClick={() => handleReschedule(1)}>
                    Zítra
                  </button>
                  <button type="button" className="zn-menu-item" onClick={() => handleReschedule(7)}>
                    Za týden
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="zn-menu-anchor">
            <button
              type="button"
              className="zn-btn-sq"
              title="Odložit"
              aria-label="Odložit"
              onClick={() => setMenu(menu === "snooze" ? null : "snooze")}
            >
              <AlarmClock size={18} />
            </button>
            {menu === "snooze" && (
              <div className="zn-menu-pop" role="menu">
                {SNOOZE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className="zn-menu-item"
                    onClick={() => handleSnooze(opt.id)}
                  >
                    <span>{opt.label}</span>
                    {opt.when && <small>{opt.when}</small>}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            className="zn-btn-sq"
            title="Vyřízeno (skrýt z upozornění)"
            aria-label="Vyřízeno"
            onClick={handleResolve}
          >
            <Check size={18} />
          </button>
        </div>

        {task && (
          <div className="zn-task-card">
            <div className="zn-task-card-head">
              {task.status === "done"
                ? <CheckCircle2 size={18} style={{ color: "var(--zn-accent)" }} aria-hidden="true" />
                : <Circle size={18} style={{ color: isOverdue ? "var(--zn-red)" : "var(--zn-muted)" }} aria-hidden="true" />}
              <b>{task.status === "done" ? "Dokončeno" : isOverdue ? "Po termínu" : "Otevřený úkol"}</b>
              <button
                type="button"
                className="zn-open-task"
                onClick={() => onOpenTarget(n)}
              >
                Otevřít úkol <ArrowRight size={15} />
              </button>
            </div>

            <dl className="zn-facts">
              <div>
                <dt>Termín</dt>
                <dd className={isOverdue ? "is-late" : ""}>{formatDueShort(task.dueDate, now)}</dd>
              </div>
              <div>
                <dt>Odhad</dt>
                <dd>{task.estimate || "—"}</dd>
              </div>
              <div>
                <dt>Řeší</dt>
                <dd>{assignee?.name || assignee?.displayName || assignee?.email || "Já"}</dd>
              </div>
              <div>
                <dt>Projekt</dt>
                <dd>{project?.name || "Bez projektu"}</dd>
              </div>
            </dl>

            {subtasks.length > 0 && (
              <>
                <div className="zn-subhead">
                  <b>Podúkoly</b>
                  <span>{subDoneCount} / {subtasks.length}</span>
                </div>
                <div className="zn-sublist">
                  {subtasks.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={`zn-subitem ${s.done ? "is-done" : ""}`}
                      onClick={() => toggleSubtask(s.id)}
                    >
                      {s.done
                        ? <CheckCircle2 size={17} style={{ color: "var(--zn-accent)", flex: "0 0 auto" }} />
                        : <Circle size={17} style={{ color: "var(--zn-muted)", flex: "0 0 auto" }} />}
                      <span>{s.title || s.text}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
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
                  <span className={`zn-icon tone-${rTone}`} style={{ width: 30, height: 30, borderRadius: 10 }}>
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
