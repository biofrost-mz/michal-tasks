import { useEffect, useState, useMemo, useId } from "react";
import {
  ChartNoAxesCombined,
  CircleCheck,
  CircleAlert,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Copy,
  ArrowUpRight,
  ListChecks,
} from "lucide-react";
import { useGraph } from "../../insights/Dependencies.jsx";
import {
  getPragueDateKey,
  getTaskCompletionTimestamp,
} from "../../services/taskStatsService.js";
import { fetchPlanHistory } from "../../services/workPlanService.js";
import { postponements } from "../plan/scheduleAdvice.js";
import { shortDate } from "./projectBrief.js";
import { useContacts } from "../tags/useContacts.js";
import { weekContacts } from "./weekContacts.js";
import "./brief.css";

export function useProjectSignals(app,shared) {
  const { userId, activeWorkspaceId, demo } = app;
  const graph = useGraph(app,shared);
  const [today, setToday] = useState(() => getPragueDateKey(Date.now()));
  const [data, setData] = useState(null);
  const key = JSON.stringify([userId, activeWorkspaceId]);
  useEffect(() => {
    let seq = 0;
    function refresh() {
      setToday(getPragueDateKey(Date.now()));
      if (!userId || !activeWorkspaceId || demo) return;
      const current = ++seq;
      fetchPlanHistory({ userId, activeWorkspaceId })
        .then((events) => {
          if (current === seq) setData({ key, events });
        })
        .catch(() => {
          if (current === seq) setData({ key, error: true });
        });
    }
    refresh();
    const tick = setInterval(
      () => setToday(getPragueDateKey(Date.now())),
      60000,
    );
    window.addEventListener("focus", refresh);
    return () => {
      seq++;
      clearInterval(tick);
      window.removeEventListener("focus", refresh);
    };
  }, [key, userId, activeWorkspaceId, demo]);
  const history = data?.key === key ? data : null;
  const moves = useMemo(() => postponements(history?.events || []), [history]);
  return {
    graph,
    today,
    moves,
    partial: graph.error || history?.error,
    pending: !demo && !!userId && (!history || !graph.loaded),
  };
}

