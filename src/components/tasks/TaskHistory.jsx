import { ChangeHistory } from "../ChangeHistory.jsx";
import { CalendarClock, Clock, Flag, CircleCheck } from "lucide-react";
import { useState, useEffect } from "react";
import { STATUSES, PRIORITIES } from "../../constants.js";
import { fmt, time } from "../../pages/plan/model.js";
import { fetchTaskHistory } from "../../services/taskHistoryService.js";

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
  return <ChangeHistory events={events} renderEvent={({ field, old_value: old, new_value: next }) => {
      const [label, format] = fields[field];
      const [icon, tone] = { status: [CircleCheck, "green"], priority: [Flag, "amber"],
        due_date: [CalendarClock, "blue"], estimate_minutes: [Clock, "violet"] }[field];
      return { title: label, icon, tone, before: format(old), after: format(next) };
  }} />;
}
