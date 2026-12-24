// Stav a čtyři nejdůležitější údaje úkolu. Stejné v rychlém okně i v celém detailu.
import { AlarmClock, CalendarDays, Clock, Flag } from "lucide-react";
import { PRIORITIES, STATUS_KEYS, STATUS_SHORT } from "../../constants.js";
import { formatEstimate } from "../../utils/taskDetailFields.js";
import { clock, fmt } from "../../pages/plan/model.js";
import { StatusGlyph } from "./StatusGlyph.jsx";
import "./overview.css";

export function StatusSwitch({ status, disabled, onChange }) {
  return (
    <div className="to-states" role="group" aria-label="Stav">
      {STATUS_KEYS.map((key) => (
        <button type="button" key={key} data-status={key} aria-pressed={status === key} disabled={disabled} onClick={(e) => { if (status !== key) onChange(key, e); }}>
          <StatusGlyph status={key} size={22} />{STATUS_SHORT[key]}
        </button>
      ))}
    </div>
  );
}

const day = (date, today, opts) => (date === today ? "Dnes" : fmt(date, opts));
export function TaskTiles({ task: t, entry, today, disabled, onPick }) {
  const late = t.status !== "done" && t.dueDate && t.dueDate < today;
  const tiles = [
    ["plan", CalendarDays, "V plánu", entry ? day(entry.date, today, { weekday: "short", day: "numeric", month: "numeric" }) + (entry.at != null ? " · " + clock(entry.at) : "") : "Vybrat den"],
    ["date", AlarmClock, "Termín", t.dueDate ? day(t.dueDate, today, { weekday: "short", day: "numeric", month: "numeric" }) : "Bez termínu"],
    ["estimate", Clock, "Odhad", t.estimateMinutes ? formatEstimate(t.estimateMinutes) : "Doplnit"],
    ["priority", Flag, "Priorita", PRIORITIES[t.priority]?.label || "Bez priority"],
  ];
  return (
    <div className="to-tiles">
      {tiles.map(([key, _Icon, name, value]) => (
        <button type="button" key={key} disabled={disabled} aria-label={name + " · " + value} data-late={(key === "date" && late) || undefined}
          data-priority={key === "priority" ? t.priority || undefined : undefined} onClick={() => onPick(key)}>
          <_Icon aria-hidden="true" /><small>{name}</small><b>{value}</b>
        </button>
      ))}
    </div>
  );
}
