import { duplicateSteps } from "./model.js";
import { useState, useEffect } from "react";
import * as D from "@radix-ui/react-dialog";
import {
  Layers,
  CalendarCheck2,
  ArrowRight,
  ArrowDownWideNarrow,
  Clock3,
  Check,
  CheckCheck,
  CalendarDays,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  Undo2,
  Trash2,
  ListTree,
  Pin,
  Flag,
  Hourglass,
  History,
  X,
  Plus,
  CalendarClock,
  CircleCheck,
  Play,
} from "lucide-react";
import { Art, ProjectIcon } from "../../pages/projects/ProjectArt.jsx";
import { theme } from "../../pages/projects/projectTheme.js";
import { DesignRoot } from "../../design/DesignRoot.jsx";
import { useReview } from "./useReview.js";
import "./review.css";
import { Insights, PickDay, Report, segments, duration } from "./outlook";
import PageLoading from "../states/PageLoading.jsx";

const actions = {
  done: ["Dokončit", "Dokončeno", CircleCheck],
  later: ["Odložit", "Odloženo", CalendarClock],
  split: ["Rozdělit", "Rozděleno", ListTree],
  keep: ["Ponechat", "Ponecháno", Pin],
  trash: ["Přesunout do koše", "V koši", Trash2],
};
const states = { todo: "To do", doing: "Rozpracováno", wait: "Čekám" };
function date(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
const fmt = (d) =>
  new Date(d + "T12:00").toLocaleDateString("cs-CZ", {
    day: "numeric",
    month: "numeric",
    year: "numeric",
  });
function due(t) {
  return t.due == null ? "Bez termínu" : fmt(date(t.due));
}
function verdict(d) {
  return (
    actions[d.kind][1] +
    (d.date
      ? " na " + fmt(d.date)
      : d.steps
        ? " · " + d.steps.length + (d.steps.length < 5 ? " kroky" : " kroků")
        : "")
  );
}
export default function Review({ app, onClose }) {
  return (
    <D.Root
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <D.Portal>
        <D.Overlay className="zr-backdrop" />
        <D.Content className="zr-window" aria-describedby={undefined}>
          <DesignRoot settings={app.uiSettings} className="zr">
            <div className="zr-head">
              <D.Title>
                <Layers />{" "}
                <span>
                  {app.workspaces.find((w) => w.id === app.activeWorkspaceId)
                    ?.name || "Pracovní prostor"}
                </span>
                <span className="sr">Týdenní revize</span>
              </D.Title>
              <D.Close aria-label="Zavřít revizi">
                <X />
              </D.Close>
            </div>
            {!app.loaded ? (
              <PageLoading label="Načítám úkoly…" />
            ) : !app.canEditContent ? (
              <p>Revizi může spustit jen člen s právem upravovat úkoly.</p>
            ) : (
              <Weekly app={app} />
            )}
          </DesignRoot>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
function Decision({
  task: t,
  plan,
  decision,
  commit,
  undo,
  skip,
  canSkip,
  recommend,
  asking,
}) {
  const [mode, setMode] = useState(""),
    [day, setDay] = useState(date(7)),
    [lines, setLines] = useState(["", ""]),
    [ai, setAi] = useState(true);
  const valid = lines.map((l) => l.trim()).filter(Boolean);
  const duplicate = duplicateSteps(t.source.subtasks, valid);
  const act = (kind) => {
    if (["done", "keep"].includes(kind)) commit(t, { kind });
    else {
      setMode(kind);
      if (kind === "later") setDay(date(t.status === "wait" ? 1 : 7));
    }
  };
  const index = t.projectData ? theme(t.projectData) : 0;
  return (
    <article className="decision">
      <div className="projectLine">
        <span className="symbolTile">
          <Art i={index} />
          <ProjectIcon project={t.projectData} fallbackIndex={index} size={18} />
        </span>
        {t.project}
      </div>
      <h2>{t.title}</h2>
      <div className="attributes">
        <span className={t.status}>
          <i className={"check s-" + t.status} />
          {states[t.status]}
        </span>
        <span className={t.priority === "Vysoká" ? "high" : "normal"}>
          <Flag />
          {t.priority}
        </span>
        <span className={!decision?.date && t.due < 0 ? "high" : ""}>
          <CalendarDays />
          {decision?.date ? fmt(decision.date) : due(t)}
        </span>
        <span>
          <Clock3 />
          {t.minutes ? duration(t.minutes) : "Bez odhadu"}
        </span>
      </div>
      <p>{t.body}</p>
      {t.status === "wait" && t.source.waitingFor && (
        <p className="zr-wait">
          <Hourglass />
          Čekám na · {t.source.waitingFor}
        </p>
      )}
      {!decision && t.source.subtasks.length > 0 && (
        <details>
          <summary>
            Podúkoly · {t.source.subtasks.filter((s) => s.done).length} /{" "}
            {t.source.subtasks.length}
          </summary>
          {t.source.subtasks.map((s, i) => (
            <p key={i}>{s.done ? <s>{s.text}</s> : s.text}</p>
          ))}
        </details>
      )}
      {decision ? (
        <div className="receipt">
          <b>
            <CheckCheck />
            {verdict(decision)}
          </b>
          {decision.steps?.map((s, i) => (
            <p key={i}>
              {i + 1}. {s}
            </p>
          ))}
          {decision.kind === "done" && t.source.recurrence ? (
            <p>
              Dokončením opakovaného úkolu vzniká další výskyt. Změnu zkontroluj
              v Úkolech.
            </p>
          ) : (
            <button onClick={() => undo(t.id)}>
              <Undo2 />
              Vrátit rozhodnutí
            </button>
          )}
        </div>
      ) : mode ? (
        <div className="choice">
          <button className="backChoice" onClick={() => setMode("")}>
            <ChevronLeft />
            Zpět k akcím
          </button>
          <h3>
            {mode === "later"
              ? "Nový termín"
              : mode === "split"
                ? "Přidat nové podúkoly"
                : "Přesunout úkol do koše?"}
          </h3>
          {mode === "later" ? (
            <>
              <div className="shortDates">
                {[1, 7, 30].map((n, i) => (
                  <button
                    key={n}
                    aria-pressed={day === date(n)}
                    onClick={() => setDay(date(n))}
                  >
                    {["Zítra", "Za týden", "Za 30 dní"][i]}
                  </button>
                ))}
              </div>
              <input
                aria-label="Vlastní termín"
                type="date"
                min={date(0)}
                value={day}
                onChange={(e) => setDay(e.target.value)}
              />
              {plan.dates[t.id] && (
                <p>
                  Den práce zůstane {fmt(plan.dates[t.id].date)}. Měníš pouze
                  termín odevzdání.
                </p>
              )}
              <PickDay {...{ plan, t, day, setDay }} />
            </>
          ) : mode === "split" ? (
            <>
              <p>
                {duplicate
                  ? "Tento krok už existuje. Zadej jiný název."
                  : "Zadej alespoň dva různé kroky. Stávající podúkoly zůstanou zachované."}
              </p>
              {lines.map((l, i) => (
                <div className="step" key={i}>
                  <input
                    aria-label={"Podúkol " + (i + 1)}
                    value={l}
                    placeholder="Nový podúkol"
                    onChange={(e) =>
                      setLines(
                        lines.map((x, j) => (j === i ? e.target.value : x)),
                      )
                    }
                  />
                  <button
                    aria-label={"Odebrat krok " + (i + 1)}
                    onClick={() => setLines(lines.filter((_, j) => i !== j))}
                  >
                    <X />
                  </button>
                </div>
              ))}
              <button onClick={() => setLines([...lines, ""])}>
                <Plus />
                Přidat krok
              </button>
            </>
          ) : (
            <p>Rozhodnutí můžeš vrátit v historii revize.</p>
          )}
          <button
            className={mode === "trash" ? "dangerBtn" : "primary"}
            disabled={
              mode === "split"
                ? valid.length < 2 || duplicate
                : mode === "later"
                  ? !day || day < date(0)
                  : false
            }
            onClick={() =>
              commit(t, {
                kind: mode,
                ...(mode === "split"
                  ? { steps: valid }
                  : mode === "later"
                    ? { date: day }
                    : {}),
              })
            }
          >
            {mode === "split"
              ? "Uložit podúkoly"
              : mode === "later"
                ? "Potvrdit termín"
                : "Přesunout do koše"}
          </button>
        </div>
      ) : (
        <>
          {recommend && (
            <div className="advice">
              {!t.hint ? (
                <button disabled={asking} onClick={recommend}>
                  <Sparkles />
                  {asking ? "Načítám…" : "Doporučení AI"}
                  <small>Pro výběr · max. 15</small>
                </button>
              ) : (
                <>
                  <button aria-expanded={ai} onClick={() => setAi(!ai)}>
                    <Sparkles />
                    Doporučení AI <small>Na vyžádání</small>
                    <ChevronRight />
                  </button>
                  {ai && (
                    <>
                      <p>{t.hint}</p>
                      <button
                        className="hintAction"
                        onClick={() => act(t.suggest)}
                      >
                        {t.suggest === "split"
                          ? "Přidat kroky"
                          : actions[t.suggest][0]}
                        <ArrowRight />
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          )}
          <h3>Co s úkolem?</h3>
          <div className="decide">
            {["done", "later", "split", "keep"].map((k) => {
              const [label, , I] = actions[k];
              return (
                <button key={k} className={k} onClick={() => act(k)}>
                  <I />
                  {label}
                </button>
              );
            })}
          </div>
          <div className="footChoice">
            <button onClick={() => act("trash")}>
              <Trash2 />
              Do koše
            </button>
            {canSkip && (
              <button onClick={skip}>
                Přeskočit
                <ChevronRight />
              </button>
            )}
          </div>
        </>
      )}
    </article>
  );
}
function Weekly({ app }) {
  const {
    all,
    records,
    save,
    busy,
    error,
    notice,
    plan,
    limitChange,
    aiEnabled,
    recommend,
    advice,
    asking,
  } = useReview(app, date(0));
  const [filter, setFilter] = useState(null),
    [report, setReport] = useState(false);

  const [deferred, defer] = useState([]),
    [history, show] = useState(false),
    [selected, pick] = useState(null),
    [order, sort] = useState(0),
    [walking, walk] = useState(false),
    [sheet, open] = useState(false);
  const sorted = all
    .filter((t) => !records[t.id])
    .sort((a, b) => {
      const group = (t) => (t.due != null ? 0 : t.status === "wait" ? 1 : 2);
      const due = (a.due ?? Infinity) - (b.due ?? Infinity);
      return (
        (order === 2 ? group(a) - group(b) : 0) ||
        (order ? due : 0) ||
        b.age - a.age ||
        a.id.localeCompare(b.id)
      );
    });
  const queue = [
    ...sorted.filter((x) => !deferred.includes(x.id)),
    ...deferred.map((id) => sorted.find((x) => x.id === id)).filter(Boolean),
  ];
  const log = all
    .filter((t) => records[t.id])
    .sort((a, b) => records[b.id].at - records[a.id].at);
  const filtered =
    filter === null ? queue : queue.filter(segments[filter].match);
  const rows = history ? log : filtered;
  function change(i) {
    show(false);
    setFilter(i === filter ? null : i);
    pick(null);
  }
  const t = rows.find((x) => x.id === selected) || rows[0];
  const pct = all.length ? log.length / all.length : 1;
  const mobile = () => matchMedia("(max-width: 1000px)").matches;
  function choose(x) {
    pick(x.id);
    if (mobile()) open(true);
  }
  function skip() {
    defer((old) => [...old.filter((id) => id !== t.id), t.id]);
    pick(null);
  }
  async function undo(id) {
    if (!(await save(t, null))) return;
    show(false);
    setFilter(null);
    walk(false);
    pick(id);
    open(false);
  }
  async function commit(x, d) {
    if (!(await save(x, d))) return;
    pick(null);
    if (rows.length === 1) setFilter(null);
    if (!walking || rows.length === 1) {
      open(false);
      walk(false);
    }
  }
  useEffect(() => {
    const m = matchMedia("(max-width: 1000px)");
    const change = () => {
      open(false);
      walk(false);
    };
    m.addEventListener("change", change);
    return () => m.removeEventListener("change", change);
  }, []);
  const detail = t && (
    <Decision
      key={t.id + history}
      task={{ ...t, ...advice[t.id] }}
      asking={asking}
      recommend={aiEnabled(t) ? () => recommend(t, filtered) : null}
      plan={plan}
      decision={records[t.id]}
      {...{ commit, undo, skip }}
      canSkip={rows.length > 1}
    />
  );
  return (
    <fieldset className="weekly" disabled={busy} aria-busy={busy}>
      {!sheet && error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <div className="revHero">
        <Art i={0} themed />
        <div className="revIntro">
          <span>
            <CalendarCheck2 />{" "}
            {new Date().toLocaleDateString("cs-CZ", {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </span>
          <h1>Týdenní revize</h1>
          <p>
            {queue.length
              ? "Úkoly bez aktivity déle než 14 dní."
              : "Máš hotovo. Všechny úkoly prošly revizí."}
          </p>
        </div>
        <div className="meter">
          <div className="arc" style={{ "--done": pct * 360 + "deg" }}>
            <b>{Math.round(pct * 100)} %</b>
          </div>
          <div>
            <b>
              {log.length} / {all.length} úkolů
            </b>
            {queue.length ? (
              <button
                onClick={() => {
                  show(false);
                  walk(true);
                  pick(filtered[0].id);
                  open(true);
                }}
              >
                <Play />
                {filter === null ? "Projít postupně" : "Projít výběr"}
              </button>
            ) : (
              <button onClick={() => show(true)}>
                <History />
                Historie
              </button>
            )}
          </div>
        </div>
      </div>
      <Insights
        queue={queue}
        filter={filter}
        change={change}
        plan={plan}
        open={() => setReport(true)}
      />
      <Report
        open={report}
        close={() => setReport(false)}
        {...{ queue, log, records, verdict, plan }}
        limitChange={limitChange}
      />
      <div className="revGrid">
        <div className="queue">
          <div className="revBar">
            {[false, true].map((h) => (
              <button
                key={String(h)}
                aria-pressed={history === h}
                onClick={() => {
                  show(h);
                  setFilter(null);
                  pick(null);
                }}
              >
                {h ? <History /> : <Hourglass />}
                {h ? "Historie" : "K revizi"}
                <small>{h ? log.length : filtered.length}</small>
              </button>
            ))}
            {!history && (
              <button
                className="ordering"
                onClick={() => {
                  defer([]);
                  sort((order + 1) % 3);
                  pick(null);
                }}
                title="Změnit řazení"
              >
                <ArrowDownWideNarrow />
                {["Nejstarší", "Podle termínu", "Závazky"][order]}
              </button>
            )}
          </div>
          {filter !== null && (
            <button className="clearSegment" onClick={() => change(filter)}>
              {segments[filter].name}
              <X />
            </button>
          )}
          {rows.map((x) => (
            <button
              className="stale"
              key={x.id}
              aria-current={x === t ? "true" : undefined}
              onClick={() => choose(x)}
            >
              <span className={"badgeTile " + x.status}>
                {history ? <Check /> : <i className={"check s-" + x.status} />}
              </span>
              <span className="queueText">
                <span className="sr">{history ? "" : states[x.status]}</span>
                <b>{x.title}</b>
                <small>
                  {x.project} {history ? " · " + verdict(records[x.id]) : ""}
                </small>
              </span>
              {!history && (
                <span
                  title={"Bez aktivity " + x.age + " dní"}
                  className={"age " + (x.age >= 28 ? "old" : "")}
                >
                  <Clock3 />
                  {x.age} dní
                </span>
              )}
              <ChevronRight />
            </button>
          ))}
          {!rows.length && (
            <div className="doneCard">
              <CheckCheck />
              <h2>{history ? "Zatím bez rozhodnutí" : "Revize dokončena"}</h2>
              <p>
                {history
                  ? "Po prvním rozhodnutí ho tu můžeš vrátit."
                  : "V historii najdeš všechna rozhodnutí a můžeš je vrátit."}
              </p>
              <button className="primary" onClick={() => show(!history)}>
                {history ? "K revizi" : "Zobrazit historii"}
              </button>
              {!history && (
                <button className="endReport" onClick={() => setReport(true)}>
                  Zobrazit souhrn
                  <ArrowRight />
                </button>
              )}
            </div>
          )}
          <small className="demoLine">
            Historie a ponechané úkoly se pamatují 14 dní v tomto prohlížeči.
          </small>
        </div>
        {detail && !sheet && <div className="sideDecision">{detail}</div>}
      </div>
      <D.Root
        open={sheet && !!t}
        onOpenChange={(v) => {
          open(v);
          if (!v) walk(false);
        }}
      >
        <>
          <D.Overlay className="zr-overlay" />
          <D.Content className="reviewSheet" aria-describedby={undefined}>
            <div className="sheetBar">
              <D.Title>
                {walking
                  ? "K revizi · " + filtered.length
                  : history
                    ? "Historie"
                    : "Týdenní revize"}
              </D.Title>
              <D.Close aria-label="Zavřít">
                <X />
              </D.Close>
            </div>
            {walking && (
              <progress
                className="walkProgress"
                aria-label="Průběh revize"
                value={
                  all.filter(
                    (x) => filter === null || segments[filter].match(x),
                  ).length - filtered.length
                }
                max={
                  all.filter(
                    (x) => filter === null || segments[filter].match(x),
                  ).length
                }
              />
            )}
            {error && <p role="alert">{error}</p>}
            {detail}
          </D.Content>
        </>
      </D.Root>
    </fieldset>
  );
}
