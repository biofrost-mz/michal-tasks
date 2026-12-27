import { ChangeHistory } from "../../components/ChangeHistory.jsx";
import { useEffect, useState } from "react";
import { CalendarClock, CalendarPlus, Inbox, SlidersHorizontal } from "lucide-react";
import { fetchPlanHistory } from "../../services/workPlanService.js";
import { clock, fmt, time } from "./model.js";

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
  return <ChangeHistory personal events={rows} renderEvent={({ field, item, old_value: old, new_value: next }) => {
      const Icon = field !== "dates" ? SlidersHorizontal : !next ? Inbox : !old ? CalendarPlus : CalendarClock;
      const title = field === "dates" ? names.get(item) || "Nedostupný úkol"
        : field === "exceptions" ? `Kapacita dne · ${day(item)}`
        : { capacity: "Denní kapacita", start: "Začátek dne", weekdays: "Pracovní dny" }[field];
      const before = describe(field, old), after = describe(field, next);
      const tone = field !== "dates" ? "violet" : !next ? "amber" : !old ? "green" : "blue";
      return { title, icon: Icon, tone, before, after,
        note: field === "exceptions" && before === after && "Upravená poznámka k rezervaci" };
  }} />;
}
