import { soleMember } from "../insights/dailyLearning.js";
import { useState } from "react";
import {
  ChevronDown,
  ArrowRight,
  Workflow,
  Link2,
  Handshake,
  Check,
  Unlock,
  Paperclip,
} from "lucide-react";
import { useToast } from "../components/Toast.jsx";
import { useConfirm } from "../components/Confirm.jsx";
import { DateField } from "../design/Calendar.jsx";
import { uuid4 } from "../utils.js";
import { writeEdge } from "../services/dependencies.js";
import { useAssistantMemory } from "../insights/AssistantMemory.jsx";
import { scopeTasks } from "../communication/replies.js";
import { useSpaceSettings } from "../context/workspacePreferences.js";
import { getPragueDateKey } from "../services/taskStatsService.js";
import { context } from "./work.js";
import { change } from "./change.js";
import {
  readyReason,
  promises,
  predecessor,
  routine,
  appendSteps,
  nextTasks,
  reviewFinish,
} from "./flow.js";
import "./work.css";

export function useFinishCheck(app, graph) {
  const confirm = useConfirm();
  return (task) => {
    const message = reviewFinish(task, graph, app.userId);
    return (
      !message ||
      confirm(message, {
        title: "Dokončit úkol?",
        confirmLabel: message.startsWith("Odblokuješ")
          ? "Dokončit"
          : "Přesto dokončit",
        danger: false,
      })
    );
  };
}

const dateText = (day) =>
  typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day)
    ? day.split("-").reverse().map(Number).join(". ")
    : "";
function Row({ app, task, reason, detail }) {
  const { step, note } = detail ? context(task, app.notes) : {};
  const project = app.projects.find((p) => p.id === task.projectId);
  return (
    <button
      className="wf-route"
      type="button"
      onClick={() => app.setTaskDetail(task.id, "focus")}
    >
      <span>
        <small>{[project?.name, reason].filter(Boolean).join(" · ")}</small>
        {task.title}
        {detail && step && <small>Další krok · {step.text}</small>}
        {detail && note && (
          <small>
            <Paperclip size={13} /> {note.title || "Připojená poznámka"}
          </small>
        )}
      </span>
      <ArrowRight size={17} />
    </button>
  );
}