export function ProjectBrief({ app, project, signals }) {
  const { issues, recent, soon, title, next, action, text, start, end } =
    project.brief;
  const [tab, select] = useState(null);
  const [message, tell] = useState("");
  const id = useId();
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => tell(""), 3000);
    return () => clearTimeout(timer);
  }, [message]);
  const sections = [
    {
      name: "K řešení",
      Icon: CircleAlert,
      items: issues,
      empty: "Žádná zjištěná rizika.",
      info: "Co vyžaduje pozornost",
    },
    {
      name: "Hotovo za 7 dní",
      Icon: CircleCheck,
      items: recent.map((task) => ({
        task,
        details: [
          (task.completedAt ? "Dokončeno " : "Poslední úprava ") +
            shortDate(getPragueDateKey(getTaskCompletionTimestamp(task))),
        ],
      })),
      empty: "Za posledních sedm dní nic dokončeného.",
      info:
        "Posledních 7 dní · " +
        shortDate(start) +
        " – " +
        shortDate(signals.today),
    },
    {
      name: "Do 7 dní",
      Icon: CalendarDays,
      items: soon.map((task) => ({
        task,
        details: [
          task.dueDate === signals.today
            ? "Dnes"
            : "Do " + shortDate(task.dueDate),
        ],
      })),
      empty: "Na příštích sedm dní není žádný termín.",
      info:
        "Včetně dneška · " + shortDate(signals.today) + " – " + shortDate(end),
    },
  ];
  const { week } = project.brief;
  const reviewing = tab === "week";
  const directory = useContacts(
    app.activeWorkspaceId,
    reviewing && !!week.followUps.length && !app.demo,
  );
  const followUps = weekContacts(
    week.followUps,
    directory?.entries || [],
    app.activeWorkspaceId,
  );
  const group = sections[tab];
  async function copy() {
    try {
      await navigator.clipboard.writeText(
        text + (signals.partial ? "\nČást údajů není dostupná." : ""),
      );
      tell("Zkopírováno");
    } catch {
      tell("Kopírování se nezdařilo");
    }
  }
  if (!project.tasks.length) return null;
  return (
    <section className="pb" aria-label="Souhrn projektu">
      <div className="pb-main">
        <div className="pb-intro">
          <span className="pb-mark">
            <ListChecks size={19} />
          </span>
          <div>
            <small>Souhrn projektu</small>
            <strong>{title}</strong>
          </div>
        </div>
        <button
          type="button"
          className="pb-copy"
          aria-label="Kopírovat souhrn"
          title="Kopírovat souhrn"
          disabled={signals.pending}
          onClick={copy}
        >
          <Copy size={16} />
        </button>
        <div className="pb-stats">
          {sections.map(({ name, Icon: _Icon, items }, i) => (
            <button
              type="button"
              key={name}
              data-tone={
                i === 0 && items.length ? "alert" : i === 1 ? "done" : "date"
              }
              aria-expanded={tab === i}
              aria-controls={id}
              onClick={() => select(tab === i ? null : i)}
            >
              <span>
                <_Icon size={16} />
                {items.length}
              </span>
              {name}
            </button>
          ))}
        </div>
      </div>
      {next && (
        <button
          type="button"
          className="pb-step"
          onClick={() => app.setTaskDetail(next.id)}
        >
          <ArrowUpRight size={17} />
          <b>{action}</b>
          <span>{next.title}</span>
          <ChevronRight size={16} />
        </button>
      )}
      <button
        type="button"
        className="pb-row pb-review"
        aria-expanded={reviewing}
        aria-controls={id}
        onClick={() => select(reviewing ? null : "week")}
      >
        <ChartNoAxesCombined size={17} />
        <span>Týden v projektu</span>
        {week.followUps.length > 0 && (
          <small>Ověřit odpověď · {week.followUps.length}</small>
        )}
        <ChevronDown size={16} />
      </button>
      <div id={id} hidden={!group && !reviewing}>
        {reviewing && (
          <div className="pb-body">
            <div className="pb-week">
              <b>
                {shortDate(start)} – {shortDate(signals.today)}
              </b>
              <div className="pb-comparison">
                {[
                  [recent.length, "Hotovo"],
                  [week.previous, "Předchozích 7 dní"],
                  [week.added, "Přibylo"],
                ].map(([value, label]) => (
                  <div key={label}>
                    <strong>{value}</strong>
                    <small>{label}</small>
                  </div>
                ))}
              </div>
              {week.estimated && (
                <small>
                  U části dokončených úkolů vycházíme z poslední úpravy.
                </small>
              )}
              {directory?.error && <small>Adresář se nepodařilo načíst.</small>}
            </div>
            {[
              ["Ohrožené termíny", week.forecast],
              ["U koho ověřit odpověď", followUps],
            ].map(
              ([label, rows]) =>
                rows.length > 0 && (
                  <div key={label}>
                    <div className="pb-tools">
                      <b>
                        {label} · {rows.length}
                      </b>
                    </div>
                    {rows.map(({ task, details }) => (
                      <button
                        type="button"
                        className="pb-row"
                        key={task.id}
                        onClick={() => app.setTaskDetail(task.id)}
                      >
                        <span>
                          {task.title}
                          <small>{details.join(" · ")}</small>
                        </span>
                        <ChevronRight size={16} />
                      </button>
                    ))}
                  </div>
                ),
            )}
            {!week.forecast.length &&
              !followUps.length &&
              !signals.partial &&
              !signals.pending && (
                <p>
                  Žádný z blízkých termínů nevykazuje riziko. Není potřeba
                  ověřovat odpovědi.
                </p>
              )}
          </div>
        )}
        {group && (
          <div className="pb-body">
            <div className="pb-tools">
              <b>{group.info}</b>
              <button type="button" onClick={() => select(null)}>
                <ChevronDown size={16} />
                Sbalit
              </button>
            </div>
            {!group.items.length && <p>{group.empty}</p>}
            {group.items.map(({ task, details }) => (
              <button
                type="button"
                className="pb-row"
                key={task.id}
                onClick={() => app.setTaskDetail(task.id)}
              >
                <span>
                  {task.title}
                  <small>{details.join(" · ")}</small>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
        )}
      </div>
      {message && (
        <small className="pb-warning" role="status">
          {message}
        </small>
      )}
      {signals.partial && (
        <small className="pb-warning">
          Část historie nebo návazností se nepodařilo načíst.
        </small>
      )}
    </section>
  );
}
