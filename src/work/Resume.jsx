import { overview } from "./flow.js";
import { OverviewFlow } from "./Flow.jsx";
import { useMemo, useState } from "react";
import {
  Scan,
  ArrowRight,
  ChevronDown,
  Archive,
  History,
  Inbox,
  Hourglass,
  ListChecks,
  Undo2,
  StickyNote,
  Play,
  ArrowLeft,
} from "lucide-react";
import { useToast } from "../components/Toast.jsx";
import {
  getPragueDateKey,
  shiftDateKey,
} from "../services/taskStatsService.js";
import {
  getNoteTaskIds,
  stripNotePlainText,
} from "../services/noteRelationsService.js";
import { useSpaceSettings } from "../context/workspacePreferences.js";
import { context, suggestions } from "./work.js";
import { day, fmt } from "../pages/dashboard/model.js";
import "./work.css";

export default function Resume({
  app,
  data,
  plannedTasks,
  archive,
  backlog,
  busy,
}) {
  const { value: space } = useSpaceSettings(app.userId, app.activeWorkspaceId);
  const suggest = space.suggestions !== false && !data.hideAI;
  const toast = useToast();
  const [selected, select] = useState(null);
  const [limit, more] = useState(4);
  const today = day();
  const byTask = useMemo(() => {
    const index = new Map();
    for (const note of app.notes || []) {
      for (const id of getNoteTaskIds(note)) {
        if (!index.has(id)) index.set(id, []);
        index.get(id).push(note);
      }
    }
    return index;
  }, [app.notes]);
  const rows = new Map(plannedTasks.map((t) => [t.id, t]));
  const items = app.tasks
    .filter(
      (t) => rows.has(t.id) && ["doing", "todo", "waiting"].includes(t.status),
    )
    .map((task) => ({
      task,
      ...context(task, byTask.get(task.id)),
      slot: rows.get(task.id),
    }))
    .sort((a, b) => b.last - a.last || a.task.id.localeCompare(b.task.id));
  const working = items.filter((i) => i.task.status === "doing");
  const review = items.filter(
    (i) =>
      i.last &&
      getPragueDateKey(i.last) <=
        shiftDateKey(today, i.task.status === "doing" ? -7 : -30),
  );
  const current = working.find((i) => i.task.id === selected) || working[0];
  const archived = data.archivedRows;
  const flow = overview(
    app.tasks.filter(
      (t) => rows.has(t.id) && t.workspaceId === app.activeWorkspaceId,
    ),
    data.graph,
    today,
    app.userId,
  );
  if (
    !current &&
    !review.length &&
    !archived.length &&
    !flow.list.length &&
    !flow.ready.length
  )
    return null;
  const show = (id, section = "focus") => data.detail(id, section);
  function shelve(t) {
    archive(t.id, true);
    toast(
      {
        title: "V osobním archivu Přehledu",
        action: { label: "Vrátit", run: () => archive(t.id, false) },
      },
      "success",
    );
  }
  return (
    <section className="wf wf-resume panel" aria-label="Navázat na práci">
      {current && (
        <>
          <div className="wf-heading">
            <History size={17} />
            Navázat na práci
            {working.length > 1 && (
              <div>
                <button
                  type="button"
                  aria-label="Předchozí úkol"
                  onClick={() =>
                    select(
                      working[
                        (working.indexOf(current) + working.length - 1) %
                          working.length
                      ].task.id,
                    )
                  }
                >
                  <ArrowLeft size={15} />
                </button>
                <span>
                  {working.indexOf(current) + 1} / {working.length}
                </span>
                <button
                  type="button"
                  aria-label="Další úkol"
                  onClick={() =>
                    select(
                      working[(working.indexOf(current) + 1) % working.length]
                        .task.id,
                    )
                  }
                >
                  <ArrowRight size={15} />
                </button>
              </div>
            )}
          </div>
          <div className="wf-summary">
            <small>
              {[
                data.projects.find((p) => p.id === current.task.projectId)
                  ?.name,
                current.last && "Změna " + fmt(getPragueDateKey(current.last)),
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
            <strong>{current.task.title}</strong>
            {current.phase && <p>{current.phase.text}</p>}
            {current.note && (
              <button
                type="button"
                className="wf-note"
                onClick={() => app.openNote(current.note.id)}
              >
                <StickyNote size={15} />
                <span>
                  {current.note.title ||
                    stripNotePlainText(current.note.content).slice(0, 100)}
                </span>
              </button>
            )}
            <button
              type="button"
              className="wf-next"
              onClick={() => show(current.task.id)}
            >
              <Scan size={18} />
              <span>
                {current.step?.text ||
                  (suggest &&
                    suggestions(current.task, app.tasks, app.notes)[0]?.text) ||
                  "Pokračovat v soustředění"}
              </span>
              <ArrowRight size={16} />
            </button>
          </div>
        </>
      )}
      <OverviewFlow app={app} graph={data.graph} today={today} flow={flow} />
      {!!review.length && (
        <details className="wf-clean">
          <summary>
            <ListChecks size={17} />
            Úklid úkolů <b>{review.length}</b>
            <ChevronDown size={16} />
          </summary>
          <p>
            Rozpracované bez změny týden a ostatní po 30 dnech. Archiv je jen
            pro tvůj Přehled. Úkol zůstane v projektu.
          </p>
          {review.slice(0, limit).map(({ task: t, last, slot }) => (
            <details className="wf-item" key={t.id}>
              <summary>
                <span>
                  {t.title}
                  <small>
                    {[
                      data.projects.find((p) => p.id === t.projectId)?.name,
                      "Bez úprav od " + fmt(getPragueDateKey(last)),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
                <ChevronDown size={16} />
              </summary>
              <div className="wf-actions">
                <button onClick={() => show(t.id)}>
                  <Play size={15} />
                  Pokračovat
                </button>
                {data.can && (
                  <>
                    <button onClick={() => show(t.id, "waiting")}>
                      <Hourglass size={15} />
                      Čekám
                    </button>
                    {suggest && (
                      <button onClick={() => show(t.id, "split")}>
                        <ListChecks size={15} />
                        Rozdělit
                      </button>
                    )}
                    {(slot.planDay || t.status === "doing") && (
                      <button
                        disabled={busy || slot.locked || !data.planReady}
                        onClick={() => backlog(t)}
                      >
                        <Inbox size={15} />
                        {slot.locked ? "Den zamčený" : "Do zásobníku"}
                      </button>
                    )}
                  </>
                )}
                {!slot.planDay &&
                  !t.dueDate &&
                  !t.starred &&
                  t.status !== "waiting" && (
                    <button onClick={() => shelve(t)}>
                      <Archive size={15} />
                      Archivovat
                    </button>
                  )}
              </div>
            </details>
          ))}
          {review.length > limit && (
            <button className="wf-back" onClick={() => more(limit + 5)}>
              Další úkoly · {review.length - limit}
            </button>
          )}
        </details>
      )}
      {!!archived.length && (
        <details className="wf-clean">
          <summary>
            <Archive size={17} />
            Archiv Přehledu <b>{archived.length}</b>
            <ChevronDown size={16} />
          </summary>
          {archived.map((t) => (
            <button
              type="button"
              className="wf-restore"
              key={t.id}
              onClick={() => archive(t.id, false)}
            >
              <Undo2 size={16} />
              Obnovit · {t.title}
            </button>
          ))}
        </details>
      )}
    </section>
  );
}
