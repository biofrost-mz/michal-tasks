import { useImpressions, useRecommendations } from "./useRecommendations.js";
import { kindFor } from "./recommendations.js";
import { soleMember } from "./dailyLearning.js";
import { useState, useId } from "react";
import {
  Sun,
  ChevronDown,
  ChevronRight,
  CalendarPlus,
  MessagesSquare,
  TriangleAlert,
} from "lucide-react";
import { usePlan } from "../pages/plan/usePlan.js";
import { useAssistantDay } from "./useAssistantDay.js";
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
  learning,
  historyReady,
}) {
  const { plan, ready, error, reload } = usePlan(app);
  const [expanded, toggle] = useState(false);
  const today = useAssistantDay();
  const id = useId();
  const { record, profile } = useRecommendations(
    app,
    learning?.enabled,
    historyReady ? events : null,
    "daily",
  );
  const tracking = useImpressions(record);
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
    soloUser: soleMember(app),
    plan,
    learning,
    feedback: profile,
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
    <section ref={tracking} className="za-day" aria-label="Denní doporučení">
      <div id={id} className="za-day-groups">
        {groups.map(([_Icon, label, items], index) => (
          <div key={label} hidden={!expanded && index > 0}>
            <div className="za-day-label">
              <_Icon size={16} />
              {label} {expanded && " · " + items.length}
            </div>
            {(expanded ? items : items.slice(0, 1)).map(
              ({ row, project, reason, impact }) => (
                <button
                  className="za-day-item"
                  key={row.key}
                  type="button"
                  data-tip={
                    row.type === "task"
                      ? JSON.stringify([
                          row.id,
                          kindFor(row, row.unlocked, impact),
                        ])
                      : undefined
                  }
                  onClick={() => {
                    if (row.type === "task")
                      record?.(
                        row.id,
                        kindFor(row, row.unlocked, impact),
                        "open",
                      );
                    open(row);
                  }}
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
                onClick={() => {
                  proposed.forEach(({ row, impact }) =>
                    record?.(
                      row.id,
                      kindFor(row, row.unlocked, impact),
                      "open",
                    ),
                  );
                  choose({
                    kind: "plan",
                    suggestedDay: today,
                    query: "Naplánuj vybrané úkoly na dnes",
                    keys: proposed.map((i) => i.row.key),
                  });
                }}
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
