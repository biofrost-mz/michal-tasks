import { openNativeDatePicker } from "../../utils/openNativeDatePicker.js";
import { useEffect, useRef, useState } from "react";
import {
  CalendarRange,
  List,
  Check,
  Scale,
  Clock,
  Plus,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  GripVertical,
  AlarmClock,
  CalendarClock,
  LockKeyhole,
  ChevronDown,
  X,
  Inbox,
  Sparkles,
  Undo2,
  ArrowRight,
  Folder,
} from "lucide-react";
import { DesignRoot } from "../../design/DesignRoot.jsx";
import { Select, Dialog } from "../../design/Controls.jsx";
import { STATUS_KEYS, STATUSES, PRIORITIES } from "../../constants.js";
import { formatDateKey } from "../../locale.js";
import { StatusGlyph } from "../../components/tasks/TaskDetailControls.jsx";
import { theme } from "../projects/projectTheme.js";
import { ProjectIcon, colors } from "../projects/ProjectArt.jsx";
import {
  seq,
  shift,
  fmt,
  time,
  available,
  load,
  suggest,
  balance,
  assign,
} from "./model.js";
import { Day, Balance } from "./Capacity.jsx";
import { drag } from "./drag.js";
import { usePlan } from "./usePlan.js";
import "./plan.css";
import PageLoading from "../../components/states/PageLoading.jsx";

