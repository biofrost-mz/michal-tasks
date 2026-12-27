import { useState } from "react";
import { ArrowRight, CalendarClock, CalendarDays, ChevronRight, RotateCcw, X } from "lucide-react";
import { assign, GUESS } from "../plan/model.js";
import { day, duration, fmt, when } from "./model.js";
import { overloadedDays } from "./overload.js";
import "./load-advice.css";

export function useLoadAdvice({ app, schedule, tasks, doneToday, busy }) {
  const [picked, pick] = useState(null);
  const key = "zentero:load-advice:" + JSON.stringify([app.userId, app.activeWorkspaceId]);
  const [hidden, hide] = useState(() => {
    try { return sessionStorage.getItem(key); } catch { return null; }
  });
  const [last, remember] = useState(null);
  const today = day();
  const alerts = overloadedDays(schedule.plan, tasks, doneToday, today);
  const signature = JSON.stringify([today, ...alerts.map((d) => [d.date, d.used, d.limit])]);
  const current = alerts.find((d) => d.date === picked?.day) || alerts[0];
  const options = current?.options || [];
  const option = options.find((o) => o.task.id === picked?.task) || options[0];
  const showUndo = last && schedule.undo && schedule.plan.dates[last.id]?.date === last.date
    && schedule.undo.dates[last.id]?.date === last.from;
  const show = current && signature !== hidden;
  if (!show && !showUndo) return null;
  const dismiss = () => {
    hide(signature);
    try { sessionStorage.setItem(key, signature); } catch { /* local state still works */ }
  };
  const move = () => {
    const { task, date } = option;
    schedule.apply(assign(schedule.plan, [{ id: task.id, date }]), () => {
      remember({ id: task.id, title: task.title, from: current.date, date });
      pick(null);
    }, null, false, true);
  };
  return <section className="load-advice" aria-label="Vytížení na 7 dní">
    {showUndo && <div className="la-undo" role="status">
      <span>{last.title} · přesunuto na {fmt(last.date)}</span>
      <button disabled={busy} onClick={() => schedule.apply(schedule.undo, () => remember(null), null, true, true)}>
        <RotateCcw />Vrátit
      </button>
    </div>}
    {show && <>
      <div className="la-top">
        <span className="la-mark"><CalendarClock /></span>
        <div>
          <b>{current.offset < 2 ? when(current.date) : fmt(current.date, { weekday: "long", day: "numeric", month: "numeric" })} · o {duration(current.excess)} navíc</b>
          <small>{duration(current.used)} práce · kapacita {duration(current.limit)}{current.guessed > 0 && ` · bez odhadu ${current.guessed} × ${GUESS} min`}</small>
        </div>
        <button title="Skrýt do změny vytížení" aria-label="Skrýt do změny vytížení" onClick={dismiss}><X /></button>
      </div>
      {alerts.length > 1 && <div className="la-days" aria-label="Přetížené dny">
        {alerts.map((d) => <button key={d.date} aria-pressed={d.date === current.date} onClick={() => pick({ day: d.date })}>
          {when(d.date)} · +{duration(d.excess)}
        </button>)}
      </div>}
      {option ? <div className="la-move">
        <button className="la-task" onClick={() => app.setTaskDetail(option.task.id)}>
          {option.task.title}<ChevronRight />
        </button>
        <div className="la-route"><CalendarDays />{fmt(current.date)}<ArrowRight />{fmt(option.date)}
          <span>{duration(option.task.min)}</span>
        </div>
        <div className="la-result">
          <small>{when(current.date)} · {option.task.min < current.excess
            ? `přes limit o ${duration(current.excess - option.task.min)}`
            : `zbude ${duration(option.task.min - current.excess)}`}</small>
          <small>{when(option.date)} · zbude {duration(option.left)}</small>
        </div>
        {option.task.due && <small>Termín {fmt(option.task.due)} se nemění.</small>}
        <div className="la-actions">
          <button className="primary" disabled={busy || !!schedule.error} onClick={move}>Přesunout na {fmt(option.date)}</button>
          {options.length > 1 && <button disabled={busy} onClick={() => pick({
            day: current.date, task: options[(options.indexOf(option) + 1) % options.length].task.id,
          })}>Jiný návrh</button>}
        </div>
      </div> : <div className="la-blocked">
        {current.movable
          ? "V dalších čtyřech týdnech není dost volného času při zachování termínů."
          : "Přesunout lze jen naplánované úkoly k řešení s odhadem, bez zámku a pevného času."}
        {current.guessed > 0 && <button onClick={() => app.setTaskDetail(current.open.find((t) => !t.min).id)}>
          Doplnit odhad · {current.open.find((t) => !t.min).title}<ChevronRight />
        </button>}
      </div>}
      <button className="la-link" onClick={() => {
        app.setTimelineOffsetDays(current.offset);
        app.setPage("timeline");
      }}>Zobrazit v Plánu <ArrowRight /></button>
    </>}
  </section>;
}
