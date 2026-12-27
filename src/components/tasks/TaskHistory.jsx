import { useState, useEffect } from "react";
import { STATUSES, PRIORITIES } from "../../constants.js";
import { fmt, time } from "../../pages/plan/model.js";
import { fetchTaskHistory } from "../../services/taskHistoryService.js";

const stamp = new Intl.DateTimeFormat("cs-CZ", { dateStyle: "medium", timeStyle: "short" });
const fields = {
  status: ["Stav", (v) => STATUSES[v]?.label || v],
  priority: ["Priorita", (v) => PRIORITIES[v]?.label || "Bez priority"],
  due_date: ["Termín", (v) => v ? fmt(v, { dateStyle: "medium" }) : "Bez termínu"],
  estimate_minutes: ["Odhad", (v) => v ? time(v) : "Bez odhadu"],
};

export function TaskHistory({ workspaceId, taskId }) {
  const [events, set] = useState(null);
  useEffect(() => {
    let current = true;
    fetchTaskHistory(workspaceId, taskId)
      .then((rows) => { if (current) set(rows); })
      .catch(() => { if (current) set(false); });
    return () => { current = false; };
  }, [workspaceId, taskId]);
  if (events === null) return <p role="status">Načítám historii…</p>;
  if (!events) return <p role="alert">Historii se nepodařilo načíst. Zkus ji otevřít znovu.</p>;
  if (!events.length) return <p>Zatím tu nejsou změny stavu, termínu, priority ani odhadu.</p>;
  return <section className="td-options-meta">
    <span>Posledních 50 změn vidí i ostatní s přístupem k úkolu.</span>
    {events.map(({ id, occurred_at: date, field, old_value: old, new_value: next }) => {
      const [label, format] = fields[field];
      return <article key={id}>
        <span>{label} · <time dateTime={date}>{stamp.format(new Date(date))}</time></span>
        <div><strong>{format(old)} → {format(next)}</strong></div>
      </article>;
    })}
  </section>;
}
