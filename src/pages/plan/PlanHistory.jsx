import { useEffect, useState } from "react";
import { CalendarClock, CalendarPlus, Inbox, SlidersHorizontal } from "lucide-react";
import { fetchPlanHistory } from "../../services/workPlanService.js";
import { clock, fmt, time } from "./model.js";

const stamp = new Intl.DateTimeFormat("cs-CZ", { dateStyle: "medium", timeStyle: "short" });
const weekday = ["Ne", "Po", "Út", "St", "Čt", "Pá", "So"];
const day = (value) => fmt(value, { day: "numeric", month: "numeric", year: "numeric" });

function describe(field, value) {
  if (value == null) return field === "dates" ? "Zásobník" : "Výchozí";
  if (field === "dates")
    return [day(value.date), value.at != null && clock(value.at), value.locked && "zamčeno",
      value.order != null && `pořadí ${value.order + 1}`].filter(Boolean).join(" · ");
  if (field === "exceptions")
    return [value.minutes != null ? time(value.minutes) : "Běžná kapacita",
      value.block && `rezerva ${time(value.block)}`].filter(Boolean).join(" · ");
  if (field === "capacity") return time(value);
  if (field === "start") return clock(value);
  return Array.isArray(value) ? value.map((d) => weekday[d]).join(", ") || "Žádné dny" : "—";
}

export function PlanHistory({ userId, activeWorkspaceId, tasks }) {
  const [rows, setRows] = useState(null);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let current = true;
    fetchPlanHistory({ userId, activeWorkspaceId })
      .then((events) => { if (current) setRows(events); })
      .catch(() => { if (current) setRows(false); });
    return () => { current = false; };
  }, [userId, activeWorkspaceId, attempt]);
  if (rows === null) return <p role="status">Načítám historii…</p>;
  if (!rows) return <div role="alert">Historii se nepodařilo načíst.
    <button onClick={() => { setRows(null); retry(attempt + 1); }}>Zkusit znovu</button></div>;
  if (!rows.length) return <p>Zatím tu nejsou žádné změny. Až upravíš plán, uvidíš je tady.</p>;
  const names = new Map(tasks.map((t) => [t.id, t.title]));
  return <section className="pv-history">
    <p>Posledních 50 změn osobního plánu. Vidíš je jen ty.</p>
    {rows.map(({ id, field, item, old_value: old, new_value: next, occurred_at: date }) => {
      const Icon = field !== "dates" ? SlidersHorizontal : !next ? Inbox : !old ? CalendarPlus : CalendarClock;
      const title = field === "dates" ? names.get(item) || "Nedostupný úkol"
        : field === "exceptions" ? `Kapacita dne · ${day(item)}`
        : { capacity: "Denní kapacita", start: "Začátek dne", weekdays: "Pracovní dny" }[field];
      return <article key={id}>
        <Icon size={18} aria-hidden="true" />
        <div><strong>{title}</strong>
          <div>{field === "exceptions" && describe(field, old) === describe(field, next)
            ? "Upravená poznámka k rezervaci"
            : <>{describe(field, old)} → {describe(field, next)}</>}</div>
          <time dateTime={date}>{stamp.format(new Date(date))}</time>
        </div>
      </article>;
    })}
  </section>;
}
