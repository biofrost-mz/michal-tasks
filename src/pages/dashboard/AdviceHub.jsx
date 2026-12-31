import { useRecommendations } from "../../insights/useRecommendations.js";
import { useAssistantMemory } from "../../insights/AssistantMemory.jsx";
import { overviewLearning } from "./overviewLearning.js";
import Briefing, { useVisit } from "./Briefing.jsx";
import { briefing } from "./briefing.js";
import { projectRisks } from "../tags/relationships.js";
import { useGraph } from "../../insights/Dependencies.jsx";
import { Relationships } from "./Relationships.jsx";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CalendarClock,
  ChevronDown,
  Clock3,
  Flag,
  History,
  ListTree,
  Mail,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { allowed } from "../../context/workspacePreferences.js";
import { fetchPlanHistory } from "../../services/workPlanService.js";
import { fetchStatusHistory } from "../../services/taskHistoryService.js";
import AIDailyPlan from "../../components/AIDailyPlan.jsx";
import { assign, dt, plural } from "../plan/model.js";
import { day, duration, fmt } from "./model.js";
import { nextWeek, reviewItems } from "./advice.js";
import { dayLoads } from "./overload.js";
import { useLoadAdvice } from "./LoadAdvice.jsx";
import "./advice-hub.css";

function useHistory(userId, activeWorkspaceId, plan, statuses, today) {
  const [history, setHistory] = useState({
    events: [],
    states: [],
    pending: !!userId,
  });
  useEffect(() => {
    if (!userId || !activeWorkspaceId) return;
    let live = true;
    Promise.allSettled([
      fetchPlanHistory({ userId, activeWorkspaceId }),
      fetchStatusHistory(activeWorkspaceId),
    ]).then(([a, b]) => {
      if (live)
        setHistory({
          events: a.value || [],
          states: b.value || [],
          partial: a.status === "rejected" || b.status === "rejected",
        });
    });
    return () => {
      live = false;
    };
  }, [userId, activeWorkspaceId, plan, statuses, today]);
  return history;
}

function reason(t, today) {
  if (t.due && t.due < today)
    return "Po termínu od " + fmt(t.due, { dateStyle: "medium" });
  if (t.due === today) return "Termín dnes";
  if (t.planDay && t.planDay < today) return "V plánu od " + fmt(t.planDay);
  if (t.inToday) return "V dnešním plánu";
  if (t.status === "doing") return "Rozpracováno";
  if (t.starred) return "Označeno jako Top";
  if (t.priority === "high") return "Vysoká priorita";
  return t.due ? "Termín " + fmt(t.due) : "Ze zásobníku";
}

function ReviewRow({ item, ctx, dismiss }) {
  const { task, kind, age, reminded, exact, count } = item;
  const waiting = kind === "waiting";
  const canWrite = waiting && allowed(ctx.settings, "follow", task.p || null);
  const Icon = waiting ? Mail : kind === "split" ? ListTree : Clock3;
  const days = age && plural(age, "den", "dny", "dní");
  const why = item.check ? "Ověřit odpověď · " + item.check.split("-").reverse().map(Number).join(". ") :
    kind === "split"
      ? count + "× odloženo"
      : reminded
        ? days + " od připomenutí"
        : !exact
          ? (waiting ? "Čekám" : "Rozpracováno") + " · " + days + " bez úprav"
          : (waiting ? "Čekáš " : "Rozpracováno ") + days;
  return (
    <article className="ah-review" data-kind={kind}>
      <span className="ah-icon">
        <Icon />
      </span>
      <div>
        <small>{why}</small>
        <b>{task.title}</b>
        {waiting && task.waitingFor && <small>{task.waitingFor}</small>}
        <button
          onClick={() =>
            ctx.data.detail(
              task.id,
              waiting ? (canWrite ? "followup" : "waiting") : "next-step",
            )
          }
        >
          {waiting
            ? canWrite
              ? "Připravit připomenutí"
              : "Upravit čekání"
            : kind === "split"
              ? "Rozdělit na kroky"
              : "Přidat další krok"}
          <ArrowRight />
        </button>
      </div>
      <button
        aria-label={"Skrýt do zítřka · " + task.title}
        title="Skrýt do zítřka"
        onClick={dismiss}
      >
        <X />
      </button>
    </article>
  );
}

