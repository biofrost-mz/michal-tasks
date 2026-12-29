import { Fragment, useRef } from "react";
import { AlertTriangle, CalendarClock, CheckCircle2, ChevronDown, ChevronUp, Ellipsis, GripVertical, LockKeyhole, Pin, Plus } from "lucide-react";
import { clock, time } from "./model.js";

/** Časová osa dne: úkoly za sebou s vypočítaným začátkem. Přejetí prstem do strany změní den. */
export function DayFlow({ date, flow, done, now, empty, hues, projects, can, busy, showDone, onShowDone, status, late, onOpen, onMenu, onAdd, onDrag, onSwipe }) {
  const touch = useRef(null);
  const upcoming = now == null ? -1 : flow.rows.findIndex((t) => t.to > now);
  const nowLine = <div className="pv-now" aria-label={`Teď je ${clock(now ?? 0)}`}><time>{clock(now ?? 0)}</time><i /></div>;
  const card = (t) => (
    <article className={`block pv-flow-card${t.s === 3 ? " done" : ""}`} data-task-id={t.id}
      style={{ "--h": hues[t.p], minHeight: t.s === 3 ? undefined : Math.min(132, Math.max(66, Math.round((t.to - t.from) * 0.72))) }}
      onPointerDown={(e) => onDrag(e, t)}>
      {status(t)}
      <div className="pv-flow-text">
        <button type="button" className="pv-title" onClick={() => onOpen(t)}>{t.title}</button>
        <div className="pv-flow-meta">
          <span className="pv-project-label"><i style={{ background: hues[t.p] }} /><span>{projects[t.p]}</span></span>
          <span>{t.min ? time(t.min) : "Bez odhadu"}</span>
          {t.at != null && t.s !== 3 && <span className="pv-pin"><Pin aria-label="Pevný začátek" /></span>}
          {t.locked && <LockKeyhole aria-label="Zamčený den" />}
        </div>
        {t.clash && <div className="pv-due"><AlertTriangle /> Překrývá se</div>}
        {late(t) && <div className="pv-due"><CalendarClock /> {late(t)}</div>}
      </div>
      {can && t.s !== 3 && (
        <div className="pv-flow-tools">
          <button type="button" className="pv-icon" aria-label={`Možnosti · ${t.title}`} disabled={busy} onClick={() => onMenu(t)}><Ellipsis /></button>
          {!t.locked && <span className="pv-grip handle" aria-hidden="true"><GripVertical /></span>}
        </div>
      )}
    </article>
  );
  return (
    <div className="pv-flow" data-day={date}
      onTouchStart={(e) => { touch.current = e.touches.length === 1 && !e.target.closest(".handle") ? [e.touches[0].clientX, e.touches[0].clientY] : null; }}
      onTouchEnd={(e) => {
        if (!touch.current) return;
        const [x, y] = touch.current, dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y;
        touch.current = null;
        if (Math.abs(dx) > 70 && Math.abs(dy) < 40) onSwipe(dx < 0 ? 1 : -1);
      }}>
      {flow.rows.map((t, i) => {
        const gap = i ? t.from - Math.max(...flow.rows.slice(0, i).map((x) => x.to)) : 0;
        return (
          <Fragment key={t.id}>
            {gap >= 15 && <div className="pv-gap"><span />Volno {time(gap)}</div>}
            {i === upcoming && nowLine}
            <div className="pv-slot" data-fixed={t.at != null || undefined}>
              <time><b>{clock(t.from)}</b>{clock(t.to)}</time>
              {card(t)}
            </div>
          </Fragment>
        );
      })}
      {now != null && upcoming < 0 && flow.rows.length > 0 && nowLine}
      {!flow.rows.length && <p className="pv-empty-day">{empty}</p>}
      {can && <button type="button" className="pv-add" disabled={busy} onClick={onAdd}><Plus /> Přidat úkol</button>}
      {done.length > 0 && (
        <>
          <button type="button" className="pv-completed" aria-expanded={showDone} onClick={onShowDone}>
            <CheckCircle2 /> Hotovo · {done.length} {showDone ? <ChevronUp /> : <ChevronDown />}
          </button>
          {showDone && done.map((t) => <Fragment key={t.id}>{card(t)}</Fragment>)}
        </>
      )}
    </div>
  );
}
