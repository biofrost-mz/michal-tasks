import { useImpressions } from "../../insights/useRecommendations.js";
import { kindFor } from "../../insights/recommendations.js";
import { useEffect, useState } from "react";
import {
  Brain,
  Flag,
  ChevronRight,
  ChevronDown,
  CalendarArrowDown,
  FolderClock,
  Activity,
  MailCheck,
  Target,
  GitBranch,
  X,
} from "lucide-react";
import { duration, fmt } from "./model.js";
import { changesSince } from "./briefing.js";
import "./briefing.css";

// Scoped to this device. Keep the baseline stable on tab changes and realtime updates.
export function useVisit(app, shown) {
  const key =
    "zentero:overview:v1:" +
    JSON.stringify([app.userId, app.activeWorkspaceId]);
  const [visit] = useState(() => {
    const now = Date.now();
    let since = 0;
    try {
      since = Number(localStorage.getItem(key));
    } catch {
      /* storage can be disabled */
    }
    return { since: since > 0 && since < now ? since : 0, now };
  });
  useEffect(() => {
    if (!shown || !app.userId || !app.activeWorkspaceId || app.demo) return;
    function mark() {
      if (document.hidden) return;
      try {
        const previous = Number(localStorage.getItem(key));
        if (!previous || previous > Date.now() || previous < visit.now)
          localStorage.setItem(key, String(visit.now));
      } catch {
        /* the rest of the overview works without storage */
      }
    }
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [key, shown, app.userId, app.activeWorkspaceId, app.demo, visit]);
  return visit.since;
}

function Section({ title, icon, kind, items, render }) {
  const [limit, more] = useState(4);
  if (!items.length) return null;
  return (
    <details className="zb-section" data-type={kind}>
      <summary>
        <span className="zb-icon">{icon}</span>
        {title}
        <b>{items.length}</b>
        <ChevronDown size={16} />
      </summary>
      {items.slice(0, limit).map(render)}
      {items.length > limit && (
        <button
          type="button"
          className="zb-more"
          onClick={() => more(limit + 8)}
        >
          Zobrazit další · {items.length - limit}
        </button>
      )}
    </details>
  );
}

export default function Briefing({
  brief,
  record,
  ctx,
  tasks,
  since,
  dismiss,
  reason,
  today,
  graph,
}) {
  const tracking = useImpressions(record);
  const { data, open } = ctx;
  const names = new Map(data.projects.map((p) => [p.id, p.name]));
  const changes = changesSince(tasks, since);
  const { comparison, alternative, later, stalled, impact } = brief;
  const [standard, setStandard] = useState(false);
  const picks = standard && comparison ? comparison.original : brief.picks;
  return (
    <div className="zb" ref={tracking}>
      {!picks.length && <p>Na dnešek není žádný další vhodný úkol.</p>}
      {picks.map((t, index) => {
        const n = impact.get(t.id)?.unlocks;
        const kind = kindFor(t, graph.ready.has(t.id), n);
        const Icon = t.check ? MailCheck : n ? GitBranch : Target;
        const why = t.check
          ? "Ověřit odpověď · " + fmt(t.check)
          : reason(t, today);
        const details = [
          why,
          n
            ? "Odblokuje " +
              n +
              (n === 1 ? " úkol" : n < 5 ? " úkoly" : " úkolů")
            : graph.ready.has(t.id)
              ? "Odblokováno"
              : null,
          t.min ? duration(t.min) : null,
          names.get(t.p),
        ].filter(Boolean);
        return (
          <div
            className="zb-pick"
            key={t.id}
            data-first={!index}
            data-wait={!!t.check}
          >
            <button
              type="button"
              className="zb-link ah-focus"
              data-tip={JSON.stringify([t.id, kind])}
              onClick={() => {
                record?.(t.id, kind, "open");
                data.detail(t.id, t.check ? "communication" : undefined);
              }}
            >
              <span className="zb-icon">
                {index ? index + 1 : <Icon size={18} />}
              </span>
              <span>
                {!index && <em>{t.check ? "Ověřit dnes" : "Začni tady"}</em>}
                <strong>{t.title}</strong>
                <small>{details.join(" · ")}</small>
              </span>
            </button>
            <button
              type="button"
              className="zb-hide"
              aria-label={"Skrýt do zítřka · " + t.title}
              onClick={() => {
                record?.(t.id, kind, "hide");
                dismiss(t.id);
              }}
            >
              <X size={15} />
            </button>
          </div>
        );
      })}
      {comparison && (
        <details className="zb-section zb-personal">
          <summary>
            <span className="zb-icon">
              <Brain size={16} />
            </span>
            {standard ? "Běžné pořadí" : "Osobní pořadí"}
            <ChevronDown size={16} />
          </summary>
          <div>
            <p>
              U stejně důležitých úkolů přihlíží Asistent k posledním 60 dnům.
            </p>
            {comparison.reasons.map(({ title, reason }, i) => (
              <p key={i}>
                <strong>{title}</strong>
                {reason}
              </p>
            ))}
            <button type="button" onClick={() => setStandard((v) => !v)}>
              {standard ? "Vrátit osobní pořadí" : "Porovnat s běžným pořadím"}
            </button>
          </div>
        </details>
      )}
      {alternative && !(standard && comparison) && (
        <details className="zb-section zb-personal">
          <summary>
            <span className="zb-icon">
              <Flag size={16} />
            </span>
            Priorita mimo Plán
            <ChevronDown size={16} />
          </summary>
          <div>
            <p>
              Často dokončuješ úkoly i mimo Plán. Tenhle má vysokou prioritu a
              zatím nemá termín.
            </p>
            <button
              type="button"
              data-tip={JSON.stringify([alternative.id, "todo"])}
              onClick={() => {
                record?.(alternative.id, "todo", "open");
                data.detail(alternative.id);
              }}
            >
              {[alternative.title, names.get(alternative.p)]
                .filter(Boolean)
                .join(" · ")}
            </button>
          </div>
        </details>
      )}
      <Section
        title="Od minulé návštěvy"
        icon={<Activity size={16} />}
        kind="changes"
        items={changes}
        render={({ task: t, label, communication }) => (
          <button
            className="zb-link"
            type="button"
            key={t.id}
            onClick={() =>
              data.detail(t.id, communication ? "communication" : undefined)
            }
          >
            <span>
              <small>
                {[label, names.get(t.p)].filter(Boolean).join(" · ")}
              </small>
              {t.title}
            </span>
            <ChevronRight size={16} />
          </button>
        )}
      />
      <Section
        title="Co může počkat"
        icon={<CalendarArrowDown size={16} />}
        kind="later"
        items={later}
        render={(t) => (
          <button
            className="zb-link"
            type="button"
            key={t.id}
            onClick={() => open("Přesunout v Plánu", t.id)}
          >
            <span>
              {t.title}
              <small>
                {t.due ? "Termín " + fmt(t.due) : "Bez termínu"} · Neblokuje
                další práci
              </small>
            </span>
            <span className="zb-move">Přesunout</span>
          </button>
        )}
      />
      <Section
        title="Projekty bez pohybu"
        icon={<FolderClock size={16} />}
        kind="stalled"
        items={stalled}
        render={({ project, last }) => (
          <button
            className="zb-link"
            type="button"
            key={project.id}
            onClick={() => open("Projekt", project.id)}
          >
            <span>
              {project.name}
              <small>
                Poslední změna úkolů · {fmt(last, { dateStyle: "medium" })}
              </small>
            </span>
            <ChevronRight size={16} />
          </button>
        )}
      />
    </div>
  );
}