function Capacity({ app, schedule, tasks, doneToday, today }) {
  const loads = dayLoads(schedule.plan, tasks, doneToday, today);
  return (
    <div className="ah-capacity">
      <small>Volný čas v příštích 7 dnech</small>
      {loads.map(({ date, offset, limit, used }) => (
        <button
          key={date}
          onClick={() => {
            app.setTimelineOffsetDays(offset);
            app.setPage("timeline");
          }}
        >
          <span>
            {offset === 0
              ? "Dnes"
              : fmt(date, {
                  weekday: "short",
                  day: "numeric",
                  month: "numeric",
                })}
          </span>
          <span className="ah-meter" data-over={used > limit}>
            <i
              style={{
                width:
                  (limit ? Math.max(0, (100 * (limit - used)) / limit) : 0) +
                  "%",
              }}
            />
          </span>
          <small>
            {used > limit
              ? "+" + duration(used - limit) + " navíc"
              : limit
                ? duration(limit - used)
                : "Volný den"}
          </small>
        </button>
      ))}
    </div>
  );
}

function WeekPreview({ tasks, schedule, today, history, busy, app }) {
  const [off, setOff] = useState([]);
  const [saved, setSaved] = useState(0);
  const { days, proposed, groups, skipped } = nextWeek(
    tasks,
    schedule.plan,
    today,
    history,
  );
  const selected = proposed.filter((t) => !off.includes(t.id));
  const openWeek = () => {
    app.setTimelineOffsetDays((dt(days[0]) - dt(today)) / 86400000);
    app.setPage("timeline");
  };
  return (
    <div className="ah-week">
      <b>
        {fmt(days[0])} – {fmt(days[6])}
      </b>
      <small>
        Ze zásobníku podle termínů, priorit, odkladů a volného času.
      </small>
      {saved > 0 && (
        <p role="status">
          Uloženo do Plánu · {saved}
          {schedule.undo && (
            <button
              disabled={busy}
              onClick={() =>
                schedule.apply(
                  schedule.undo,
                  () => setSaved(0),
                  null,
                  true,
                  true,
                )
              }
            >
              Vrátit
            </button>
          )}
        </p>
      )}
      {groups.map(({ date, limit, booked, items }) => {
        const used = items.reduce(
          (sum, t) => sum + (off.includes(t.id) ? 0 : t.min),
          booked,
        );
        return (
          <div key={date} className="ah-group">
            <div>
              <b>
                {fmt(date, {
                  weekday: "long",
                  day: "numeric",
                  month: "numeric",
                })}
              </b>
              <small>Zbývá {duration(limit - used)}</small>
            </div>
            {items.map((t) => (
              <label key={t.id}>
                <input
                  type="checkbox"
                  checked={!off.includes(t.id)}
                  disabled={busy}
                  onChange={() =>
                    setOff((old) =>
                      old.includes(t.id)
                        ? old.filter((x) => x !== t.id)
                        : [...old, t.id],
                    )
                  }
                />
                <span className="ah-name">{t.title}</span>
                {t.due && (
                  <small className="ah-due">
                    <Flag aria-hidden="true" />
                    Termín {fmt(t.due)}
                  </small>
                )}
                <small className="ah-duration">
                  <Clock3 aria-hidden="true" />
                  {duration(t.min)}
                </small>
              </label>
            ))}
          </div>
        );
      })}
      {!groups.length && !saved && (
        <p>Na příští týden se teď žádný další úkol nehodí.</p>
      )}
      {!!skipped.length && (
        <details>
          <summary>Mimo návrh · {skipped.length}</summary>
          {skipped.map(({ task, reason }) => (
            <small key={task.id}>
              {task.title} · {reason}
            </small>
          ))}
        </details>
      )}
      <div className="ah-actions">
        {!!proposed.length && (
          <button
            className="primary"
            disabled={!selected.length || busy || !!schedule.error}
            onClick={() =>
              schedule.apply(
                assign(schedule.plan, selected),
                () => setSaved(selected.length),
                null,
                false,
                true,
              )
            }
          >
            Uložit do Plánu · {selected.length}
          </button>
        )}
        <button onClick={openWeek}>
          Otevřít týden <ArrowRight />
        </button>
      </div>
    </div>
  );
}

