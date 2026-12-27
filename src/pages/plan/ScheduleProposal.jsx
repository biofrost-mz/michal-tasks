import { useEffect, useState } from "react";
import { CalendarDays, Check, History, Info } from "lucide-react";
import { fetchPlanHistory } from "../../services/workPlanService.js";
import { fmt, time, tasksCount, GUESS } from "./model.js";
import { scheduleAdvice } from "./scheduleAdvice.js";
import "./schedule-proposal.css";

export function ScheduleProposal({ userId, activeWorkspaceId, tasks, pending, plan, days, today, projects, close, save, can }) {
  const [history, setHistory] = useState(userId ? null : []);
  const [off, setOff] = useState([]);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    fetchPlanHistory({ userId, activeWorkspaceId })
      .then((rows) => { if (live) setHistory(rows); })
      .catch(() => { if (live) setHistory(false); });
    return () => { live = false; };
  }, [userId, activeWorkspaceId]);
  if (history === null) return <p role="status">Kontroluji rozvrh a poslední změny…</p>;
  const { groups, proposed, counts, skipped } = scheduleAdvice(tasks, pending, plan, days, today, history || []);
  const selected = (t) => !off.includes(t.id);
  const chosen = proposed.filter(selected);
  const minutes = (list) => list.reduce((sum, t) => sum + t.min, 0);
  return <>
    <div className="pv-two" aria-live="polite">
      <div><small>K naplánování</small><strong>{tasksCount(chosen.length)}</strong></div>
      <div><small>Čas celkem</small><strong>{time(minutes(chosen))}</strong></div>
    </div>
    <p className="hint"><Info />{history === false
      ? "Historii se nepodařilo načíst. Rozhodují termíny, priorita a volný čas."
      : "Hledám první volný den podle termínu a priority. Při shodě mají přednost častěji odkládané úkoly."}</p>
    {groups.map(({ date, limit, booked, estimated, items }) => {
      const used = booked + minutes(items.filter(selected));
      return <section className="schedule-day" key={date}>
        <header><CalendarDays size={17} />{date === today ? "Dnes" : fmt(date, { weekday: "short", day: "numeric", month: "numeric" })}
          <strong>Zbývá {time(limit - used)}</strong></header>
        <div className="schedule-bar" aria-hidden="true">
          <i style={{ width: booked / limit * 100 + "%" }} /><b style={{ width: (used - booked) / limit * 100 + "%" }} />
        </div>
        <small>V plánu {time(booked)} · návrh {time(used - booked)} · kapacita {time(limit)}</small>
        {!!estimated && <small>Bez odhadu počítám {estimated} × {time(GUESS)}.</small>}
        {items.map((t) => <button key={t.id} className="proposal" aria-pressed={selected(t)}
          onClick={() => setOff((ids) => ids.includes(t.id) ? ids.filter((id) => id !== t.id) : [...ids, t.id])}>
          <span className="tick">{selected(t) && <Check />}</span>
          <span>{t.title}
            <small>{projects[t.p]}{t.due && " · do " + fmt(t.due)}{t.priority === "high" && " · vysoká priorita"}</small>
            {counts.has(t.id) && <small><History size={13} /> {counts.get(t.id)}× odloženo v posledních 50 změnách</small>}
          </span>
          <span>{time(t.min)}</span>
        </button>)}
      </section>;
    })}
    {!proposed.length && <p className="pv-empty">Žádný vhodný úkol pro toto období.</p>}
    {!!skipped.length && <details className="schedule-skipped">
      <summary>Mimo návrh · {skipped.length}</summary>
      {skipped.map(({ task, reason }) => <div key={task.id}><strong>{task.title}</strong><small>{reason}</small></div>)}
    </details>}
    <div className="pv-footer">
      <button onClick={close}>Zrušit</button>
      <button className="primary" disabled={!can || !chosen.length} onClick={() => save(chosen)}>
        Použít návrh · {chosen.length}
      </button>
    </div>
  </>;
}