const states = STATUS_KEYS.map((key) => STATUSES[key].label);
function getRange(key) {
  try {
    const n = Number(
      localStorage.getItem(key) || localStorage.getItem("mt3:timeline_days"),
    );
    if ([7, 14, 30].includes(n)) return n;
  } catch {
    /* optional preference */
  }
  return 7;
}
export default function WorkPlan({ app }) {
  return (
    <DesignRoot settings={app.uiSettings} className="zp-root">
      {app.loaded ? (
        <Calendar app={app} />
      ) : (
        <PageLoading label="Načítám úkoly…" />
      )}
    </DesignRoot>
  );
}
function Calendar({ app }) {
  const { plan, apply, ready, busy, error, reload, undo } = usePlan(app);
  const { capacity, exceptions } = plan;
  const can = app.canEditContent && ready;
  const key =
    "zt:plan-range:" + JSON.stringify([app.userId, app.activeWorkspaceId]);
  const [today, setToday] = useState(() => formatDateKey(new Date()));
  const [n, range] = useState(() => getRange(key)),
    [agenda, mode] = useState(app.isMobile),
    [modal, show] = useState(""),
    [edit, draft] = useState(null),
    [filterId, filter] = useState("all"),
    [hide, hideDone] = useState(false),
    [day, choose] = useState(today),
    [limitDraft, cap] = useState(capacity);
  const inbox = useRef(),
    board = useRef(),
    cleanup = useRef();
  const start = shift(today, app.timelineOffsetDays || 0),
    days = seq(start, n),
    last = days.at(-1);
  useEffect(() => {
    const timer = setInterval(() => setToday(formatDateKey(new Date())), 30000);
    return () => {
      clearInterval(timer);
      cleanup.current?.();
    };
  }, []);
  useEffect(() => {
    if (board.current) board.current.scrollLeft = 0;
  }, [start, n]);
  function span(value) {
    range(value);
    try {
      localStorage.setItem(key, String(value));
    } catch {
      /* optional */
    }
  }
  const catalog = [
    ...app.projects.filter((p) => p.status === "active"),
    { id: "inbox", name: "Bez projektu", color: "#82919c" },
  ];
  const projects = catalog.map((p) => p.name),
    hues = catalog.map((p) => p.color || colors[theme(p)]);
  const indexes = new Map(catalog.map((p, i) => [p.id, i]));
  const pid = indexes.get(filterId) ?? -1;
  const options = catalog.map((p) => ({ value: p.id, label: p.name }));
  function icon(p) {
    const entry = catalog[p];
    return (
      <span className="badge" style={{ "--h": hues[p] }}>
        {entry.id === "inbox" ? <Folder /> : <ProjectIcon project={entry} fallbackIndex={theme(entry)} size={16} />}
      </span>
    );
  }
  const tasks = app.tasks
    .filter(
      (t) =>
        (!t.workspaceId || t.workspaceId === app.activeWorkspaceId) &&
        indexes.has(t.projectId || "inbox") &&
        STATUS_KEYS.includes(t.status),
    )
    .map((t) => ({
      id: t.id,
      previous: t,
      title: t.title,
      priority: t.priority,
      p: indexes.get(t.projectId || "inbox"),
      date: plan.dates[t.id]?.date || "",
      locked: !!plan.dates[t.id]?.locked,
      due: t.dueDate || "",
      min: t.estimateMinutes || 0,
      s: STATUS_KEYS.indexOf(t.status),
    }));
  const visible = tasks.filter(
    (t) => (pid === -1 || t.p === pid) && (!hide || t.s !== 3),
  );
  const pending = visible.filter((t) => !t.date && t.s !== 3);
  const plans =
    modal === "plan"
      ? suggest(
          tasks.filter((t) => pid === -1 || t.p === pid || t.date),
          days,
          capacity,
          exceptions,
          today,
        )
      : [];
  const late = (t) => t.s !== 3 && t.due && t.due < today;
  const outside = visible.filter(
    (t) => late(t) && t.date && !days.includes(t.date),
  );
  const deadlines = visible
    .filter(
      (t) => t.due && t.due !== t.date && t.s !== 3 && days.includes(t.due),
    )
    .sort((a, b) => a.due.localeCompare(b.due));
  const limitFor = (d) => available(d, capacity, exceptions);
  const free = (d) => limitFor(d) - load(tasks, d);
  const openDay = (d) => {
    choose(d);
    show("day");
  };
  const close = () => show("");
  function settings() {
    cap(capacity);
    show("settings");
  }
  function saveDay(value, after) {
    const next = { ...exceptions };
    if (Object.keys(value).length) next[day] = value;
    else delete next[day];
    apply({ ...plan, exceptions: next }, after || close);
  }
  function commit(changes) {
    apply(assign(plan, changes), close);
  }
  function open(t) {
    if (!can) {
      app.setTaskDetail(t.id);
      return;
    }
    draft({
      ...t,
      projectId: catalog[t.p].id === "inbox" ? null : catalog[t.p].id,
    });
    show("task");
  }
  function add(date, p = pid < 0 ? catalog.length - 1 : pid) {
    open({ title: "", date, due: "", p, min: 45, s: 0 });
  }
  function begin(e, t) {
    if (!can || busy) return;
    cleanup.current?.();
    cleanup.current = drag(e, t, board, free, open, commit);
  }
  const feedback = error && (
    <div role="alert" className="warning">
      {error}
      <button
        onClick={() => {
          close();
          reload();
        }}
      >
        Načíst znovu
      </button>
    </div>
  );

  function task(t, wide = false) {
    return (
      <button
        key={t.id}
        className={
          "block " +
          (wide ? "wide " : "") +
          (late(t) ? "late " : "") +
          (t.s === 3 ? "done" : "")
        }
        style={{ "--h": hues[t.p] }}
        onClick={() => open(t)}
        onPointerDown={(e) => begin(e, t)}
        data-task-id={t.id}
        title={projects[t.p] + " · " + t.title + " · " + states[t.s]}
      >
        <span>
          <StatusGlyph status={STATUS_KEYS[t.s]} />
          <b>{t.title}</b>
        </span>
        <small>
          {late(t) ? <AlarmClock /> : <Clock />}
          {t.min ? time(t.min) : "Bez odhadu"}
          {t.locked && <LockKeyhole />}
          {wide && " · " + projects[t.p]}
          {late(t) && " · Po termínu"}
          {can && <GripVertical className="handle" />}
        </small>
      </button>
    );
  }
  function meter(d) {
    const used = load(tasks, d),
      left = free(d);
    return (
      <div className={"meter " + (left < 0 ? "red" : "")}>
        <div>
          <div
            style={{
              width: Math.min(100, (used / (limitFor(d) || 1)) * 100) + "%",
            }}
          />
        </div>
        {left < 0
          ? "+" + time(-left)
          : !limitFor(d)
            ? exceptions[d]?.block
              ? "Obsazeno"
              : "Volno"
            : used
              ? time(used)
              : "—"}
        {exceptions[d]?.block > 0 && (
          <small className="reservation" title={exceptions[d].reason}>
            {time(exceptions[d].block)} · {exceptions[d].reason || "Rezervace"}
          </small>
        )}
      </div>
    );
  }
  const count = tasks
      .filter((t) => days.includes(t.date))
      .reduce((a, t) => a + t.min, 0),
    limit = days.reduce((a, d) => a + limitFor(d), 0);
  const excess = days.filter((d) => free(d) < 0);
  const caption = {
    task: edit?.id == null ? "Nový úkol" : "Upravit úkol",
    settings: "Nastavení plánu",
    plan: "Rozvrhnout úkoly",
    capacity: "Vytížení dní",
    day: fmt(day, { weekday: "long", day: "numeric", month: "long" }),
    balance: "Vyrovnat plán",
  }[modal];
  if (!ready)
    return (
      <div className="zp-ui zp-wrap">
        {feedback || <PageLoading label="Načítám plán…" />}
      </div>
    );
  return (
    <div className="zp-ui">
      <div className="zp-wrap" aria-busy={busy}>
        <div className="heading">
          <h1>Plán</h1>
          <div className="seg">
            {["Časová osa", "Agenda"].map((s, j) => (
              <button
                key={s}
                aria-pressed={agenda === !!j}
                onClick={() => mode(!!j)}
              >
                {j ? <List /> : <CalendarRange />}
                {s}
              </button>
            ))}
          </div>
          <button
            aria-label="Nastavení plánu"
            className="round"
            onClick={settings}
          >
            <SlidersHorizontal />
          </button>
          {can && (
            <button
              className="primary create"
              aria-label="Nový úkol"
              onClick={() => add(start)}
            >
              <Plus />
              Nový úkol
            </button>
          )}
        </div>
        <div className="toolbar">
          <div className="arrows">
            <button
              aria-label="Zpět"
              onClick={() => app.setTimelineOffsetDays((v) => v - n)}
            >
              <ChevronLeft />
            </button>
            <button
              aria-label="Vpřed"
              onClick={() => app.setTimelineOffsetDays((v) => v + n)}
            >
              <ChevronRight />
            </button>
          </div>
          <h2>
            {fmt(start)} –{" "}
            {fmt(last, { day: "numeric", month: "long", year: "numeric" })}
          </h2>
          <button className="now" onClick={() => app.setTimelineOffsetDays(0)}>
            Dnes
          </button>
          <button
            aria-label="Vytížení dní"
            className="capacity"
            onClick={() => show("capacity")}
          >
            <span
              className="ring"
              style={{
                "--fill": Math.min(100, (count / (limit || 1)) * 100) + "%",
              }}
            />
            {time(count)} z {time(limit)}
            {excess.length > 0 && (
              <em>+{time(excess.reduce((a, d) => a - free(d), 0))}</em>
            )}
          </button>
          <div className="seg">
            {[7, 14, 30].map((k) => (
              <button key={k} aria-pressed={k === n} onClick={() => span(k)}>
                {k} dní
              </button>
            ))}
          </div>
        </div>
        {!modal && feedback}
        {pid >= 0 && (
          <button onClick={() => filter("all")}>
            {projects[pid]}
            <X />
          </button>
        )}
        {pending.length > 0 && !visible.some((t) => days.includes(t.date)) && (
          <div className="start-plan">
            <button onClick={() => inbox.current.focus()}>
              <Inbox />
              Bez plánu · {pending.length}
            </button>
            {can && (
              <button onClick={() => show("plan")}>
                <Sparkles />
                Navrhnout rozvrh
              </button>
            )}
          </div>
        )}
        {can && excess.length > 0 && (
          <div className="warning">
            <CalendarClock />
            <span>
              <b>
                {excess.length === 1
                  ? fmt(excess[0], {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                    })
                  : "Přetížené dny · " + excess.length}
              </b>{" "}
              · chybí {time(excess.reduce((s, d) => s - free(d), 0))}
            </span>
            <button onClick={() => show("balance")}>
              <Scale />
              Vyrovnat plán
            </button>
          </div>
        )}
        {agenda ? (
          <div className="agenda">
            {days.map((d) => (
              <section key={d} data-day={d}>
                <div className="daytitle">
                  <button className="daylink" onClick={() => openDay(d)}>
                    {d === today ? "Dnes" : fmt(d, { weekday: "long" })} ·{" "}
                    {fmt(d)}
                  </button>
                  {meter(d)}
                  <button
                    hidden={!can}
                    aria-label={"Přidat " + d}
                    onClick={() => add(d)}
                  >
                    <Plus />
                  </button>
                </div>
                {visible.filter((t) => t.date === d).map((t) => task(t, true))}
              </section>
            ))}
          </div>
        ) : (
          <div className="board" ref={board}>
            <div className="matrix" style={{ "--n": n }}>
              <button className="corner" onClick={settings}>
                Projekty
                <ChevronDown />
              </button>
              {days.map((d) => (
                <button
                  key={d}
                  className={
                    "day " +
                    (d === today ? "selected " : "") +
                    (!limitFor(d) ? "weekend" : "")
                  }
                  data-day={d}
                  aria-label={"Kapacita " + d}
                  onClick={() => openDay(d)}
                >
                  <span>
                    {d === today ? "Dnes" : fmt(d, { weekday: "short" })}
                    <b>{Number(d.slice(-2))}</b>
                  </span>
                  {meter(d)}
                </button>
              ))}
              {projects.map((name, p) =>
                pid !== -1 && pid !== p ? null : (
                  <div className="row" key={p}>
                    <button
                      className="project"
                      onClick={() => filter(pid === p ? "all" : catalog[p].id)}
                    >
                      {icon(p)}
                      <span>
                        {name}
                        <small>
                          {time(
                            visible
                              .filter((t) => t.p === p && days.includes(t.date))
                              .reduce((a, t) => a + t.min, 0),
                          )}
                        </small>
                      </span>
                    </button>
                    {days.map((d) => {
                      const list = visible.filter(
                        (t) => t.date === d && t.p === p,
                      );
                      return (
                        <div
                          key={d}
                          data-p={p}
                          data-day={d}
                          className={
                            "cell " +
                            (!limitFor(d) ? "weekend " : "") +
                            (d === today ? "selected" : "")
                          }
                        >
                          {list.map((t) => task(t))}
                          {can && !list.length && (
                            <button
                              aria-label={"Přidat · " + name + " · " + d}
                              onClick={() => add(d, p)}
                            >
                              <Plus />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ),
              )}
            </div>
          </div>
        )}
        {!!deadlines.length && (
          <section className="inbox deadlines">
            <h2>
              <CalendarClock /> Termíny mimo den práce
            </h2>
            <div className="tray">
              {deadlines.map((t) => (
                <button key={t.id} onClick={() => open(t)}>
                  <b>{fmt(t.due)}</b>
                  <span>{t.title}</span>
                </button>
              ))}
            </div>
          </section>
        )}
        {outside.length > 0 && (
          <section className="inbox">
            <h2 className="red">Po termínu mimo zobrazené období</h2>
            <div className="tray">{outside.map((t) => task(t, true))}</div>
          </section>
        )}
        <section ref={inbox} tabIndex={-1} className="inbox" data-day="">
          <div className="bar">
            <h2>
              <Inbox />
              Bez plánu <small>{pending.length}</small>
            </h2>
            <button
              hidden={!can}
              disabled={!pending.length}
              onClick={() => show("plan")}
            >
              <Sparkles />
              Rozvrhnout
            </button>
            <button
              hidden={!can}
              aria-label="Přidat bez plánu"
              onClick={() => add("")}
            >
              <Plus />
            </button>
          </div>
          <div className="tray">
            {pending.map((t) => task(t, true))}
            {!pending.length && <p>Všechny otevřené úkoly mají svůj den.</p>}
          </div>
        </section>
      </div>
      {undo && can && !modal && (
        <div className="zp-toast" role="status">
          Plán uložen
          <button
            disabled={busy}
            onClick={() => apply(undo, close, null, true)}
          >
            <Undo2 />
            Vrátit rozvržení
          </button>
        </div>
      )}
      <Dialog
        open={!!modal}
        title={caption || "Plán"}
        onClose={() => !busy && close()}
      >
        <div className="zp-ui zp-panel">
          {feedback}
          <fieldset disabled={busy}>
            {modal === "day" && !can && (
              <p>
                {time(load(tasks, day))} z {time(limitFor(day))} · Pouze pro
                čtení
              </p>
            )}{" "}
            {modal === "day" && can && (
              <Day
                date={day}
                {...{ exceptions, capacity, tasks }}
                save={saveDay}
                add={add}
              />
            )}
            {modal === "balance" && (
              <Balance
                moves={balance(tasks, days, capacity, exceptions, pid, today)}
                {...{ tasks, days, free, commit, openDay, projects }}
              />
            )}
            {modal === "task" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (
                    edit.title.trim() &&
                    indexes.has(edit.projectId || "inbox")
                  )
                    apply(plan, close, edit);
                }}
              >
                <label>
                  Název úkolu
                  <input
                    required

                    value={edit.title}
                    onChange={(e) => draft({ ...edit, title: e.target.value })}
                  />
                </label>
                <div className="pair">
                  <label>
                    Projekt
                    <Select
                      aria-label="Projekt"
                      value={edit.projectId || "inbox"}
                      options={options}
                      onChange={(v) =>
                        draft({ ...edit, projectId: v === "inbox" ? null : v })
                      }
                    />
                  </label>
                  <label>
                    Odhad v minutách
                    <input
                      type="number"
                      min="1"
                      max={Math.max(1440, edit.previous?.estimateMinutes || 0)}
                      value={edit.min || ""}
                      onChange={(e) => draft({ ...edit, min: e.target.value })}
                    />
                  </label>
                  {["date", "due"].map((k, i) => (
                    <label key={k}>
                      {i ? "Termín odevzdání" : "Den práce"}
                      <input
                        type="date"
                        onClick={openNativeDatePicker}
                        value={edit[k]}
                        onChange={(e) =>
                          draft({ ...edit, [k]: e.target.value })
                        }
                      />
                    </label>
                  ))}
                </div>
                <label>
                  Priorita
                  <Select
                    aria-label="Priorita"
                    value={edit.priority || "none"}
                    onChange={(v) =>
                      draft({ ...edit, priority: v === "none" ? null : v })
                    }
                    options={[
                      { value: "none", label: "Bez priority" },
                      ...Object.entries(PRIORITIES).map(([value, v]) => ({
                        value,
                        label: v.label,
                      })),
                    ]}
                  />
                </label>
                <div className="seg">
                  {states.map((s, i) => (
                    <button
                      type="button"
                      aria-pressed={edit.s === i}
                      key={i}
                      onClick={() => draft({ ...edit, s: i })}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                {edit.date && (
                  <button
                    type="button"
                    className="pin"
                    aria-pressed={!!edit.locked}
                    onClick={() => draft({ ...edit, locked: !edit.locked })}
                  >
                    <LockKeyhole />
                    {edit.locked
                      ? "Den je zamčený"
                      : "Zamknout den pro automatické přesuny"}
                  </button>
                )}
                {edit.date && edit.due && edit.date > edit.due && (
                  <p className="red">Práce vychází až po termínu odevzdání.</p>
                )}
                {edit.date &&
                  free(edit.date) +
                    load(
                      tasks.filter((t) => t.id === edit.id),
                      edit.date,
                    ) <
                    +edit.min && (
                    <p className="red">
                      Na tento den nemáš dost volné kapacity.
                    </p>
                  )}
                {edit.id && (
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      app.setTaskDetail(edit.id);
                    }}
                  >
                    Otevřít celý detail <ArrowRight />
                  </button>
                )}
                <div className="bar">
                  {edit.date && (
                    <button
                      type="button"
                      onClick={() => draft({ ...edit, date: "" })}
                    >
                      Bez plánu
                    </button>
                  )}
                  <button
                    className="primary"
                    disabled={
                      !edit.title.trim() ||
                      !indexes.has(edit.projectId || "inbox")
                    }
                  >
                    Uložit
                  </button>
                </div>
              </form>
            )}
            {modal === "settings" && (
              <>
                <label>
                  Denní kapacita · {time(limitDraft)}
                  <input
                    type="range"
                    min="60"
                    max="600"
                    step="30"
                    value={limitDraft}
                    disabled={!can}
                    onChange={(e) => cap(+e.target.value)}
                  />
                </label>
                <p>
                  Víkendy jsou ve výchozím nastavení volné. Kapacita zahrnuje
                  všechny aktivní projekty i při filtrování. Úkoly bez odhadu
                  nezabírají čas. Dokončené úkoly se započítávají do vytížení.
                </p>
                <label>
                  Projekt
                  <Select
                    aria-label="Filtrovat projekt"
                    value={pid < 0 ? "all" : filterId}
                    onChange={filter}
                    options={[
                      { value: "all", label: "Všechny projekty" },
                      ...options,
                    ]}
                  />
                </label>
                <button aria-pressed={hide} onClick={() => hideDone(!hide)}>
                  {hide && <Check />}Skrýt dokončené
                </button>
                <button
                  className="primary"
                  onClick={() =>
                    limitDraft === capacity || !can
                      ? close()
                      : apply({ ...plan, capacity: limitDraft }, close)
                  }
                >
                  Hotovo
                </button>
              </>
            )}
            {modal === "capacity" && (
              <>
                <p>Vyber den a uprav pracovní dobu nebo rezervuj čas.</p>
                {days.map((d) => (
                  <button className="usage" key={d} onClick={() => openDay(d)}>
                    {fmt(d)}
                    {meter(d)}
                    <b className={free(d) < 0 ? "red" : ""}>
                      {free(d) < 0 ? "Navíc " : "Zbývá "}
                      {time(Math.abs(free(d)))}
                    </b>
                  </button>
                ))}
              </>
            )}
            {modal === "plan" && (
              <>
                <p>
                  Nejdřív úkoly s nejbližším termínem. Plánuji pouze úkoly To do
                  ve dnech s volnou kapacitou.
                </p>
                {pending.map((t) => {
                  const target = plans.find((x) => x.id === t.id);
                  return (
                    <button
                      className="usage"
                      key={t.id}
                      onClick={() => open(t)}
                    >
                      {t.title}
                      <ArrowRight />
                      <b>
                        {target
                          ? fmt(target.date)
                          : late(t)
                            ? "Po termínu"
                            : t.s !== 0
                              ? "Jiný stav"
                              : !t.min
                                ? "Doplnit odhad"
                                : "Bez místa"}
                      </b>
                    </button>
                  );
                })}
                <button
                  className="primary"
                  disabled={!plans.length}
                  onClick={() => commit(plans)}
                >
                  Použít návrh · {plans.length}
                </button>
              </>
            )}
          </fieldset>
        </div>
      </Dialog>
    </div>
  );
}