export function OverviewFlow({ app, graph, today, flow }) {
  const [limit, more] = useState(4);
  return (
    <>
      {!!flow.ready.length && (
        <details className="wf-clean">
          <summary>
            <Unlock size={17} />
            Můžeš pokračovat <b>{flow.ready.length}</b>
            <ChevronDown size={16} />
          </summary>
          {flow.ready.slice(0, limit).map((task) => (
            <Row
              key={task.id}
              app={app}
              task={task}
              reason={readyReason(task, graph, today)}
            />
          ))}
          {flow.ready.length > limit && (
            <button className="wf-back" onClick={() => more(limit + 5)}>
              Další návaznosti
            </button>
          )}
        </details>
      )}
      {!!flow.list.length && (
        <details className="wf-clean">
          <summary>
            <Handshake size={17} />
            Závazky <b>{flow.list.length}</b>
            <ChevronDown size={16} />
          </summary>
          {flow.list
            .slice(0, limit)
            .map(({ task, id, text, mine, day, review }) => (
              <button
                type="button"
                className="wf-route"
                key={task.id + ":" + id}
                onClick={() => app.setTaskDetail(task.id, "communication")}
              >
                <span>
                  <small>
                    {mine ? "Můj slib" : "Čekám"}
                    {day &&
                      " · " +
                        (review
                          ? "Kontrola · "
                          : day < today
                            ? "Po termínu · "
                            : "") +
                        dateText(day)}
                  </small>
                  {text}
                  <small>{task.title}</small>
                </span>
                <ArrowRight size={17} />
              </button>
            ))}
          {flow.list.length > limit && (
            <button className="wf-back" onClick={() => more(limit + 5)}>
              Další závazky
            </button>
          )}
        </details>
      )}
    </>
  );
}
export function Commitments({ app, task }) {
  const [text, write] = useState(""),
    [day, pick] = useState(""),
    [busy, set] = useState(false);
  // The dialog traps focus, so undo must stay inside it.
  const [notice, notify] = useState(null);
  const toast = (message) =>
    notify(typeof message === "string" ? { title: message } : message);
  async function undo() {
    if (busy || !notice?.action) return;
    set(true);
    try {
      const result = await notice.action.run();
      notify({
        title: result?.ok
          ? "Změna vrácena"
          : "Průběh se změnil. Zkontroluj aktuální zápis.",
      });
    } finally {
      set(false);
    }
  }
  const list = promises(task, app.userId);
  const can = app.canEditContent && app.userId;
  if (!notice && !busy && !list.length && (!can || task.status === "done"))
    return null;
  async function save(item) {
    if (busy || !can) return;
    set(true);
    const id = uuid4(),
      date = Date.now();
    try {
      const ok = await change(
        app,
        task,
        (t) => {
          const phases = t.phases || [];
          if (item) {
            if (
              !phases.some(
                (p) =>
                  p.id === item.id &&
                  p.pledge?.owner === app.userId &&
                  !p.pledge.closed &&
                  p.text === item.text,
              )
            )
              return {};
            return {
              phases: phases.map((p) =>
                p.id === item.id
                  ? {
                      ...p,
                      text: "Splněno · " + p.text.replace(/^Slíbeno · /, ""),
                      pledge: { ...p.pledge, closed: date },
                    }
                  : p,
              ),
            };
          }
          if (t.status === "done" || !text.trim()) return {};
          return {
            phases: [
              ...phases,
              {
                id,
                date,
                text: "Slíbeno · " + text.trim(),
                pledge: { owner: app.userId, day: day || null },
              },
            ],
          };
        },
        toast,
        item ? "Slib splněn" : "Slib uložen",
      );
      if (ok && !item) {
        write("");
        pick("");
      }
    } finally {
      set(false);
    }
  }
  return (
    <div className="wf">
      <details
        className="wf-box wf-pledges"
        open={list.length > 0 || !!notice || busy || undefined}
      >
        <summary>
          <Handshake size={17} />
          Závazky {list.length > 0 && <b>{list.length}</b>}
          <ChevronDown size={16} />
        </summary>
        {notice && (
          <div role="status" className="wf-flow-line">
            <span>{notice.title}</span>
            {notice.action && (
              <button type="button" disabled={busy} onClick={undo}>
                Vrátit
              </button>
            )}
          </div>
        )}
        {list.map((item) => (
          <div key={item.id} className="wf-flow-line">
            <span>
              <small>
                {item.mine ? "Můj slib" : "Čekám na odpověď"}{" "}
                {item.review && item.day ? " · kontrola " : ""}
                {dateText(item.day)}
              </small>
              {item.text}
            </span>
            {can && item.mine && (
              <button type="button" disabled={busy} onClick={() => save(item)}>
                <Check size={16} />
                Splněno
              </button>
            )}
          </div>
        ))}
        {can && task.status !== "done" && (
          <div className="wf-form">
            <label htmlFor={"promise-" + task.id}>Co jsem komu slíbil?</label>
            <input
              id={"promise-" + task.id}
              value={text}
              maxLength={240}
              placeholder="Poslat Petře nabídku"
              onChange={(e) => write(e.target.value)}
            />
            <small>Zapíše se do průběhu úkolu pro všechny, kdo ho vidí.</small>
            <DateField
              label="Termín slibu"
              placeholder="Termín slibu"
              value={day}
              onChange={pick}
            />
            <button
              className="wf-primary"
              type="button"
              disabled={busy || !text.trim()}
              onClick={() => save()}
            >
              Uložit slib
            </button>
          </div>
        )}
      </details>
    </div>
  );
}

export function Handoff({ app, task, graph }) {
  const next = nextTasks(task, graph);
  if (task.status !== "done" || !next.length) return null;
  return (
    <div className="wf">
      <div className="wf-summary">
        <small>
          <Unlock size={16} />
          Můžeš pokračovat · {next.length}
        </small>
        {next.map((t) => (
          <Row key={t.id} app={app} task={t} detail />
        ))}
      </div>
    </div>
  );
}