export function AdviceHub({ app, schedule, tasks, ctx, busy }) {
  const { data, settings, doneToday, open } = ctx;
  const today = day();
  const graph = useGraph(app,ctx.data.graph);
  const [tab, select] = useState(null);
  const [expanded, expand] = useState(true);
  const [more, showMore] = useState(false);
  const [ai, showAi] = useState(false);
  const key =
    "zentero:review:" + JSON.stringify([app.userId, app.activeWorkspaceId]);
  const [hidden, hide] = useState(() => {
    try {
      const row = JSON.parse(localStorage.getItem(key));
      return Array.isArray(row?.ids) ? row : {};
    } catch {
      return {};
    }
  });
  const visible = (id) => hidden.date !== today || !hidden.ids?.includes(id);
  const available = tasks.filter(
    (t) => !graph.blocked.has(t.id) && visible(t.id),
  );

  const statuses = JSON.stringify(
    tasks
      .filter((t) => ["doing", "waiting"].includes(t.status))
      .map((t) => [t.id, t.status]),
  );
  const history = useHistory(
    data.can ? app.userId : null,
    app.activeWorkspaceId,
    schedule.plan,
    statuses,
    today,
  );
  const review = reviewItems(
    available,
    today,
    history.events,
    history.states,
  ).filter((i) => hidden.date !== today || !hidden.ids?.includes(i.task.id));
  const load = useLoadAdvice({ app, schedule, tasks, doneToday, busy });

  const friday = dt(today).getUTCDay() === 5;
  const edit = data.can && data.planReady;
  const inSpace = (t) =>
    !t.workspaceId || t.workspaceId === app.activeWorkspaceId;
  const scoped = app.tasks.filter(inSpace);
  const risks = projectRisks(
    app.projects.filter(inSpace),
    scoped,
    history.events,
    today,
    graph,
  ).filter((r) => visible("project/" + r.project.id));
  const { learning, signalChoices, busy: reading, notice } = useAssistantMemory(app.demo ? null : app.userId, app.activeWorkspaceId, true);
  const historyReady = !history.pending && !history.partial;
  const feedback = useRecommendations(app, learning.enabled && !reading && !notice, historyReady ? history.events : null, "dashboard");
  const personalize = useMemo(() =>
    historyReady && graph.loaded && !graph.error && data.planReady
      ? overviewLearning({ app, feedback: feedback.profile, memory: {learning,signalChoices,busy:reading,notice}, plan: schedule.plan, events: history.events, today })
      : null, [app, feedback.profile, learning, signalChoices, reading, notice, schedule.plan, history.events, historyReady, graph.loaded, graph.error, data.planReady, today]);
  const brief = briefing({
    tasks, graph, today, events: history.events, risks, visible, canMove: edit, historyReady, personalize, cooled: feedback.profile?.cooled,
  });
  const attention = new Set([
    ...review.map((i) => i.task.id),
    ...scoped
      .filter(
        (t) =>
          visible(t.id) &&
          (graph.blocked.has(t.id) ||
            graph.ready.has(t.id) ||
            t.status === "waiting"),
      )
      .map((t) => t.id),
  ]);
  const tabs = [
    ["today", "Dnes", Sun, brief.picks.length],
    ["review", "Pozornost", History, attention.size + risks.length],
    ...(edit ? [["plan", "Plán", CalendarClock, load ? "!" : null]] : []),
  ];
  const active =
    tab === "week" && edit
      ? "week"
      : tabs.some(([id]) => id === tab)
        ? tab
        : edit && load ? "plan" : edit && friday ? "week" : "today";
  const since = useVisit(app,expanded && active === "today");
  const planning = active === "plan" || active === "week";
  const dismiss = (id) => {
    const next = {
      date: today,
      ids: [...(hidden.date === today ? hidden.ids || [] : []), id],
    };
    hide(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* in-memory only */
    }
  };
  return (
    <section className="advice-hub" aria-label="Doporučení">
      <div className="ah-heading">
        <button aria-expanded={expanded} onClick={() => expand(!expanded)}>
          <Sparkles />
          Doporučení
          <ChevronDown />
        </button>
        {edit && (
          <button onClick={() => open("Plán dne")}>
            Naplánovat den <ArrowRight />
          </button>
        )}
      </div>
      <div hidden={!expanded}>
        <div className="ah-nav" role="group" aria-label="Kategorie doporučení">
          {tabs.map(([id, label, _Icon, n]) => (
            <button
              key={id}
              aria-pressed={active === id || (id === "plan" && planning)}
              data-kind={id}
              onClick={() => select(id)}
            >
              <_Icon />
              {label}
              {!!n && <span>{n}</span>}
            </button>
          ))}
        </div>
        {graph.error && (
          <small>Návaznosti nejsou dostupné. Ověř pořadí úkolů.</small>
        )}
        {planning && (
          <div className="ah-plan-switch">
            {[
              ["plan", "Vytížení"],
              ["week", "Příští týden"],
            ].map(([id, label]) => (
              <button
                key={id}
                aria-pressed={active === id}
                onClick={() => select(id)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {active === "plan" &&
          (load || (
            <Capacity
              app={app}
              schedule={schedule}
              tasks={tasks}
              doneToday={doneToday}
              today={today}
            />
          ))}
        {active === "today" && (
          <>
            <Briefing record={feedback.record} {...{brief,ctx,tasks,since,dismiss,reason,today,graph}} />
            {edit && settings.features.ai && (
              <>
                <button
                  className="ah-ai"
                  aria-expanded={ai}
                  onClick={() => showAi(!ai)}
                >
                  <Sparkles />
                  Podrobný plán s AI
                  <ChevronDown />
                </button>
                {ai &&
                  (settings.ai.excluded.length ? (
                    <p>
                      AI plán pracuje s celým prostorem. Kvůli vyloučeným
                      projektům jsou dostupná jen místní doporučení.
                    </p>
                  ) : (
                    <AIDailyPlan />
                  ))}
              </>
            )}
          </>
        )}
        {active === "review" && (
          <>
            <Relationships
              app={app}
              risks={risks}
              settings={settings}
              graph={graph}
              visible={visible}
              dismiss={dismiss}
            />
            {!edit && !attention.size && !risks.length && (
              <p>Žádné další body k prověření.</p>
            )}
            {edit && (
              <>
                {history.partial && (
                  <small>
                    Část historie se nepodařilo načíst. Některé návrhy mohou
                    chybět.
                  </small>
                )}
                {history.pending && (
                  <p role="status">Načítám poslední změny…</p>
                )}
                {!history.pending && !review.length && (
                  <p>Teď tu není žádný další úkol k revizi.</p>
                )}
                {!history.pending &&
                  review
                    .slice(0, more ? undefined : 3)
                    .map((item) => (
                      <ReviewRow
                        key={item.task.id}
                        ctx={ctx}
                        item={item}
                        dismiss={() => dismiss(item.task.id)}
                      />
                    ))}
                {review.length > 3 && (
                  <button onClick={() => showMore(!more)}>
                    {more
                      ? "Zobrazit méně"
                      : "Další návrhy · " + (review.length - 3)}
                  </button>
                )}
              </>
            )}
          </>
        )}
        {active === "week" && history.pending && (
          <p role="status">Připravuji rozvrh…</p>
        )}
        {active === "week" && !history.pending && (
          <WeekPreview
            tasks={tasks.filter((t) => !graph.blocked.has(t.id))}
            app={app}
            schedule={schedule}
            today={today}
            history={history.events}
            busy={busy}
          />
        )}
      </div>
    </section>
  );
}
