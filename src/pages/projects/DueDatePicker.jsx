import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import { formatDate } from "../../locale.js";

const MONTHS_CZ = [
  "Leden", "Únor", "Březen", "Duben", "Květen", "Červen",
  "Červenec", "Srpen", "Září", "Říjen", "Listopad", "Prosinec",
];
const DAYS_CZ = ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"];

function toIsoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDays(base, n) {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  d.setDate(d.getDate() + n);
  return toIsoDate(d);
}

export default function DueDatePicker({ value, onChange, disabled }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);
  const todayIso = toIsoDate(today);

  const initialMonth = useMemo(() => {
    if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [y, m] = value.split("-").map(Number);
      return { year: y, month: m - 1 };
    }
    return { year: today.getFullYear(), month: today.getMonth() };
  }, [value, today]);

  const [view, setView] = useState(initialMonth);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => {
      if (!wrapRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const cells = useMemo(() => {
    const first = new Date(view.year, view.month, 1);
    const offset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(view.year, view.month + 1, 0).getDate();
    const prevDays = new Date(view.year, view.month, 0).getDate();
    const list = [];
    for (let i = offset - 1; i >= 0; i -= 1) {
      const d = new Date(view.year, view.month - 1, prevDays - i);
      list.push({ date: d, iso: toIsoDate(d), muted: true });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const dt = new Date(view.year, view.month, d);
      list.push({ date: dt, iso: toIsoDate(dt), muted: false });
    }
    const rem = (7 - (list.length % 7)) % 7;
    for (let d = 1; d <= rem; d += 1) {
      const dt = new Date(view.year, view.month + 1, d);
      list.push({ date: dt, iso: toIsoDate(dt), muted: true });
    }
    return list;
  }, [view]);

  const pick = (iso) => {
    onChange(iso);
    setOpen(false);
  };

  const shiftMonth = (delta) => {
    setView((v) => {
      const d = new Date(v.year, v.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const label = value
    ? formatDate(value, { weekday: "short", day: "numeric", month: "numeric" })
    : "Termín";

  return (
    <div className="pj-date-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`pj-date-btn${value ? " has-value" : ""}`}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Termín"
        onClick={() => {
          if (!open) setView(initialMonth);
          setOpen((v) => !v);
        }}
      >
        <CalendarDays size={15} aria-hidden="true" />
        <span>{label}</span>
      </button>

      {open && (
        <div className="pj-cal-pop" role="dialog" aria-label="Vybrat termín">
          <div className="pj-cal-presets">
            <button type="button" onClick={() => pick(todayIso)}>Dnes</button>
            <button type="button" onClick={() => pick(addDays(today, 1))}>Zítra</button>
            <button type="button" onClick={() => pick(addDays(today, 7))}>+7 dní</button>
          </div>
          <div className="pj-cal-head">
            <span>{MONTHS_CZ[view.month]} {view.year}</span>
            <div className="pj-cal-nav">
              <button type="button" aria-label="Předchozí měsíc" onClick={() => shiftMonth(-1)}>
                <ChevronLeft size={16} />
              </button>
              <button type="button" aria-label="Další měsíc" onClick={() => shiftMonth(1)}>
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
          <div className="pj-cal-grid">
            {DAYS_CZ.map((d) => <span key={d} className="pj-cal-dh">{d}</span>)}
            {cells.map((c) => (
              <button
                type="button"
                key={c.iso}
                className={`pj-cal-day${c.muted ? " muted" : ""}${c.iso === todayIso ? " today" : ""}${c.iso === value ? " selected" : ""}`}
                onClick={() => pick(c.iso)}
              >
                {c.date.getDate()}
              </button>
            ))}
          </div>
          {value && (
            <button type="button" className="pj-cal-clear" onClick={() => pick("")}>
              <X size={13} aria-hidden="true" /> Bez termínu
            </button>
          )}
        </div>
      )}
    </div>
  );
}