function Procedure({ app, task, tasks }) {
  const { learning, notice, busy } = useAssistantMemory(
    app.userId,
    task.workspaceId,
    true,
  );
  const toast = useToast();
  const [saving, set] = useState(false);
  if (!learning.enabled || notice || busy) return null;
  const steps = routine(task, tasks);
  if (!steps) return null;
  async function apply() {
    if (saving) return;
    set(true);
    const items = steps.map((s) => ({
      id: uuid4(),
      text: s.text,
      done: false,
    }));
    try {
      await change(
        app,
        task,
        (t) =>
          t.projectId === task.projectId && t.title === task.title
            ? appendSteps(t, items)
            : {},
        toast,
        "Postup přidán",
      );
    } finally {
      set(false);
    }
  }
  return (
    <details className="wf-box">
      <summary>
        <Workflow size={17} />
        Opakovaný postup <b>{steps.length}</b>
        <ChevronDown size={16} />
      </summary>
      <p>Tyto kroky jsi dokončil u podobných úkolů v projektu.</p>
      {steps.map((s) => (
        <div className="wf-flow-line" key={s.text}>
          <span>{s.text}</span>
          <b>{s.count}×</b>
        </div>
      ))}
      <button
        className="wf-primary"
        type="button"
        disabled={saving}
        onClick={apply}
      >
        Přidat celý postup
      </button>
    </details>
  );
}

function Sources({ app, prior }) {
  if (!prior.length) return null;
  return (
    <details className="wf-box">
      <summary>
        <Paperclip size={17} />
        Podklady z předchozí práce
        <ChevronDown size={16} />
      </summary>
      {prior.map((p) => {
        const { note, phase } = context(p, app.notes);
        const count = app.attachments?.filter((a) => a.taskId === p.id).length;
        return (
          <button
            type="button"
            className="wf-route"
            key={p.id}
            onClick={() =>
              app.setTaskDetail(p.id, note || count ? "notes" : "task")
            }
          >
            <span>
              {p.title}
              {phase && <small>{phase.text.slice(0, 160)}</small>}
              {note && <small>Poznámka · {note.title || "Bez názvu"}</small>}
              {!!count && <small>Přílohy · {count}</small>}
            </span>
            <ArrowRight size={17} />
          </button>
        );
      })}
    </details>
  );
}

export function FlowTools({ app, task, graph }) {
  const { value, unreadable } = useSpaceSettings(
    app.userId,
    app.activeWorkspaceId,
  );
  const [busy, set] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  if (
    unreadable ||
    !app.canEditContent ||
    value.suggestions === false ||
    task.status === "done" ||
    app.demo
  )
    return null;
  const tasks = scopeTasks(app, value.ai.excluded);
  if (!tasks.some((t) => t.id === task.id)) return null;
  const hint = predecessor(task, tasks, graph);
  const prior =
    graph.before.get(task.id)?.filter((p) => p.status !== "done") || [];
  const why = readyReason(task, graph, getPragueDateKey(Date.now()));
  async function link() {
    const id = hint.task.id,
      space = task.workspaceId;
    if (
      busy ||
      !(await confirm(
        "Nejdřív dokončit „" +
          hint.task.title +
          "“, potom „" +
          task.title +
          "“. Vazbu uvidí i ostatní v prostoru.",
        { title: "Propojit úkoly?", confirmLabel: "Propojit", danger: false },
      ))
    )
      return;
    set(true);
    try {
      await writeEdge(space, task.id, id, false);
      toast(
        {
          title: "Návaznost uložena",
          action: {
            label: "Vrátit",
            run: async () => {
              await writeEdge(space, task.id, id, true);
              return { ok: true };
            },
          },
        },
        "success",
      );
    } catch {
      toast("Vazbu nešlo uložit. Zkontroluj aktuální návaznosti.", "error");
    } finally {
      set(false);
    }
  }
  return (
    <>
      {why && (
        <small className="wf-reason">
          <Unlock size={16} /> {why}
        </small>
      )}
      {!!prior.length && (
        <div className="wf-summary">
          <small>
            <Link2 size={16} />
            Nejdřív dokončit
          </small>
          {prior.map((p) => (
            <Row key={p.id} app={app} task={p} />
          ))}
        </div>
      )}
      <Sources
        app={app}
        prior={(graph.before.get(task.id) || []).filter(
          (p) => p.status === "done" && tasks.some((t) => t.id === p.id),
        )}
      />
      {hint && (
        <details className="wf-box">
          <summary>
            <Link2 size={17} />
            Možná návaznost
            <ChevronDown size={16} />
          </summary>
          <p>{hint.reason} · Nejdřív dokončit</p>
          <Row app={app} task={hint.task} />
          <button
            type="button"
            className="wf-primary"
            disabled={busy}
            onClick={link}
          >
            Přidat návaznost
          </button>
        </details>
      )}
      {soleMember(app) && <Procedure key={task.id} {...{ app, task, tasks }} />}
    </>
  );
}
