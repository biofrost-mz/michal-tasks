import { useEffect, useState } from "react";
import {
  Star,
  Play,
  ChevronLeft,
  ChevronRight,
  Clock,
  ListChecks,
  ChevronDown,
} from "lucide-react";
import { Waves } from "./Waves.jsx";
import { shift } from "./collection.js";
import { formatEstimate } from "../../utils/taskDetailFields.js";
import { Button } from "../../components/ui/index.js";

export function Planner({ task, app, lookup, open, today, day, choose }) {
  const selected = day || today;
  const start = shift(
    selected,
    -((new Date(selected + "T12:00").getDay() + 6) % 7),
  );
  const days = Array.from({ length: 7 }, (_, i) => shift(start, i));
  const rows = app.tasks.filter((t) => t.dueDate === selected);
  const done = rows.filter((t) => t.status === "done").length;
  const minutes = rows.reduce(
    (sum, t) => sum + (t.status === "done" ? 0 : t.estimateMinutes || 0),
    0,
  );
  return (
    <div className="tc-plan" data-week={!task}>
      {task && (
        <section className="tc-hero">
          <Waves />
          <div>
            <button onClick={() => open("pick")}>
              <Star size={15} fill="currentColor" />
              Hlavní úkol
              <ChevronDown size={14} />
            </button>
            <span>{lookup.project[task.projectId]}</span>
          </div>
          <button
            className="tc-headline"
            onClick={() => app.setTaskDetail(task.id)}
          >
            {task.title}
          </button>
          <div>
            <button className="tc-focus" onClick={() => open("focus", task.id)}>
              <Play size={14} fill="currentColor" />
              Soustředit se
            </button>
            {task.estimateMinutes && (
              <>
                <Clock size={16} />
                {formatEstimate(task.estimateMinutes)}
              </>
            )}
            {!!task.subtasks.length && (
              <>
                <ListChecks size={17} />
                {task.subtasks.filter((s) => s.done).length}/
                {task.subtasks.length}
              </>
            )}
          </div>
        </section>
      )}
      <section className="tc-calendar">
        <div>
          <b>
            {new Date(selected + "T12:00").toLocaleDateString("cs-CZ", {
              weekday: "long",
              day: "numeric",
              month: "long",
            })}
          </b>
          {[-1, 1].map((n) => (
            <button
              key={n}
              aria-label={n === 1 ? "Další týden" : "Předchozí týden"}
              onClick={() => {
                choose(shift(selected, n * 7));
              }}
            >
              {n === 1 ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
            </button>
          ))}
        </div>
        <div className="tc-days">
          {days.map((key, i) => (
            <button
              key={key}
              aria-pressed={key === selected}
              onClick={() => choose(key === day ? "" : key)}
            >
              {["Po", "Út", "St", "Čt", "Pá", "So", "Ne"][i]}
              <b>{Number(key.slice(-2))}</b>
              <span>
                {app.tasks
                  .filter((t) => t.dueDate === key)
                  .slice(0, 3)
                  .map((t) => (
                    <i key={t.id} data-status={t.status} />
                  ))}
              </span>
            </button>
          ))}
        </div>
        <div>
          Hotovo {done} z {rows.length}
          <progress max={rows.length || 1} value={done} />
          {minutes
            ? "Zbývá " + formatEstimate(minutes)
            : done === rows.length
              ? ""
              : "Bez odhadu"}
        </div>
      </section>
    </div>
  );
}

export function FocusTimer({ storageKey }) {
  const [until, setUntil] = useState(
    () => Number(sessionStorage.getItem(storageKey)) || 0,
  );
  const [now, tick] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [until]);
  const seconds = until ? Math.max(0, Math.ceil((until - now) / 1000)) : 1500;
  return (
    <div className="tc-timer">
      <b>
        {String(Math.floor(seconds / 60)).padStart(2, "0")}:
        {String(seconds % 60).padStart(2, "0")}
      </b>
      <Button
        onClick={() => {
          const deadline = until ? 0 : Date.now() + 1500000;
          tick(Date.now());
          setUntil(deadline);
          sessionStorage.setItem(storageKey, String(deadline));
        }}
      >
        {until ? "Vynulovat" : "Spustit 25 minut"}
      </Button>
    </div>
  );
}
