import { useState } from "react";
import { CalendarArrowUp, CalendarRange, ChevronDown, ChevronUp, History } from "lucide-react";
import { fmt } from "./model.js";

/** Nedokončené úkoly z minulých dní. Bez tohoto panelu by z rozvrhu tiše zmizely. */
export function Carried({ tasks, hues, can, busy, onOpen, onToday, onSpread }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="pv-carried" data-open={open || undefined} aria-label="Nedokončené z minula">
      <button type="button" className="pv-carried-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <History aria-hidden="true" /><b>Nedokončené<span> z minula</span></b><small>{tasks.length}</small>
        {open ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
      </button>
      {can && (
        <div className="pv-carried-go">
          <button type="button" className="pv-secondary" disabled={busy} onClick={onToday}><CalendarArrowUp /> Na dnes</button>
          <button type="button" className="pv-secondary pv-spread" disabled={busy} onClick={onSpread}><CalendarRange /> Rozložit</button>
        </div>
      )}
      {open && tasks.map((t) => (
        <button type="button" className="pv-carried-row" key={t.id} onClick={() => onOpen(t)}>
          <i style={{ background: hues[t.p] }} /><span>{t.title}</span><small>{fmt(t.date)}</small>
        </button>
      ))}
    </section>
  );
}
