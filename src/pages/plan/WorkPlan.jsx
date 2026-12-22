import { useEffect, useRef, useState } from "react";
import {
  CalendarDays,
  CalendarRange,
  CalendarClock,
  CalendarPlus,
  List,
  ListChecks,
  Check,
  CheckCircle2,
  Scale,
  Clock,
  Plus,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  SlidersHorizontal,
  GripVertical,
  LockKeyhole,
  X,
  Inbox,
  Sparkles,
  Undo2,
  ArrowRight,
  Folder,
  Layers,
  Search,
  ListFilter,
  AlertTriangle,
  ChartNoAxesCombined,
  Flag,
  ArrowDownUp,
  Pencil,
} from "lucide-react";
import { DesignRoot } from "../../design/DesignRoot.jsx";
import { Select, Dialog } from "../../design/Controls.jsx";
import { STATUS_KEYS, STATUSES, PRIORITIES } from "../../constants.js";
import { formatDateKey } from "../../locale.js";
import { openNativeDatePicker } from "../../utils/openNativeDatePicker.js";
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
  priorityRank,
  plural,
  tasksCount,
} from "./model.js";
import { Day, Balance } from "./Capacity.jsx";
import { drag } from "./drag.js";
import { usePlan } from "./usePlan.js";
import PageLoading from "../../components/states/PageLoading.jsx";
import "./plan.css";
import "./plan-v2.css";

const states = STATUS_KEYS.map((key) => STATUSES[key].label);
const norm = (value) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const longDay = (d) =>
  fmt(d, { weekday: "long", day: "numeric", month: "long" });
const sortTasks = (a, b) =>
  (a.due || "z").localeCompare(b.due || "z") ||
  priorityRank(a) - priorityRank(b) ||
  a.title.localeCompare(b.title, "cs");
