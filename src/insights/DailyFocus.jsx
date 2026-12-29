import { useState, useEffect, useId } from "react";
import {
  Sun,
  ChevronDown,
  ChevronRight,
  CalendarPlus,
  MessagesSquare,
  TriangleAlert,
} from "lucide-react";
import { usePlan } from "../pages/plan/usePlan.js";
import { getPragueDateKey } from "../services/taskStatsService.js";
import { dailyFocus } from "./dailyFocus.js";
import "./dailyFocus.css";

export default function DailyFocus({
  app,
  rows,
  events,
  graph,
  entries,
  open,
  choose,
}) {
  const { plan, ready, error, reload } = usePlan(app);
  const [expanded, toggle] = useState(false);
  const [today, setToday] = useState(() => getPragueDateKey(Date.now()));
  const id = useId();
  useEffect(() => {
    const refresh = () => setToday(getPragueDateKey(Date.now()));
    const timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  if (error)
    return (
      <button type="button" onClick={reload}>
        Načíst denní návrh znovu
      </button>
    );
  if (!ready || graph.error) return null;
  const { focus, reminders, watch, notice } = dailyFocus({
    rows,
    events,
    entries,
    graph,
    tasks: app.tasks,
    space: app.activeWorkspaceId,
    plan,
    today,
  });
  const groups = [
    [Sun, "Dnes", focus],
    [MessagesSquare, "Ověřit odpověď", reminders],
    [TriangleAlert, "Pohlídat", watch],
  ].filter(([, , items]) => items.length);
  if (!groups.length)
    return notice ? (
      <div className="za-day-notice">
        <Sun size={16} />
        {notice}
      </div>
    ) : null;
  const proposed = focus.slice(0, 3).filter((i) => !i.planned);
  const total = focus.length + reminders.length + watch.length;
  return (
    <section className="za-day" aria-label="Denní doporučení">
      <div id={id} className="za-day-groups">
        {groups.map(([_Icon, label, items], index) => (
          <div key={label} hidden={!expanded && index > 0}>
            <div className="za-day-label">
              <_Icon size={16} />
              {label} {expanded && " · " + items.length}
            </div>
            {(expanded ? items : items.slice(0, 1)).map(
              ({ row, project, reason }) => (
                <button
                  className="za-day-item"
                  key={row.key}
                  type="button"
                  onClick={() => open(row)}
                >
                  <span>
                    {row.title}
                    <small>
                      {[project, reason].filter(Boolean).join(" · ")}
                    </small>
                  </span>
                  <ChevronRight size={17} />
                </button>
              ),
            )}
          </div>
        ))}
      </div>
      {(total > 1 || (app.canEditContent && proposed.length > 0)) && (
        <div className="za-day-actions">
          {total > 1 && (
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls={id}
              onClick={() => toggle(!expanded)}
            >
              {expanded ? "Sbalit" : "Celý den · " + total}
              <ChevronDown size={15} />
            </button>
          )}
          {(expanded || total === 1) &&
            app.canEditContent &&
            proposed.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  choose({
                    kind: "plan",
                    query: "Naplánuj vybrané úkoly na dnes",
                    keys: proposed.map((i) => i.row.key),
                  })
                }
              >
                <CalendarPlus size={16} />
                Návrh do Plánu · {proposed.length}
              </button>
            )}
        </div>
      )}
    </section>
  );
}
