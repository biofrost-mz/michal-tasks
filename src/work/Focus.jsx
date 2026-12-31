import { FlowTools, Handoff } from "./Flow.jsx";
import { useState } from "react";
import {
  ChevronDown,
  ArrowLeft,
  Sparkles,
  Paperclip,
  Users,
  MessageSquare,
  ListChecks,
  CircleArrowUp,
  Scan,
  ArrowRight,
} from "lucide-react";
import { useToast } from "../components/Toast.jsx";
import { uuid4 } from "../utils.js";
import { useProjectSignals } from "../pages/projects/ProjectBrief.jsx";

import { context, importance, suggestions } from "./work.js";
import { change } from "./change.js";
import "./work.css";

export function FocusLink({ onClick }) {
  return (
    <button type="button" className="wf-enter" onClick={onClick}>
      <Scan size={18} />
      Soustředit se
      <ArrowRight size={16} />
    </button>
  );
}

function Steps({ task, app, split }) {
  const options = suggestions(task, app.tasks, app.notes);
  const [selected, select] = useState([]);
  const [saving, set] = useState(false);
  const toast = useToast();
  const chosen = options.filter((o) => selected.includes(o.text));
  async function add() {
    if (!chosen.length || saving) return;
    set(true);
    const items = chosen.map(({ text }) => ({
      id: uuid4(),
      text,
      done: false,
    }));
    try {
      if (
        await change(
          app,
          task,
          (current) => {
            if (current.status === "done") return {};
            const existing = current.subtasks || [];
            const fresh = items.filter(
              (i) =>
                !existing.some(
                  (s) => s.text.trim().toLowerCase() === i.text.toLowerCase(),
                ),
            );
            return fresh.length ? { subtasks: [...existing, ...fresh] } : {};
          },
          toast,
          "Kroky přidány",
        )
      )
        select([]);
    } finally {
      set(false);
    }
  }
  if (!options.length) return null;
  return (
    <details
      className="wf-box"
      open={split || !task.subtasks?.length || undefined}
    >
      <summary>
        <Sparkles size={17} />
        Navržené kroky
        <ChevronDown size={16} />
      </summary>
      <div>
        {options.map(({ text, source }) => (
          <label key={text}>
            <input
              type="checkbox"
              checked={selected.includes(text)}
              onChange={() =>
                select((list) =>
                  list.includes(text)
                    ? list.filter((t) => t !== text)
                    : [...list, text],
                )
              }
            />
            <span>
              {text}
              <small>{source}</small>
            </span>
          </label>
        ))}
        <button
          type="button"
          className="wf-primary"
          disabled={saving || !chosen.length}
          onClick={add}
        >
          Přidat vybrané{chosen.length ? " · " + chosen.length : ""}
        </button>
      </div>
    </details>
  );
}

export function WorkFocus({
  task,
  app,
  split,
  back,
  open,
  children,
  shared,
  canSuggest,
}) {
  const { graph, today, moves } = useProjectSignals(app, shared);
  const { step, phase } = context(task, app.notes);
  const rec = importance(task, graph, today, {
    tasks: app.tasks,
    moves: moves.get(task.id),
  });
  const fields = { Vysoká: "high", Střední: "medium" };
  const toast = useToast();
  const possible =
    fields[rec.level] &&
    !task.priority &&
    app.canEditContent &&
    task.status !== "done";
  return (
    <div className="wf wf-focus">
      <button className="wf-back" type="button" onClick={back}>
        <ArrowLeft size={16} />
        Zpět na detail
      </button>
      <div className="wf-summary">
        <small>
          <ListChecks size={16} />{" "}
          {task.status === "done"
            ? "Hotovo"
            : task.status === "waiting"
              ? "Čekání"
              : "Další krok"}
        </small>
        <strong>
          {task.status === "done"
            ? "Úkol je dokončený"
            : task.status === "waiting"
              ? task.waitingFor || "Ověřit odpověď"
              : step?.text ||
                (canSuggest &&
                  suggestions(task, app.tasks, app.notes)[0]?.text) ||
                task.description?.slice(0, 150) ||
                "Vyber další krok"}
        </strong>
        {phase && <p>Poslední zápis · {phase.text}</p>}
        {canSuggest && task.status !== "done" && (
          <div className="wf-priority">
            <CircleArrowUp size={17} />
            <span>
              Doporučená priorita · {rec.level}
              {task.priority && (
                <small>
                  Nastavená ·{" "}
                  {{ high: "Vysoká", medium: "Střední", low: "Nízká" }[
                    task.priority
                  ] || task.priority}
                </small>
              )}
              <small>
                {rec.reasons.join(" · ") || "Bez naléhavého signálu"}
              </small>
            </span>
            {possible && (
              <button
                type="button"
                onClick={() =>
                  change(
                    app,
                    task,
                    (t) => (!t.priority ? { priority: fields[rec.level] } : {}),
                    toast,
                    "Priorita upravena",
                  )
                }
              >
                Použít
              </button>
            )}
          </div>
        )}
      </div>
      <div className="wf-actions">
        {app.canEditContent && (
          <button type="button" onClick={() => open("waiting")}>
            <MessageSquare size={16} />
            Čekání
          </button>
        )}
        {app.canEditContent && (
          <button type="button" onClick={() => open("ai")}>
            <Sparkles size={16} />
            Asistent
          </button>
        )}
      </div>
      <Handoff {...{ app, task, graph }} />
      {canSuggest && <FlowTools {...{ app, task, graph }} />}
      {children.steps}
      {canSuggest && app.canEditContent && task.status !== "done" && (
        <Steps task={task} app={app} split={split} />
      )}
      <details className="wf-box">
        <summary>
          <Paperclip size={17} />
          Poznámky a přílohy
          <ChevronDown size={16} />
        </summary>
        {children.files}
      </details>
      <details className="wf-box">
        <summary>
          <Users size={17} />
          Lidé a komunikace
          <ChevronDown size={16} />
        </summary>
        {children.people}
        <button
          className="wf-primary"
          onClick={() => open("communication")}
          type="button"
        >
          Komunikace
        </button>
      </details>
      <details className="wf-box">
        <summary>
          <ListChecks size={17} />
          Průběh úkolu
          <ChevronDown size={16} />
        </summary>
        {children.history}
      </details>
    </div>
  );
}