const priorityOptions = [
  { value: "none", label: "Bez priority" },
  ...Object.entries(PRIORITIES).map(([value, p]) => ({
    value,
    label: p.label,
    dot: p.color,
  })),
];
const stateOptions = STATUS_KEYS.map((value) => ({
  value,
  label: STATUSES[value].label,
  icon: <StatusGlyph status={value} size={16} />,
}));
function initialRange(key) {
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
function Seg({ options, value, onChange, className = "" }) {
  return (
    <div className={"seg " + className}>
      {options.map(([id, label, Icon]) => (
        <button
          type="button"
          key={id}
          aria-pressed={id === value}
          onClick={() => onChange(id)}
        >
          {Icon && <Icon />}
          {label}
        </button>
      ))}
    </div>
  );
}
function IconButton({
  icon: _Icon,
  label,
  onClick,
  className = "",
  disabled = false,
}) {
  return (
    <button
      type="button"
      className={"pv-icon " + className}
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      <_Icon />
    </button>
  );
}
function EstimateFields({ value, onChange }) {
  return (
    <div className="pv-field-group">
      <label>Odhad práce</label>
      <div className="pv-options">
        {[15, 30, 45, 60, 90, 120].map((m) => (
          <button
            type="button"
            key={m}
            aria-pressed={Number(value) === m}
            onClick={() => onChange(m)}
          >
            {time(m)}
          </button>
        ))}
      </div>
      <label>
        Vlastní odhad (min)
        <input
          type="number"
          min="0"
          max={Math.max(1440, Number(value) || 0)}
          step="5"
          placeholder="Bez odhadu"
          value={value || ""}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    </div>
  );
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
  const { plan, apply, ready, busy, error, reload, undo, estimate } =
    usePlan(app);
  const { capacity, exceptions, weekdays } = plan;
  const can = app.canEditContent && ready;
  const mobile = app.isMobile;
  const key =
    "zt:plan-range:" + JSON.stringify([app.userId, app.activeWorkspaceId]);
  const [today, setToday] = useState(() => formatDateKey(new Date()));
  const [n, setRange] = useState(() => initialRange(key));
  const [view, setView] = useState("week");
  const [tab, setTab] = useState("plan");
  const [mobileView, setMobileView] = useState("day");
  const [expanded, setExpanded] = useState(false);
  const [selectedDay, setSelectedDay] = useState(today);
  const [completed, setCompleted] = useState({});
  const [modal, show] = useState("");
  const [edit, setEdit] = useState(null);
  const [dialogDay, setDialogDay] = useState(today);
  const [filters, setFilters] = useState({
    project: "all",
    status: "all",
    priority: "all",
    hide: false,
    empty: false,
  });
  const [filterDraft, setFilterDraft] = useState(filters);
  const [query, setQuery] = useState("");
  const [backlogMode, setBacklogMode] = useState("all");
  const [group, setGroup] = useState("due");
  const [selection, setSelection] = useState([]);
  const [pickIds, setPickIds] = useState([]);
  const [pickQuery, setPickQuery] = useState("");
  const [fitOnly, setFitOnly] = useState(true);
  const [estimateValue, setEstimateValue] = useState(30);
  const [settingsDraft, setSettingsDraft] = useState(null);
  const [proposalOff, setProposalOff] = useState([]);
  const board = useRef(),
    inbox = useRef(),
    cleanup = useRef();
  const start = shift(today, app.timelineOffsetDays || 0),
    days = seq(start, n),
    last = days.at(-1);
  const day = days.includes(selectedDay) ? selectedDay : start;
  useEffect(() => {
    const timer = setInterval(() => setToday(formatDateKey(new Date())), 30000);
    return () => {
      clearInterval(timer);
      cleanup.current?.();
    };
  }, []);
  useEffect(() => {
    if (board.current) board.current.scrollLeft = 0;
  }, [start, n, view]);
  function span(value) {
    setRange(value);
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
  const indexes = new Map(catalog.map((p, i) => [p.id, i]));
  const projects = catalog.map((p) => p.name);
  const hues = catalog.map((p) => p.color || colors[theme(p)]);
  function icon(p) {
    const entry = catalog[p];
    return (
      <span className="badge" style={{ "--h": hues[p] }}>
        {entry.id === "inbox" ? (
          <Folder />
        ) : (
          <ProjectIcon project={entry} fallbackIndex={theme(entry)} size={16} />
        )}
      </span>
    );
  }
  const options = catalog.map((p, i) => ({
    value: p.id,
    label: p.name,
    icon: icon(i),
  }));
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
  const pid = indexes.get(filters.project) ?? -1;
  const late = (t) => t.s !== 3 && t.due && t.due < today;
  const visible = tasks.filter(
    (t) =>
      (pid === -1 || t.p === pid) &&
      (filters.status === "all" || STATUS_KEYS[t.s] === filters.status) &&
      (filters.priority === "all" ||
        (t.priority || "none") === filters.priority) &&
      (!filters.hide || t.s !== 3),
  );
  const allPending = tasks.filter((t) => !t.date && t.s !== 3);
  const pending = visible.filter((t) => !t.date && t.s !== 3);
  const matches = (t, q) =>
    norm(t.title + " " + projects[t.p]).includes(norm(q.trim()));
  const backlog = pending
    .filter(
      (t) =>
        matches(t, query) &&
        (backlogMode === "all" ||
          (backlogMode === "missing" && !t.min) ||
          (backlogMode === "due" && t.due) ||
          (backlogMode === "overdue" && late(t))),
    )
    .sort(sortTasks);
  const selected = allPending.filter((t) => selection.includes(t.id));
  const picked = allPending.filter((t) => pickIds.includes(t.id) && !t.locked);
  const limitFor = (d) => available(d, capacity, exceptions, weekdays);
  const free = (d) => (d ? limitFor(d) - load(tasks, d) : 0);
  const pickCandidates = pending
    .filter(
      (t) =>
        !t.locked &&
        matches(t, pickQuery) &&
        (!fitOnly ||
          (t.min > 0 &&
            t.min <= free(dialogDay) &&
            t.s !== 2 &&
            (!t.due || dialogDay <= t.due))),
    )
    .sort(sortTasks);
  const outside = visible.filter(
    (t) => late(t) && t.date && !days.includes(t.date),
  );
  const dueFor = (d) =>
    visible
      .filter((t) => t.due === d && t.date !== d && t.s !== 3)
      .sort(sortTasks);
  const count = days.reduce((a, d) => a + load(tasks, d), 0),
    limit = days.reduce((a, d) => a + limitFor(d), 0);
  const excess = days.filter((d) => free(d) < 0);
  const missing = allPending.filter((t) => !t.min).length,
    overdue = allPending.filter(late).length;
  const activeFilters =
    filters.project !== "all" ||
    filters.status !== "all" ||
    filters.priority !== "all" ||
    filters.hide;
  const close = () => show("");
  const openDay = (d) => {
    setDialogDay(d);
    show("day");
  };
  const openFill = (d) => {
    setDialogDay(d);
    setPickIds([]);
    setPickQuery("");
    setFitOnly(true);
    show("fill");
  };
  const settings = () => {
    setSettingsDraft({
      capacity,
      weekdays: [...weekdays],
      hide: filters.hide,
      empty: filters.empty,
    });
    show("settings");
  };
  const openFilter = () => {
    setFilterDraft({ ...filters });
    show("filter");
  };
  const openProposal = (kind) => {
    setProposalOff([]);
    show(kind);
  };
  const focusBacklog = (mode = "all") => {
    setBacklogMode(mode);
    setTab("backlog");
    if (!mobile) inbox.current?.scrollIntoView({ block: "nearest" });
  };
  function saveDay(value, after) {
    const next = { ...exceptions };
    if (Object.keys(value).length) next[dialogDay] = value;
    else delete next[dialogDay];
    apply({ ...plan, exceptions: next }, after || close);
  }
  function commit(changes, after = close) {
    apply(assign(plan, changes), after);
  }
  function open(t, kind = "task") {
    if (!can) {
      if (t.id) app.setTaskDetail(t.id);
      return;
    }
    setEdit({
      ...t,
      projectId: catalog[t.p].id === "inbox" ? null : catalog[t.p].id,
    });
    show(kind);
  }
  function add(date, p = pid < 0 ? catalog.length - 1 : pid) {
    open({
      title: "",
      date,
      due: "",
      p,
      min: 0,
      s: 0,
      priority: null,
      locked: false,
    });
  }
  function begin(e, t) {
    if (
      !can ||
      busy ||
      t.locked ||
      e.target.closest(".pv-status,.pv-select") ||
      (mobile && e.target.closest(".pv-move"))
    )
      return;
    cleanup.current?.();
    cleanup.current = drag(
      e,
      t,
      board,
      free,
      (value) => open(value, "schedule"),
      commit,
    );
  }
  function toggleSelection(id) {
    setSelection((ids) =>
      ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id],
    );
  }
  function editEstimate(list) {
    if (!list.length) {
      focusBacklog("missing");
      return;
    }
    setPickIds(list.map((t) => t.id));
    setEstimateValue(list.length === 1 ? list[0].min : 30);
    show("estimate");
  }
  function dueLabel(t) {
    return !t.due
      ? "Bez termínu"
      : late(t)
        ? "Po termínu · " + fmt(t.due)
        : t.due === today
          ? "Termín dnes"
          : "Termín " + fmt(t.due);
  }
  function meter(d) {
    const used = load(tasks, d),
      cap = limitFor(d);
    return (
      <div className={"meter " + (free(d) < 0 ? "red" : "")}>
        <div>
          <div
            style={{
              width:
                Math.min(100, cap ? (used / cap) * 100 : used ? 100 : 0) + "%",
            }}
          />
        </div>
        <span className="pv-meter-label">
          <span>
            {free(d) < 0
              ? "+" + time(-free(d))
              : cap
                ? used
                  ? time(used)
                  : "Volno"
                : exceptions[d]?.block
                  ? "Obsazeno"
                  : "Volno"}
          </span>
          {cap > 0 && <span>{time(cap)}</span>}
        </span>
        {exceptions[d]?.block > 0 && (
          <small className="reservation" title={exceptions[d].reason}>
            {time(exceptions[d].block)} · {exceptions[d].reason || "Rezervace"}
          </small>
        )}
      </div>
    );
  }
  function statusButton(t) {
    return (
      <button
        type="button"
        className="pv-status"
        aria-label={"Stav · " + t.title + " · " + states[t.s]}
        disabled={!can || busy}
        onClick={() => {
          setEdit(t);
          show("status");
        }}
      >
        <StatusGlyph status={STATUS_KEYS[t.s]} size={17} />
      </button>
    );
  }
  function task(t, wide = false) {
    return (
      <article
        key={t.id}
        className={
          "block pv-card " +
          (wide ? "wide " : "") +
          (late(t) ? "late " : "") +
          (t.s === 3 ? "done" : "")
        }
        style={{ "--h": hues[t.p] }}
        onPointerDown={(e) => begin(e, t)}
        data-task-id={t.id}
      >
        <div className="pv-card-title">
          {statusButton(t)}
          <button className="pv-title" onClick={() => open(t)} title={t.title}>
            {t.title}
          </button>
        </div>
        {!wide && (
          <div className="pv-project-label">
            <i style={{ background: hues[t.p] }} />
            {projects[t.p]}
          </div>
        )}
        <div className="pv-card-meta">
          <span>
            <Clock />
            {t.min ? time(t.min) : "Bez odhadu"}
            {wide && " · " + projects[t.p]}
          </span>
          {t.locked ? (
            <LockKeyhole />
          ) : (
            can && (
              <IconButton
                className="pv-move handle"
                icon={mobile ? CalendarPlus : GripVertical}
                label={"Přesunout " + t.title}
                onClick={() => open({ ...t, date: t.date || day }, "schedule")}
              />
            )
          )}
        </div>
        {(late(t) || (t.due && t.date > t.due)) && (
          <div className="pv-due">
            <CalendarClock />
            {dueLabel(t)}
          </div>
        )}
      </article>
    );
  }
  function deadlineButton(d) {
    const list = dueFor(d);
    return (
      list.length > 0 && (
        <button
          className="pv-deadline"
          onClick={() => {
            setDialogDay(d);
            show("deadlines");
          }}
          aria-label={"Termíny závazků · " + longDay(d) + " · " + list.length}
        >
          <Flag />
          <span>
            {plural(list.length, "termín", "termíny", "termínů")}
          </span>
          <ChevronRight />
        </button>
      )
    );
  }
  function dayHeader(d) {
    return (
      <button
        key={d}
        className={"pv-day-head " + (d === today ? "today" : "")}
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
    );
  }
  function addDay(d, p) {
    return (
      can && (
        <button className="pv-add" disabled={busy} onClick={() => add(d, p)}>
          <Plus /> Přidat
        </button>
      )
    );
  }
  function weekBoard() {
    const compact = (d) => !limitFor(d) && !visible.some((t) => t.date === d);
    return (
      <div
        className="pv-week"
        style={{
          gridTemplateColumns: days
            .map((d) => (compact(d) ? "70px" : "minmax(122px,1fr)"))
            .join(" "),
          minWidth: days.reduce((a, d) => a + (compact(d) ? 70 : 122), 0),
        }}
      >
        {days.map((d) => (
          <section
            key={d}
            className={
              "pv-day-column " +
              (d === today ? "today-column " : "") +
              (compact(d) ? "compact " : "") +
              (!limitFor(d) ? "weekend" : "")
            }
            data-day={d}
          >
            {dayHeader(d)}
            <div className="pv-day-list">
              {visible.filter((t) => t.date === d).map((t) => task(t))}
              {deadlineButton(d)}
              {!visible.some((t) => t.date === d) && !dueFor(d).length && (
                <p className="pv-empty-day">
                  {limitFor(d) ? "Bez úkolů" : "Volno"}
                </p>
              )}
              {addDay(d)}
            </div>
          </section>
        ))}
      </div>
    );
  }
  function projectBoard() {
    const list = catalog
      .map((_, p) => p)
      .filter(
        (p) =>
          (pid === -1 || p === pid) &&
          (filters.empty ||
            visible.some((t) => t.p === p && days.includes(t.date))),
      );
    return (
      <>
        <div className="matrix" style={{ "--n": n }}>
          <span className="corner">Projekt</span>
          {days.map(dayHeader)}
          {list.map((p) => (
            <div className="row" key={p}>
              <button
                className="project"
                onClick={() =>
                  setFilters({
                    ...filters,
                    project: pid === p ? "all" : catalog[p].id,
                  })
                }
              >
                {icon(p)}
                <span>
                  {projects[p]}
                  <small>
                    {time(
                      tasks
                        .filter((t) => t.p === p && days.includes(t.date))
                        .reduce((a, t) => a + t.min, 0),
                    )}
                  </small>
                </span>
              </button>
              {days.map((d) => (
                <div
                  key={d}
                  className={"cell " + (!limitFor(d) ? "weekend" : "")}
                  data-p={p}
                  data-day={d}
                >
                  {visible
                    .filter((t) => t.p === p && t.date === d)
                    .map((t) => task(t))}
                  {!visible.some((t) => t.p === p && t.date === d) &&
                    addDay(d, p)}
                </div>
              ))}
            </div>
          ))}
        </div>
        {!list.length && (
          <p className="pv-empty">
            Žádné naplánované projekty. Zobraz prázdné projekty nebo úkoly ze
            zásobníku.
          </p>
        )}
      </>
    );
  }
  function dayFocus(d, list) {
    const done = list.filter((t) => t.s === 3).length;
    return (
      <div className="pv-day-focus">
        <div className="pv-three">
          <div>
            <small>{free(d) < 0 ? "Nad kapacitou" : "Volná kapacita"}</small>
            <strong className={free(d) < 0 ? "red" : ""}>
              {time(Math.abs(free(d)))}
            </strong>
          </div>
          <div>
            <small>Hotovo</small>
            <strong>
              {done}
              <small> / {list.length}</small>
            </strong>
          </div>
          <div>
            <small>Bez odhadu</small>
            <strong>{list.filter((t) => t.s !== 3 && !t.min).length}</strong>
          </div>
        </div>
        <div className="pv-actions">
          {can && (
            <button
              className="pv-secondary"
              disabled={busy}
              onClick={() => openFill(d)}
            >
              <Inbox /> Přidat ze zásobníku
            </button>
          )}
          <IconButton
            icon={SlidersHorizontal}
            label="Upravit kapacitu dne"
            onClick={() => openDay(d)}
          />
        </div>
      </div>
    );
  }
  function agendaBoard(single) {
    return (
      <div className="agenda">
        {(single ? [day] : days).map((d) => {
          const list = visible.filter((t) => t.date === d),
            done = list.filter((t) => t.s === 3);
          return (
            <section key={d} data-day={d}>
              <div className="daytitle">
                <button className="daylink" onClick={() => openDay(d)}>
                  <span>
                    {d === today ? "Dnes · " : ""}
                    {longDay(d)}
                    <small>{list.length ? tasksCount(list.length) : "Bez úkolů"}</small>
                  </span>
                </button>
                {!single && meter(d)}
                {can && (
                  <IconButton
                    icon={Plus}
                    label={"Přidat " + d}
                    onClick={() => add(d)}
                  />
                )}
              </div>
              {single &&
                dayFocus(
                  d,
                  tasks.filter((t) => t.date === d),
                )}
              {(single ? list.filter((t) => t.s !== 3) : list).map((t) =>
                task(t, true),
              )}
              {single && done.length > 0 && (
                <>
                  <button
                    className="pv-completed"
                    aria-expanded={!!completed[d]}
                    onClick={() =>
                      setCompleted({ ...completed, [d]: !completed[d] })
                    }
                  >
                    <CheckCircle2 /> Hotovo · {done.length}
                    {completed[d] ? <ChevronUp /> : <ChevronDown />}
                  </button>
                  {completed[d] && done.map((t) => task(t, true))}
                </>
              )}
              {deadlineButton(d)}
              {!list.length && !dueFor(d).length && (
                <p className="pv-empty-day">
                  {limitFor(d) ? "Zatím není nic naplánováno." : "Volný den"}
                </p>
              )}
              {!single && addDay(d)}
            </section>
          );
        })}
      </div>
    );
  }
  function dayStrip() {
    return (
      <div className="pv-day-strip" style={{ "--n": n }}>
        {days.map((d) => (
          <button
            key={d}
            aria-pressed={d === day}
            aria-label={longDay(d)}
            onClick={() => setSelectedDay(d)}
          >
            <span>{d === today ? "Dnes" : fmt(d, { weekday: "short" })}</span>
            <b>{Number(d.slice(-2))}</b>
            <span className={"pv-mini-meter " + (free(d) < 0 ? "over" : "")}>
              <i
                style={{
                  width:
                    Math.min(
                      100,
                      limitFor(d)
                        ? (load(tasks, d) / limitFor(d)) * 100
                        : load(tasks, d)
                          ? 100
                          : 0,
                    ) + "%",
                }}
              />
            </span>
          </button>
        ))}
      </div>
    );
  }
  const groupKey = (t) =>
    group === "project"
      ? String(t.p)
      : late(t)
        ? "overdue"
        : t.due === today
          ? "today"
          : t.due
            ? "due"
            : "none";
  const groups = new Map();
  for (const t of backlog) {
    const k = groupKey(t);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(t);
  }
  function backlogRow(t) {
    const checked = selection.includes(t.id);
    return (
      <article
        key={t.id}
        className={"pv-backlog-row " + (checked ? "picked" : "")}
        data-task-id={t.id}
        onPointerDown={(e) => begin(e, t)}
      >
        {can && (
          <button
            type="button"
            role="checkbox"
            className="pv-select"
            aria-checked={checked}
            aria-label={"Vybrat " + t.title}
            onClick={() => toggleSelection(t.id)}
          >
            {checked && <Check />}
          </button>
        )}
        <div className="pv-row-content">
          <div className="pv-card-title">
            {statusButton(t)}
            <button className="pv-title" onClick={() => open(t)}>
              {t.title}
            </button>
          </div>
          <div className="pv-row-meta">
            <span className="pv-project-label">
              <i style={{ background: hues[t.p] }} />
              {projects[t.p]}
            </span>
            <button
              className={"pv-estimate " + (!t.min ? "missing" : "")}
              disabled={!can}
              onClick={() => editEstimate([t])}
            >
              {t.min ? time(t.min) : "Odhad +"}
            </button>
            {t.due && (
              <span className={late(t) ? "red" : ""}>
                <CalendarDays />
                {late(t) ? "Po termínu" : t.due === today ? "Dnes" : fmt(t.due)}
              </span>
            )}
          </div>
        </div>
        {can && (
          <IconButton
            className="pv-move"
            icon={CalendarPlus}
            label={"Naplánovat " + t.title}
            onClick={() => open({ ...t, date: day }, "schedule")}
          />
        )}
      </article>
    );
  }
  function backlogPanel() {
    return (
      <section
        ref={inbox}
        className="pv-backlog"
        data-day=""
        aria-label="Zásobník úkolů"
      >
        <div className="pv-panel-head">
          <Inbox />
          <h2>
            Bez plánu <small>{allPending.length}</small>
          </h2>
          {can && (
            <IconButton
              icon={Plus}
              label="Přidat bez plánu"
              onClick={() => add("")}
            />
          )}
        </div>
        {can && (
          <div className="pv-backlog-actions">
            <button className="pv-soft" onClick={() => openProposal("plan")}>
              <Sparkles /> Navrhnout rozvrh
            </button>
            <button
              className="pv-secondary"
              onClick={() => editEstimate(selected)}
            >
              <Clock /> Odhady
            </button>
          </div>
        )}
        <div className="pv-backlog-filter">
          <label className="pv-search">
            <Search />
            <input
              placeholder="Hledat úkol nebo projekt…"
              aria-label="Hledat v zásobníku"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <IconButton
                icon={X}
                label="Vymazat hledání"
                onClick={() => setQuery("")}
              />
            )}
          </label>
          <Seg
            options={[
              ["all", "Vše"],
              ["missing", "Bez odhadu"],
              ["due", "S termínem"],
            ]}
            value={backlogMode === "overdue" ? "due" : backlogMode}
            onChange={setBacklogMode}
          />
          {backlogMode === "overdue" && (
            <button className="pv-chip" onClick={() => setBacklogMode("all")}>
              Po termínu <X />
            </button>
          )}
          <div className="pv-group-line">
            {can && (
              <button
                onClick={() =>
                  setSelection([
                    ...new Set([...selection, ...backlog.map((t) => t.id)]),
                  ])
                }
              >
                <ListChecks /> Vybrat vše · {backlog.length}
              </button>
            )}
            <button
              onClick={() => setGroup(group === "due" ? "project" : "due")}
            >
              <ArrowDownUp /> {group === "due" ? "Termín" : "Projekt"}{" "}
              <ChevronDown />
            </button>
          </div>
        </div>
        <div className="pv-backlog-list">
          {[...groups].map(([k, list]) => (
            <div key={k}>
              <div
                className={"pv-group-title " + (k === "overdue" ? "red" : "")}
              >
                {group === "project"
                  ? projects[Number(k)]
                  : {
                      overdue: "Po termínu",
                      today: "Dnes",
                      due: "S termínem",
                      none: "Bez termínu",
                    }[k]}{" "}
                <small>{list.length}</small>
              </div>
              {list.map(backlogRow)}
            </div>
          ))}
          {!backlog.length && (
            <p className="pv-empty">Žádné odpovídající úkoly.</p>
          )}
        </div>
        {can && selected.length > 0 && (
          <div className="pv-batch">
            <b>
              Vybráno {selected.length}
              {selected.some((t) => !backlog.includes(t)) && (
                <small>
                  {" "}
                  ({selected.filter((t) => !backlog.includes(t)).length} mimo
                  filtr)
                </small>
              )}
            </b>
            <button
              className="pv-secondary"
              onClick={() => editEstimate(selected)}
            >
              <Clock /> Odhad
            </button>
            <button
              className="primary"
              onClick={() => {
                setPickIds(selected.map((t) => t.id));
                setDialogDay(day);
                show("batch");
              }}
            >
              <CalendarPlus /> Plánovat
            </button>
            <IconButton
              icon={X}
              label="Zrušit výběr"
              onClick={() => setSelection([])}
            />
          </div>
        )}
      </section>
    );
  }
  const plans =
    modal === "plan"
      ? suggest(
          tasks.filter((t) => t.date || pending.includes(t)),
          days,
          capacity,
          exceptions,
          today,
          weekdays,
        )
      : [];
  const proposals = plans.filter((t) => !proposalOff.includes(t.id));
  const moves =
    modal === "balance"
      ? balance(tasks, days, capacity, exceptions, pid, today, weekdays)
      : [];
  const warnings = (date, list) => {
    const total = list.reduce((a, t) => a + Number(t.min || 0), 0),
      already = list
        .filter((t) => taskDate(t.id) === date)
        .reduce((a, t) => a + (tasks.find((x) => x.id === t.id)?.min || 0), 0);
    return (
      date && (
        <>
          {list.some((t) => t.due && date > t.due) && (
            <p className="pv-notice">
              <AlertTriangle /> Den práce leží po termínu závazku. Termín
              zůstane beze změny.
            </p>
          )}
          {total + load(tasks, date) - already > limitFor(date) && (
            <p className="pv-notice">
              <AlertTriangle /> Překročení kapacity o{" "}
              {time(total + load(tasks, date) - already - limitFor(date))}.
            </p>
          )}
          {list.some((t) => !Number(t.min)) && (
            <p className="pv-notice">
              <AlertTriangle /> Úkol bez odhadu se nezapočte do kapacity.
            </p>
          )}
          {list.some((t) => t.s === 2) && (
            <p className="pv-notice">
              <AlertTriangle /> Některé úkoly čekají na další krok.
            </p>
          )}
        </>
      )
    );
  };
  const taskDate = (id) => tasks.find((t) => t.id === id)?.date;
  function dayChoices(value, onChange, allowEmpty = true) {
    return (
      <>
        <div className="pv-options days">
          {days.slice(0, 7).map((d) => (
            <button
              key={d}
              aria-pressed={value === d}
              type="button"
              onClick={() => onChange(d)}
            >
              {d === today ? "Dnes" : fmt(d, { weekday: "short" })}{" "}
              {Number(d.slice(-2))}.
              <small>{time(Math.max(0, free(d)))} volno</small>
            </button>
          ))}
          {allowEmpty && (
            <button
              type="button"
              className="pv-unplanned"
              aria-pressed={!value}
              onClick={() => onChange("")}
            >
              Bez plánu
            </button>
          )}
        </div>
        <label>
          Jiný den práce
          <input
            type="date"
            onClick={openNativeDatePicker}
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        </label>
      </>
    );
  }
  function context(t) {
    return (
      <div className="pv-context">
        <strong>
          <StatusGlyph status={STATUS_KEYS[t.s]} />
          {t.title}
        </strong>
        <div>
          {icon(t.p)} {projects[t.p]} <CalendarClock /> {dueLabel(t)} <Clock />{" "}
          {t.min ? time(t.min) : "Bez odhadu"}
        </div>
      </div>
    );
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
  const caption = {
    task: edit?.id ? "Upravit úkol" : "Nový úkol",
    schedule: "Naplánovat úkol",
    status: "Změnit stav",
    settings: "Nastavení plánu",
    filter: "Filtry plánu",
    plan: "Navrhnout rozvrh",
    capacity: "Vytížení dní",
    day: dialogDay ? longDay(dialogDay) : "Kapacita dne",
    balance: "Vyrovnat plán",
    deadlines: "Termíny závazků",
    fill: "Doplnit den",
    outside: "Po termínu mimo období",
    estimate: "Odhad práce",
    batch: "Naplánovat vybrané úkoly",
  }[modal];
  const ModalIcon =
    {
      task: edit?.id ? Pencil : Plus,
      schedule: CalendarPlus,
      status: ListChecks,
      settings: SlidersHorizontal,
      filter: ListFilter,
      plan: Sparkles,
      capacity: ChartNoAxesCombined,
      day: CalendarDays,
      balance: Scale,
      deadlines: Flag,
      outside: CalendarClock,
      fill: Inbox,
      estimate: Clock,
      batch: CalendarPlus,
    }[modal] || CalendarRange;
  const currentView = mobile ? mobileView : view;
  function metrics() {
    return (
      <div className="pv-metrics">
        <button className="pv-metric" onClick={() => show("capacity")}>
          <span
            className="pv-ring"
            style={{
              "--fill": Math.min(100, limit ? (count / limit) * 100 : 0) + "%",
            }}
          >
            <b>{limit ? Math.round((count / limit) * 100) : 0}%</b>
          </span>
          <span>
            <small>Naplánováno</small>
            <strong>{time(count)}</strong>
            <small>
              z {time(limit)} · {time(Math.max(0, limit - count))} volno
            </small>
          </span>
        </button>
        {[
          [
            Inbox,
            "Bez plánu",
            tasksCount(allPending.length),
            "v " +
              plural(
                new Set(allPending.map((t) => t.p)).size,
                "projektu",
                "projektech",
                "projektech",
              ),
            "all",
          ],
          [Clock, "Bez odhadu", missing, "Úkoly k upřesnění", "missing"],
          [
            CalendarClock,
            "Po termínu",
            overdue,
            "Bez osobního rozvrhu",
            "overdue",
          ],
        ].map(([_Icon, label, num, detail, mode]) => (
          <button
            key={mode}
            className={"pv-metric " + mode}
            onClick={() => focusBacklog(mode)}
          >
            <span className="pv-metric-icon">
              <_Icon />
            </span>
            <span>
              <small>{label}</small>
              <strong>{num}</strong>
              <small>{detail}</small>
            </span>
          </button>
        ))}
      </div>
    );
  }
  function period() {
    return (
      <Seg
        options={[
          [7, "7 dní"],
          [14, "14 dní"],
          [30, "30 dní"],
        ]}
        value={n}
        onChange={span}
      />
    );
  }
  if (!ready)
    return (
      <div className="zp-ui zp-wrap">
        {feedback || <PageLoading label="Načítám plán…" />}
      </div>
    );
  return (
    <div className="zp-ui pv-ui">
      <div
        className={
          "zp-wrap pv-wrap " +
          (mobile ? "pv-mobile " : "") +
          (tab === "backlog" ? "pv-tab-backlog" : "")
        }
        aria-busy={busy}
      >
        <div className="heading">
          <div>
            <h1>Plán</h1>
            {!mobile && <small>Osobní rozvrh</small>}
          </div>
          {!mobile && (
            <Seg
              options={[
                ["week", "Týden", CalendarDays],
                ["projects", "Projekty", Layers],
                ["agenda", "Agenda", List],
              ]}
              value={view}
              onChange={setView}
            />
          )}
          <IconButton
            icon={SlidersHorizontal}
            label="Nastavení plánu"
            onClick={settings}
          />
          {can && !mobile && (
            <button className="primary" onClick={() => add(day)}>
              <Plus /> Nový úkol
            </button>
          )}
        </div>
        {mobile && (
          <div className="pv-switch">
            <Seg
              options={[
                ["plan", "Rozvrh", CalendarDays],
                [
                  "backlog",
                  <>
                    Bez plánu <small>{allPending.length}</small>
                  </>,
                  Inbox,
                ],
              ]}
              value={tab}
              onChange={(value) => {
                const scroll = (board.current || inbox.current)?.closest(
                  ".workspace-scroll, .main",
                );
                setTab(value);
                scroll?.scrollTo({ top: 0 });
              }}
            />
            <IconButton
              icon={ListFilter}
              label="Filtry plánu"
              className={activeFilters ? "active" : ""}
              onClick={openFilter}
            />
          </div>
        )}
        {(!mobile || tab === "plan") && (
          <>
            <div className="toolbar">
              <div className="arrows">
                <IconButton
                  icon={ChevronLeft}
                  label="Zpět"
                  onClick={() => app.setTimelineOffsetDays((v) => v - n)}
                />
                <IconButton
                  icon={ChevronRight}
                  label="Vpřed"
                  onClick={() => app.setTimelineOffsetDays((v) => v + n)}
                />
              </div>
              <h2>
                {fmt(start)} –{" "}
                {fmt(last, { day: "numeric", month: "long", year: "numeric" })}
              </h2>
              <button
                className="now"
                onClick={() => {
                  app.setTimelineOffsetDays(0);
                  setSelectedDay(today);
                }}
              >
                Dnes
              </button>
              {!mobile && (
                <>
                  <div className="pv-spacer" />
                  {period()}
                  <button className="pv-secondary" onClick={openFilter}>
                    <ListFilter /> Filtry
                  </button>
                </>
              )}
            </div>
            {mobile && (
              <button
                className="pv-week-summary"
                aria-expanded={expanded}
                onClick={() => setExpanded(!expanded)}
              >
                <span className="pv-metric-icon">
                  <ChartNoAxesCombined />
                </span>
                <span>
                  <b>{n === 7 ? "Kapacita týdne" : "Kapacita období"}</b>
                  <small>
                    {time(count)} / {time(limit)} ·{" "}
                    {time(Math.max(0, limit - count))} volno
                  </small>
                </span>
                {excess.length > 0 && (
                  <em>
                    <AlertTriangle /> {excess.length}
                  </em>
                )}
                {expanded ? <ChevronUp /> : <ChevronDown />}
              </button>
            )}
            {(!mobile || expanded) && (
              <div className="pv-summary">
                {metrics()}
                {excess.length > 0 && (
                  <div className="warning">
                    <AlertTriangle />
                    <span>
                      <b>
                        {excess.length === 1
                          ? longDay(excess[0])
                          : plural(excess.length, "den", "přetížené dny", "přetížených dnů")}
                      </b>{" "}
                      · chybí {time(excess.reduce((a, d) => a - free(d), 0))}
                    </span>
                    {can && (
                      <button onClick={() => openProposal("balance")}>
                        <Scale /> Vyrovnat plán
                      </button>
                    )}
                  </div>
                )}
                {mobile && (
                  <div className="pv-actions">
                    {period()}
                    {can && (
                      <button
                        className="pv-soft"
                        onClick={() => openProposal("plan")}
                      >
                        <Sparkles /> Navrhnout rozvrh
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
        )}
        {!modal && feedback}
        {activeFilters && (
          <div className="pv-chips">
            {filters.project !== "all" && (
              <button
                onClick={() => setFilters({ ...filters, project: "all" })}
              >
                {projects[pid]} <X />
              </button>
            )}
            {filters.status !== "all" && (
              <button onClick={() => setFilters({ ...filters, status: "all" })}>
                {STATUSES[filters.status].label} <X />
              </button>
            )}
            {filters.priority !== "all" && (
              <button
                onClick={() => setFilters({ ...filters, priority: "all" })}
              >
                {
                  priorityOptions.find((p) => p.value === filters.priority)
                    ?.label
                }{" "}
                <X />
              </button>
            )}
            {filters.hide && (
              <button onClick={() => setFilters({ ...filters, hide: false })}>
                Skrýt hotové <X />
              </button>
            )}
            <button
              onClick={() =>
                setFilters({
                  ...filters,
                  project: "all",
                  status: "all",
                  priority: "all",
                  hide: false,
                })
              }
            >
              Vymazat filtry
            </button>
          </div>
        )}
        {outside.length > 0 && (!mobile || tab === "plan") && (
          <button
            className="pv-secondary pv-outside"
            onClick={() => show("outside")}
          >
            <CalendarClock /> Po termínu mimo období · {outside.length}
            <ChevronRight />
          </button>
        )}
        <div className="pv-planner">
          {(!mobile || tab === "plan") && (
            <section className="pv-board-panel">
              <div className="pv-panel-head">
                <h2>
                  {currentView === "day"
                    ? "Můj den"
                    : currentView === "agenda"
                      ? "Agenda"
                      : currentView === "projects"
                        ? "Rozvrh podle projektů"
                        : n === 7
                          ? "Můj týden"
                          : "Rozvrh · " + n + " dní"}
                </h2>
                {mobile ? (
                  <Seg
                    options={[
                      ["day", "Den"],
                      ["agenda", "Agenda"],
                    ]}
                    value={mobileView}
                    onChange={setMobileView}
                  />
                ) : (
                  <div className="pv-legend">
                    <span>● Den práce</span>
                    <span>● Termín závazku</span>
                  </div>
                )}
                {currentView === "projects" && (
                  <button
                    onClick={() =>
                      setFilters({ ...filters, empty: !filters.empty })
                    }
                  >
                    {filters.empty ? "Skrýt prázdné" : "Zobrazit prázdné"}
                  </button>
                )}
              </div>
              {currentView === "day" && dayStrip()}
              <div ref={board} className="pv-board-scroll">
                {currentView === "week"
                  ? weekBoard()
                  : currentView === "projects"
                    ? projectBoard()
                    : agendaBoard(currentView === "day")}
              </div>
            </section>
          )}
          {(!mobile || tab === "backlog") && backlogPanel()}
        </div>
      </div>
      {undo && can && !modal && (
        <div className="zp-toast" role="status">
          Plán uložen{" "}
          <button
            disabled={busy}
            onClick={() => apply(undo, close, null, true)}
          >
            <Undo2 /> Vrátit rozvržení
          </button>
        </div>
      )}
      <Dialog
        open={!!modal}
        title={
          <span className="pv-dialog-title">
            <span aria-hidden="true">
              <ModalIcon />
            </span>
            {caption || "Plán"}
          </span>
        }
        onClose={() => !busy && close()}
        className="pv-dialog"
      >
        <div className="zp-ui pv-ui zp-panel">
          {feedback}
          <fieldset disabled={busy}>
            {modal === "day" &&
              (can ? (
                <Day
                  key={dialogDay}
                  date={dialogDay}
                  {...{ exceptions, capacity, tasks, weekdays }}
                  save={saveDay}
                  add={add}
                  fill={openFill}
                />
              ) : (
                <p>
                  {time(load(tasks, dialogDay))} z {time(limitFor(dialogDay))} ·
                  Pouze pro čtení
                </p>
              ))}
            {modal === "balance" && (
              <Balance
                moves={moves}
                {...{ tasks, days, free, commit, openDay, projects }}
              />
            )}
            {(modal === "task" || modal === "schedule") && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (
                    edit.title.trim() &&
                    indexes.has(edit.projectId || "inbox")
                  )
                    apply(
                      plan,
                      () => {
                        if (edit.date && days.includes(edit.date))
                          setSelectedDay(edit.date);
                        close();
                      },
                      edit,
                    );
                }}
              >
                {modal === "schedule" ? (
                  context(edit)
                ) : (
                  <>
                    <label>
                      Název úkolu
                      <input
                        required
                        value={edit.title}
                        onChange={(e) =>
                          setEdit({ ...edit, title: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Projekt
                      <Select
                        aria-label="Projekt"
                        value={edit.projectId || "inbox"}
                        options={options}
                        onChange={(v) =>
                          setEdit({
                            ...edit,
                            projectId: v === "inbox" ? null : v,
                          })
                        }
                      />
                    </label>
                    <div className="pair">
                      <label>
                        Priorita
                        <Select
                          aria-label="Priorita"
                          value={edit.priority || "none"}
                          options={priorityOptions}
                          onChange={(v) =>
                            setEdit({
                              ...edit,
                              priority: v === "none" ? null : v,
                            })
                          }
                        />
                      </label>
                      <label>
                        Stav
                        <Select
                          aria-label="Stav"
                          value={STATUS_KEYS[edit.s]}
                          options={stateOptions}
                          onChange={(v) =>
                            setEdit({ ...edit, s: STATUS_KEYS.indexOf(v) })
                          }
                        />
                      </label>
                    </div>
                    <label>
                      Termín závazku
                      <input
                        type="date"
                        onClick={openNativeDatePicker}
                        value={edit.due}
                        onChange={(e) =>
                          setEdit({ ...edit, due: e.target.value })
                        }
                      />
                    </label>
                  </>
                )}
                <label>Den práce · osobní rozvrh</label>
                {dayChoices(edit.date, (date) =>
                  setEdit({
                    ...edit,
                    date,
                    locked: date ? edit.locked : false,
                  }),
                )}
                {warnings(edit.date, [edit])}
                <EstimateFields
                  value={edit.min}
                  onChange={(min) => setEdit({ ...edit, min })}
                />
                {edit.date && (
                  <button
                    type="button"
                    className="pin pv-secondary"
                    aria-pressed={!!edit.locked}
                    onClick={() => setEdit({ ...edit, locked: !edit.locked })}
                  >
                    <LockKeyhole />{" "}
                    {edit.locked ? "Den je zamčený" : "Zamknout den práce"}
                  </button>
                )}
                <p>Den práce je soukromý. Termín závazku zůstává samostatný.</p>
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
                <div className="pv-footer">
                  {taskDate(edit.id) ? (
                    <button
                      type="button"
                      title="Zrušit den práce, termín zůstane"
                      onClick={() =>
                        commit([{ ...edit, date: "", locked: false }])
                      }
                    >
                      <Undo2 /> Do zásobníku
                    </button>
                  ) : (
                    <button type="button" onClick={close}>
                      Zrušit
                    </button>
                  )}
                  <button
                    type="submit"
                    className="primary"
                    disabled={!edit.title.trim() || Number(edit.min) < 0}
                  >
                    <Check /> Uložit
                  </button>
                </div>
              </form>
            )}
            {modal === "status" && (
              <>
                {context(edit)}
                {STATUS_KEYS.map((s, i) => (
                  <button
                    className="pv-status-choice"
                    key={s}
                    aria-pressed={edit.s === i}
                    onClick={() => {
                      if (edit.s === i) close();
                      else
                        apply(plan, close, {
                          ...edit,
                          s: i,
                          projectId:
                            catalog[edit.p].id === "inbox"
                              ? null
                              : catalog[edit.p].id,
                        });
                    }}
                  >
                    <StatusGlyph status={s} />
                    {states[i]}
                    {edit.s === i && <Check />}
                  </button>
                ))}
              </>
            )}
            {modal === "capacity" && (
              <>
                <div className="pv-two">
                  <div>
                    <small>Naplánováno</small>
                    <strong>{time(count)}</strong>
                  </div>
                  <div>
                    <small>Celková kapacita</small>
                    <strong>{time(limit)}</strong>
                  </div>
                </div>
                {days.map((d) => (
                  <button key={d} className="usage" onClick={() => openDay(d)}>
                    {fmt(d, { weekday: "short" })} {fmt(d)}
                    {meter(d)}
                    <b className={free(d) < 0 ? "red" : ""}>
                      {time(Math.abs(free(d)))}
                    </b>
                    <Pencil />
                  </button>
                ))}
              </>
            )}
            {modal === "outside" &&
              outside.sort(sortTasks).map((t) => (
                <div className="pv-pick-row" key={t.id}>
                  <button className="pv-title" onClick={() => open(t)}>
                    {t.title}
                  </button>
                  <small>{fmt(t.date)}</small>
                  {can && (
                    <IconButton
                      icon={CalendarPlus}
                      label={"Přesunout " + t.title}
                      onClick={() => open({ ...t, date: day }, "schedule")}
                    />
                  )}
                </div>
              ))}
            {modal === "deadlines" && (
              <>
                <div className="pv-context">
                  <strong>{longDay(dialogDay)}</strong>
                  <small>Termíny závazků mimo den práce</small>
                </div>
                {dueFor(dialogDay).map((t) => (
                  <div className="pv-pick-row" key={t.id}>
                    <button className="pv-title" onClick={() => open(t)}>
                      {t.title}
                    </button>
                    {can && (
                      <IconButton
                        icon={CalendarPlus}
                        label={"Naplánovat " + t.title}
                        onClick={() =>
                          open({ ...t, date: t.date || dialogDay }, "schedule")
                        }
                      />
                    )}
                  </div>
                ))}
              </>
            )}
            {modal === "filter" && (
              <>
                <label>
                  Projekt
                  <Select
                    aria-label="Projekt"
                    options={[
                      { value: "all", label: "Všechny projekty" },
                      ...options,
                    ]}
                    value={filterDraft.project}
                    onChange={(project) =>
                      setFilterDraft({ ...filterDraft, project })
                    }
                  />
                </label>
                <label>
                  Stav
                  <Select
                    aria-label="Stav"
                    options={[
                      { value: "all", label: "Všechny stavy" },
                      ...stateOptions,
                    ]}
                    value={filterDraft.status}
                    onChange={(status) =>
                      setFilterDraft({ ...filterDraft, status })
                    }
                  />
                </label>
                <label>
                  Priorita
                  <Select
                    aria-label="Priorita"
                    options={[
                      { value: "all", label: "Všechny priority" },
                      ...priorityOptions,
                    ]}
                    value={filterDraft.priority}
                    onChange={(priority) =>
                      setFilterDraft({ ...filterDraft, priority })
                    }
                  />
                </label>
                {[
                  ["hide", "Skrýt hotové"],
                  ["empty", "Zobrazit prázdné projekty"],
                ].map(([k, label]) => (
                  <button
                    className="pv-toggle"
                    key={k}
                    role="switch"
                    aria-checked={filterDraft[k]}
                    onClick={() =>
                      setFilterDraft({ ...filterDraft, [k]: !filterDraft[k] })
                    }
                  >
                    {label}
                    <span />
                  </button>
                ))}
                <div className="pv-footer">
                  <button
                    onClick={() =>
                      setFilterDraft({
                        project: "all",
                        status: "all",
                        priority: "all",
                        hide: false,
                        empty: false,
                      })
                    }
                  >
                    Vymazat filtry
                  </button>
                  <button
                    className="primary"
                    onClick={() => {
                      setFilters(filterDraft);
                      close();
                    }}
                  >
                    Zobrazit
                  </button>
                </div>
              </>
            )}
            {modal === "settings" && (
              <>
                <label>
                  Běžná denní kapacita · {time(settingsDraft.capacity)}
                  <input
                    type="range"
                    min="60"
                    max="600"
                    step="30"
                    disabled={!can}
                    value={settingsDraft.capacity}
                    onChange={(e) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        capacity: +e.target.value,
                      })
                    }
                  />
                </label>
                <label>Pracovní dny</label>
                <div className="pv-options days">
                  {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                    <button
                      key={d}
                      disabled={!can}
                      aria-pressed={settingsDraft.weekdays.includes(d)}
                      onClick={() =>
                        setSettingsDraft({
                          ...settingsDraft,
                          weekdays: settingsDraft.weekdays.includes(d)
                            ? settingsDraft.weekdays.filter((x) => x !== d)
                            : [...settingsDraft.weekdays, d],
                        })
                      }
                    >
                      {["Ne", "Po", "Út", "St", "Čt", "Pá", "So"][d]}
                    </button>
                  ))}
                </div>
                {[
                  ["hide", "Skrýt hotové"],
                  ["empty", "Zobrazit prázdné projekty"],
                ].map(([k, label]) => (
                  <button
                    key={k}
                    className="pv-toggle"
                    role="switch"
                    aria-checked={settingsDraft[k]}
                    onClick={() =>
                      setSettingsDraft({
                        ...settingsDraft,
                        [k]: !settingsDraft[k],
                      })
                    }
                  >
                    {label}
                    <span />
                  </button>
                ))}
                <p>
                  Výjimky zůstanou uložené. Dokončené úkoly se započítávají do
                  kapacity.
                </p>
                <div className="pv-footer">
                  <button onClick={close}>Zrušit</button>
                  <button
                    className="primary"
                    onClick={() => {
                      const after = () => {
                        setFilters({
                          ...filters,
                          hide: settingsDraft.hide,
                          empty: settingsDraft.empty,
                        });
                        close();
                      };
                      if (can)
                        apply(
                          {
                            ...plan,
                            capacity: settingsDraft.capacity,
                            weekdays: settingsDraft.weekdays,
                          },
                          after,
                        );
                      else after();
                    }}
                  >
                    Uložit
                  </button>
                </div>
              </>
            )}
            {modal === "plan" && (
              <>
                <div className="pv-two">
                  <div>
                    <small>K naplánování</small>
                    <strong>{tasksCount(proposals.length)}</strong>
                  </div>
                  <div>
                    <small>Čas celkem</small>
                    <strong>
                      {time(proposals.reduce((sum, t) => sum + t.min, 0))}
                    </strong>
                  </div>
                </div>
                <p>
                  Návrh využívá volnou kapacitu, termíny a prioritu. Zamčené
                  úkoly nepřesouvá.
                </p>
                {plans.map((t) => (
                  <button
                    key={t.id}
                    className="proposal"
                    aria-pressed={!proposalOff.includes(t.id)}
                    onClick={() =>
                      setProposalOff((ids) =>
                        ids.includes(t.id)
                          ? ids.filter((x) => x !== t.id)
                          : [...ids, t.id],
                      )
                    }
                  >
                    <span className="tick">
                      {!proposalOff.includes(t.id) && <Check />}
                    </span>
                    <span>
                      {t.title}
                      <small>
                        {projects[t.p]} · {time(t.min)}
                      </small>
                    </span>
                    <span>{fmt(t.date)}</span>
                  </button>
                ))}
                {!plans.length && (
                  <p className="pv-empty">Žádný vhodný úkol pro toto období.</p>
                )}
                <div className="pv-context">
                  <strong>Ještě vyžaduje pozornost</strong>
                  <small>
                    {missing} bez odhadu · {overdue} po termínu
                  </small>
                </div>
                <div className="pv-footer">
                  <button onClick={close}>Zrušit</button>
                  <button
                    className="primary"
                    disabled={!can || !proposals.length}
                    onClick={() => commit(proposals)}
                  >
                    Použít návrh · {proposals.length}
                  </button>
                </div>
              </>
            )}
            {modal === "estimate" && (
              <>
                {pickIds.length === 1 && tasks.some((t) => t.id === pickIds[0]) ? (
                  context(tasks.find((t) => t.id === pickIds[0]))
                ) : (
                  <div className="pv-context">
                    <strong>
                      {plural(
                        pickIds.length,
                        "vybraný úkol",
                        "vybrané úkoly",
                        "vybraných úkolů",
                      )}
                    </strong>
                    <small>
                      Stejný odhad se uloží ke všem vybraným položkám.
                    </small>
                  </div>
                )}
                <EstimateFields
                  value={estimateValue}
                  onChange={setEstimateValue}
                />
                <div className="pv-footer">
                  <button onClick={close}>Zrušit</button>
                  <button
                    className="primary"
                    disabled={
                      !can ||
                      Number(estimateValue) < 0 ||
                      Number(estimateValue) > 1440
                    }
                    onClick={() =>
                      estimate(
                        tasks.filter((t) => pickIds.includes(t.id)),
                        Math.round(Number(estimateValue) || 0),
                        close,
                      )
                    }
                  >
                    Uložit
                  </button>
                </div>
              </>
            )}
            {(modal === "fill" || modal === "batch") && (
              <>
                <div className="pv-context">
                  <strong>
                    <CalendarDays />{" "}
                    {dialogDay ? longDay(dialogDay) : "Vyber den"}
                  </strong>
                </div>
                <div className="pv-two">
                  <div>
                    <small>Vybráno · {picked.length}</small>
                    <strong>
                      {time(picked.reduce((a, t) => a + t.min, 0))}
                    </strong>
                  </div>
                  <div>
                    <small>
                      {free(dialogDay) - picked.reduce((a, t) => a + t.min, 0) <
                      0
                        ? "Překročení"
                        : "Zbývá po přidání"}
                    </small>
                    <strong>
                      {time(
                        Math.abs(
                          free(dialogDay) -
                            picked.reduce((a, t) => a + t.min, 0),
                        ),
                      )}
                    </strong>
                  </div>
                </div>
                {warnings(dialogDay, picked)}
                {modal === "batch" ? (
                  dayChoices(dialogDay, setDialogDay, false)
                ) : (
                  <>
                    <label className="pv-search">
                      <Search />
                      <input
                        aria-label="Hledat úkol pro tento den"
                        placeholder="Hledat úkol nebo projekt…"
                        value={pickQuery}
                        onChange={(e) => setPickQuery(e.target.value)}
                      />
                    </label>
                    <Seg
                      options={[
                        [true, "Vejde se do dne"],
                        [false, "Všechny úkoly"],
                      ]}
                      value={fitOnly}
                      onChange={setFitOnly}
                    />
                    <div className="pv-pick-list">
                      {!pickCandidates.length && (
                        <p className="pv-empty">
                          Žádný vhodný úkol. Uprav hledání nebo zobraz všechny
                          úkoly.
                        </p>
                      )}
                      {pickCandidates.map((t) => (
                        <button
                          key={t.id}
                          className="pv-pick-row"
                          aria-pressed={pickIds.includes(t.id)}
                          onClick={() =>
                            setPickIds((ids) =>
                              ids.includes(t.id)
                                ? ids.filter((x) => x !== t.id)
                                : [...ids, t.id],
                            )
                          }
                        >
                          <span className="tick">
                            {pickIds.includes(t.id) && <Check />}
                          </span>
                          <span>
                            <b>{t.title}</b>
                            <small>
                              {icon(t.p)} {projects[t.p]} · {dueLabel(t)}
                            </small>
                          </span>
                          <small>{t.min ? time(t.min) : "Bez odhadu"}</small>
                        </button>
                      ))}
                    </div>
                  </>
                )}
                <div className="pv-footer">
                  <button onClick={close}>Zrušit</button>
                  <button
                    className="primary"
                    disabled={!can || !picked.length || !dialogDay}
                    onClick={() =>
                      commit(
                        picked.map((t) => ({ ...t, date: dialogDay })),
                        () => {
                          setSelection((ids) =>
                            ids.filter((id) => !pickIds.includes(id)),
                          );
                          setSelectedDay(dialogDay);
                          setTab("plan");
                          close();
                        },
                      )
                    }
                  >
                    <Check /> Přidat · {picked.length}
                  </button>
                </div>
              </>
            )}
          </fieldset>
        </div>
      </Dialog>
    </div>
  );
}
