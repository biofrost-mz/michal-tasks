// Výběr dne práce. Stejné okno pro řádek, kartu, tabulku, přetažení i detail úkolu.
import { useState } from "react";
import { CalendarDays, CalendarSearch, Hourglass, Inbox, Sun, Sunrise } from "lucide-react";
import { Dialog } from "../../design/Controls.jsx";
import { ChoiceTiles } from "../../design/Choices.jsx";
import { Calendar } from "../../design/Calendar.jsx";
import { dayName, planChoices } from "./board.js";
import { tasksCount } from "../plan/model.js";

const icons = [<Sun />, <Sunrise />];

export function PlanPicker({ tasks, planner, today, onClose, onDone = onClose }) {
  const [custom, setCustom] = useState(false);
  const one = tasks.length === 1 ? tasks[0] : null;
  const entry = one && planner.plan.dates[one.id];
  const waiting = one?.status === "waiting";
  const current = waiting ? "wait" : entry?.date || (one && !one.dueDate ? "none" : "");
  const name = one ? "" : tasksCount(tasks.length) + " · ";
  function pick(value) {
    onDone();
    if (value === "wait") {
      planner.schedule([], { title: name + "Čekám", patches: Object.fromEntries(tasks.map((t) => [t.id, { status: "waiting" }])) });
      return;
    }
    const date = value === "none" ? null : value;
    const back = tasks.filter((t) => ["waiting", "done"].includes(t.status));
    planner.schedule(tasks.map((t) => ({ id: t.id, date })), {
      title: name + (date ? "Naplánováno · " + dayName(date, today).toLowerCase() : "Bez plánu"),
      patches: Object.fromEntries(back.map((t) => [t.id, { status: "todo" }])),
    });
  }
  return (
    <Dialog open title="Naplánovat" subtitle={one?.title} onClose={onClose}>
      {custom ? <Calendar value={entry?.date || ""} onChange={(d) => pick(d || "none")} clearLabel="Bez plánu" /> : (
        <ChoiceTiles label="Den práce" value={current} onChange={(v) => (v === "custom" ? setCustom(true) : pick(v))} options={[
          ...planChoices(today).map(({ date, label }, i) => ({ value: date, label: label[0].toUpperCase() + label.slice(1), icon: icons[i] || <CalendarDays /> })),
          { value: "custom", label: "Jiný den", icon: <CalendarSearch /> },
          { value: "none", label: "Bez plánu", icon: <Inbox /> },
          { value: "wait", label: "Čekám", icon: <Hourglass />, color: "var(--zt-waiting)" },
        ]} />
      )}
    </Dialog>
  );
}
