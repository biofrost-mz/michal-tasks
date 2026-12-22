import { openNativeDatePicker } from "../../utils/openNativeDatePicker.js";
import { useEffect, useLayoutEffect, useRef, useState, useMemo } from "react";
import {
  List,
  LayoutGrid,
  Table2,
  SlidersHorizontal,
  SquareCheck,
  Plus,
  ChevronDown,
  CalendarDays,
  CalendarOff,
  AlarmClock,
  AlertCircle,
  ArrowUp,
  ArrowUpDown,
  ArrowDown,
  CheckCircle2,
  Clock,
  Flag,
  Folder,
  Inbox,
  Layers,
  Star,
  Sun,
  Tag,
  Timer,
  Copy,
  Trash2,
  Sparkles,
  Search,
  User,
  Users,
  X,
} from "lucide-react";
import { useApp } from "../../context/AppContext.jsx";
import { DesignRoot } from "../../design/DesignRoot.jsx";
import { Dialog, Field, Select, IconButton } from "../../design/Controls.jsx";
import { Button } from "../../components/ui/index.js";
import QuickAdd from "../../components/QuickAdd.jsx";
import TagsPickerSheet from "../../components/task-drawer/TagsPickerSheet.jsx";
import { useTaskKeyboard } from "../../hooks/useTaskKeyboard.js";
import { formatDateKey } from "../../locale.js";
import { uuid4 } from "../../utils.js";
import { formatEstimate } from "../../utils/taskDetailFields.js";
import { STATUSES, PRIORITIES } from "../../constants.js";
import {
  columns,
  defaults,
  shift,
  matches,
  fitsStatus,
  groupsFor,
  nextStep,
  dateLabel,
} from "./collection.js";
import { Planner, FocusTimer } from "./Planner.jsx";
import TaskEntry from "./TaskEntry.jsx";
import { ProjectIcon } from "../projects/ProjectArt.jsx";
import "./collection.css";
import PageLoading from "../../components/states/PageLoading.jsx";

const modes = [
  ["list", "Seznam", <List size={17} />],
  ["cards", "Karty", <LayoutGrid size={17} />],
  ["table", "Tabulka", <Table2 size={17} />],
];
const tabs = {
  active: "Aktivní",
  today: "Dnes",
  waiting: "Čekám",
  done: "Hotovo",
};
const tabIcons = {
  active: Layers,
  today: Sun,
  waiting: Clock,
  done: CheckCircle2,
};
const labels = (objects) =>
  Object.fromEntries(
    Object.entries(objects).map(([id, item]) => [id, item.label]),
  );
const priorities = { none: "Bez priority", ...labels(PRIORITIES) };
const fields = {
  ...columns,
  status: "Stav",
  minutes: "Dostupný čas",
  group: "Seskupit podle",
  sort: "Řazení",
};
const options = (dict) =>
  Object.entries(dict).map(([value, label]) => ({ value, label }));
const titles = {
  filters: "Filtry a zobrazení",
  pick: "Hlavní úkol",
  focus: "Soustředění",
  more: "Možnosti úkolu",
  bulk: "Hromadná úprava",
  remove: "Přesunout do koše?",
  ...fields,
};
function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function normalizeStatus(value) {
  return value === "wait" ? "waiting" : value;
}
export default function TaskCollection() {
  const app = useApp();
  const {
    tasks,
    projects,
    tags,
    workspaceMembers,
    userId,
    activeWorkspaceId,
    canEditContent,
    search,
    setSearch,
    dashFilter,
    setDashFilter,
    tasksPageFilter,
    setTasksPageFilter,
  } = app;
  const scope = "zentero:tasks:" + JSON.stringify([userId, activeWorkspaceId]);
  const [prefs, setPrefs] = useState(() => read(scope, {}));
  const previous = read("zentero:saved-views:v1", []);
  const compatible = Array.isArray(previous)
    ? previous.filter(
        (v) =>
          v?.label &&
          (!v.projectFilter ||
            ["all", "inbox"].includes(v.projectFilter) ||
            projects.some((p) => p.id === v.projectFilter)) &&
          (!v.tagFilter ||
            v.tagFilter === "all" ||
            tags.some((t) => t.id === v.tagFilter)),
      )
    : [];
  const save = (patch) => {
    const value = { ...prefs, ...patch };
    setPrefs(value);
    try {
      localStorage.setItem(scope, JSON.stringify(value));
    } catch {
      /* Session only */
    }
  };
  const [filter, setFilter] = useState({
    ...defaults,
    status: normalizeStatus(tasksPageFilter || "active"),
  });
  const [dialog, show] = useState(null);
  const [filterTab, setFilterTab] = useState("filters");
  const tabsRef = useRef(null);
  const sliderRef = useRef(null);
  const [column, setColumn] = useState("title");
  const [day, choose] = useState("");
  const [collapsed, collapse] = useState([]);
  const [selection, select] = useState(null);
  const [focused, setFocused] = useState(null);
  const [quick, setQuick] = useState(false);
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [newStep, setNewStep] = useState("");
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const today = formatDateKey(now);
  const phone = app.isMobile;
  const view = prefs.view || "list";
  const order = prefs.order || Object.keys(columns);
  const lookup = useMemo(
    () => ({
      project: Object.fromEntries(projects.map((p) => [p.id, p.name])),
      tag: Object.fromEntries(tags.map((t) => [t.id, t.name])),
      person: Object.fromEntries(
        workspaceMembers.map((m) => [
          m.userId,
          m.displayName || m.email || "Člen prostoru",
        ]),
      ),
    }),
    [projects, tags, workspaceMembers],
  );
  const choices = {
    status: { ...tabs, all: "Vše", ...labels(STATUSES) },
    priority: { all: "Všechny", ...priorities },
    project: { all: "Všechny", inbox: "Bez projektu", ...lookup.project },
    person: { all: "Všichni", none: "Nepřiřazeno", ...lookup.person },
    tag: { all: "Všechny", ...lookup.tag },
    date: {
      all: "Kdykoliv",
      today: "Dnes",
      soon: "Do tří dnů",
      week: "Do týdne",
      overdue: "Po termínu",
      "no-date": "Bez termínu",
    },
    minutes: {
      all: "Libovolný",
      15: "Do 15 min",
      30: "Do 30 min",
      60: "Do 1 hodiny",
      120: "Do 2 hodin",
    },
    group: {
      auto: "Podle zobrazení",
      date: "Termín",
      project: "Projekt",
      status: "Stav",
      none: "Bez skupin",
    },
    sort: {
      default: "Výchozí",
      newest: "Naposledy upravené",
      title: "Název",
      ...columns,
    },
  };
  const open = (kind, id) => {
    warn("");
    const task = tasks.find((t) => t.id === id);
    setName(task?.title || "");
    setDate(task?.dueDate || "");
    setNewStep("");
    if (kind === "filters") setFilterTab("filters");
    show({ kind, id });
  };
  const close = () => { setNewStep(""); show(null); };
  const reset = () => {
    setFilter(defaults);
    choose("");
    setSearch("");
    collapse([]);
    select(null);
  };
  useEffect(() => {
    if (!dashFilter && (!tasksPageFilter || tasksPageFilter === "active"))
      return;
    const f = dashFilter || {};
    // Shell requests replace any previous local filters.
    setFilter({
      ...defaults,
      status: normalizeStatus(f.status || tasksPageFilter || "active"),
      tag: f.tagId || "all",
      project: f.projectId || "all",
      person: f.personId || "all",
      date: f.date || "all",
      priority: f.priority || "all",
      sort: f.sortBy || "default",
    });
    choose("");
    collapse([]);
    select(null);
    setDashFilter(null);
    setTasksPageFilter("active");
  }, [dashFilter, tasksPageFilter, setDashFilter, setTasksPageFilter]);
  useEffect(() => {
    const reveal = () => {
      setQuick(true);
      requestAnimationFrame(() =>
        document.querySelector(".tc-quick input[name=quick-add-task]")?.focus(),
      );
    };
    window.addEventListener("focusQuickAdd", reveal);
    return () => window.removeEventListener("focusQuickAdd", reveal);
  }, []);
  const base = tasks.filter(
    (t) =>
      (!day || t.dueDate === day) && matches(t, filter, today, search, lookup),
  );
  const richOptions = (key, dict) => {
    const projectMap = Object.fromEntries(projects.map((p) => [p.id, p]));
    const tagMap = Object.fromEntries(tags.map((t) => [t.id, t]));
    return Object.entries(dict).map(([value, label]) => {
      if (key === "status") {
        if (value === "active") return { value, label, icon: <Layers size={14} />, color: "var(--zt-action)" };
        if (value === "today") return { value, label, icon: <Sun size={14} />, color: "#0EA5E9" };
        if (value === "waiting") return { value, label, icon: <Clock size={14} />, color: "#F59E0B" };
        if (value === "done") return { value, label, icon: <CheckCircle2 size={14} />, color: "#10B981" };
        if (value === "all") return { value, label, icon: <Layers size={14} /> };
        const st = STATUSES[value];
        return st ? { value, label, dot: st.color } : { value, label };
      }
      if (key === "priority") {
        if (value === "all") return { value, label, icon: <Flag size={14} /> };
        if (value === "none") return { value, label, icon: <Flag size={14} />, color: "var(--zt-muted)" };
        const pr = PRIORITIES[value];
        return { value, label, icon: <Flag size={14} />, color: pr?.color };
      }
      if (key === "project") {
        if (value === "all") return { value, label, icon: <Folder size={14} /> };
        if (value === "inbox") return { value, label, icon: <Inbox size={14} />, color: "var(--zt-muted)" };
        const p = projectMap[value];
        return {
          value,
          label,
          icon: p?.icon ? <ProjectIcon icon={p.icon} size={13} /> : undefined,
          dot: !p?.icon ? (p?.color || "var(--zt-action)") : undefined,
          color: p?.color || undefined,
        };
      }
      if (key === "person") {
        if (value === "all") return { value, label, icon: <Users size={14} /> };
        if (value === "none") return { value, label, icon: <User size={14} />, color: "var(--zt-muted)" };
        return { value, label, icon: <User size={14} /> };
      }
      if (key === "tag") {
        if (value === "all") return { value, label, icon: <Tag size={14} /> };
        const tg = tagMap[value];
        return { value, label, dot: tg?.color || "var(--zt-action)" };
      }
      if (key === "date") {
        if (value === "all") return { value, label, icon: <CalendarDays size={14} /> };
        if (value === "today") return { value, label, icon: <Sun size={14} />, color: "#0EA5E9" };
        if (value === "soon") return { value, label, icon: <Clock size={14} />, color: "#F59E0B" };
        if (value === "week") return { value, label, icon: <CalendarDays size={14} />, color: "var(--zt-action)" };
        if (value === "overdue") return { value, label, icon: <AlertCircle size={14} />, color: "#EF4444" };
        if (value === "no-date") return { value, label, icon: <CalendarOff size={14} />, color: "var(--zt-muted)" };
      }
      if (key === "minutes") {
        return { value, label, icon: <Timer size={14} /> };
      }
      if (key === "group") {
        return { value, label, icon: value === "project" ? <Folder size={14} /> : value === "date" ? <CalendarDays size={14} /> : <Layers size={14} /> };
      }
      if (key === "sort") {
        return { value, label, icon: <ArrowUpDown size={14} /> };
      }
      return { value, label };
    });
  };
  useLayoutEffect(() => {
    const syncSlider = () => {
      const container = tabsRef.current;
      const slider = sliderRef.current;
      if (!container || !slider) return;
      const activeBtn = container.querySelector('button[aria-pressed="true"]');
      if (!activeBtn) {
        slider.style.opacity = "0";
        return;
      }
      slider.style.opacity = "1";
      slider.style.width = `${activeBtn.offsetWidth}px`;
      slider.style.transform = `translateX(${activeBtn.offsetLeft - 4}px)`;
    };
    syncSlider();
    window.addEventListener("resize", syncSlider);
    return () => window.removeEventListener("resize", syncSlider);
  }, [filter.status, base.length, view]);
  const filterPrimaryKeys = ["status", "priority", "project", "person", "tag", "date"];
  const visible = base.filter((t) => fitsStatus(t, filter.status, today));
  const group =
    filter.group === "auto"
      ? view === "cards" || filter.sort !== "default"
        ? "none"
        : "date"
      : filter.group;
  const groups = groupsFor(visible, today, group, filter.sort, lookup);
  const rows = groups
    .filter(([key]) => !collapsed.includes(key))
    .flatMap(([, items]) => items);
  const chosen = visible.filter((t) => selection?.includes(t.id));
  const toggle = (id) =>
    select((old) =>
      old?.includes(id) ? old.filter((x) => x !== id) : [...(old || []), id],
    );
  const task = tasks.find((t) => t.id === dialog?.id);
  const kind = dialog?.kind;
  const targets = dialog?.id ? tasks.filter((t) => t.id === dialog.id) : chosen;
  const candidates = tasks
    .filter((t) => t.status !== "done")
    .sort(
      (a, b) =>
        Number(b.starred) - Number(a.starred) ||
        (a.dueDate || "9999").localeCompare(b.dueDate || "9999"),
    );
  const main =
    candidates.find((t) => t.id === prefs.focus) ||
    candidates.find((t) => t.status !== "waiting") ||
    candidates[0];
  const edit = (id, patch) => canEditContent && app.updateTask(id, patch);
  const focusId = rows.some((t) => t.id === focused) ? focused : null;
  useTaskKeyboard({
    tasks: rows,
    focusedId: focusId,
    setFocusedId: (id) => {
      setFocused(id);
      document
        .querySelector('[data-task="' + CSS.escape(id) + '"]')
        ?.scrollIntoView({ block: "nearest" });
    },
    onOpen: app.setTaskDetail,
    onStatusChange: (id, status) => edit(id, { status }),
    onStar: (id) => edit(id, (current) => ({ starred: !current.starred })),
    onPriorityChange: (id, priority) => edit(id, { priority }),
    onSnooze: (id, n) => edit(id, { dueDate: shift(today, n) }),
    onToggleSelect: (id) => canEditContent && toggle(id),
  });
  async function apply(patch) {
    if (!canEditContent || busy || !targets.length) return;
    wait(true);
    warn("");
    try {
      const results = await Promise.allSettled(
        targets.map((t) =>
          patch ? app.updateTask(t.id, patch) : app.deleteTask(t.id),
        ),
      );
      const failed = targets.filter(
        (_, i) =>
          results[i].status === "rejected" || results[i].value?.ok === false,
      );
      if (failed.length) {
        warn("Nepodařilo se uložit " + failed.length + " změn.");
        if (!task) select(failed.map((t) => t.id));
        return;
      }
      if (!task) select(null);
      close();
    } finally {
      wait(false);
    }
  }
  const activeCount = Object.keys(defaults).filter(
    (key) => filter[key] !== defaults[key] && key !== "status",
  ).length;
  const setTab = (status) => {
    setFilter({ ...filter, status });
    choose("");
    collapse([]);
    select(null);
  };
  const saveView = () => {
    const title = name.trim();
    if (title)
      save({
        saved: [
          { title, filter, view },
          ...(prefs.saved || []).filter((v) => v.title !== title),
        ].slice(0, 12),
      });
    setName("");
  };
  const sort = (key) => {
    collapse([]);
    setFilter({ ...filter, sort: key });
    close();
  };
  const filterKey = column === "tags" ? "tag" : column;
  const step = task && nextStep(task);
  const openDetail = (id) => {
    close();
    app.setTaskDetail(id);
  };
  const showPlanner = view !== "table";
  return (
    <DesignRoot settings={app.uiSettings} className="tc-root">
      <div
        className="tc-page"
        data-view={view}
        data-mobile={prefs.mobile || "auto"}
      >
        <header>
          <h1>
            Moje úkoly <small>{visible.length}</small>
          </h1>
          <div className="tc-modes">
            {modes.map(([key, label, icon]) => (
              <button
                key={key}
                aria-label={label}
                aria-pressed={key === view}
                onClick={() => {
                  save({ view: key });
                  collapse([]);
                  choose("");
                }}
              >
                {icon}
                <span>{label}</span>
              </button>
            ))}
          </div>
          {canEditContent && (
            <Button
              className="tc-new"
              onClick={() =>
                window.dispatchEvent(new CustomEvent("openQuickAddModal"))
              }
            >
              <Plus size={17} />
              Nový úkol
            </Button>
          )}
        </header>
        {showPlanner && (
          <Planner {...{ app, lookup, open, today, day, choose }} task={main} />
        )}
        <div className="tc-tools">
          <div className="tc-tabs" ref={tabsRef} role="tablist" aria-label="Stav úkolů">
            <span className="tc-tabs-slider" ref={sliderRef} aria-hidden="true" />
            {Object.entries(tabs).map(([key, label]) => {
              const TabIcon = tabIcons[key];
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={key === filter.status}
                  onClick={() => setTab(key)}
                >
                  {TabIcon && <TabIcon size={14} strokeWidth={2} aria-hidden="true" />}
                  <span>{label}</span>
                  <small>
                    {base.filter((t) => fitsStatus(t, key, today)).length}
                  </small>
                </button>
              );
            })}
          </div>
          <div className="tc-buttons">
            {canEditContent && (
              <>
                <button
                  className="tc-btn-add"
                  aria-label="Rychle přidat"
                  onClick={() =>
                    window.dispatchEvent(new Event("focusQuickAdd"))
                  }
                >
                  <Plus size={17} />
                </button>
                <button
                  aria-pressed={!!selection}
                  onClick={() => select(selection ? null : [])}
                >
                  <SquareCheck size={16} />
                  <span>{selection ? "Zrušit" : "Vybrat"}</span>
                </button>
              </>
            )}
            <button
              data-active={activeCount || undefined}
              onClick={() => open("filters")}
            >
              <SlidersHorizontal size={16} />
              <span>Filtry{activeCount > 0 && " · " + activeCount}</span>
            </button>
          </div>
        </div>
        {canEditContent && (
          <div className="tc-quick" hidden={!quick}>
            <QuickAdd defaultDueDate={day || null} />
            <IconButton
              icon={X}
              label="Skrýt rychlé přidání"
              onClick={() => setQuick(false)}
            />
          </div>
        )}
        {(day || search || activeCount > 0 || !tabs[filter.status]) && (
          <div className="tc-summary">
            {day && dateLabel(day, today)} {search}{" "}
            {!tabs[filter.status] && choices.status[filter.status]}{" "}
            {activeCount > 0 && "Použité filtry · " + activeCount}
            <button onClick={reset}>
              Zrušit filtry <X size={14} />
            </button>
          </div>
        )}
        {selection && (
          <div className="tc-summary">
            <button onClick={() => select(visible.map((t) => t.id))}>
              Vybrat vše
            </button>
            <Button disabled={!chosen.length} onClick={() => open("bulk")}>
              Upravit výběr · {chosen.length}
            </Button>
          </div>
        )}
        <div className="tc-scroll">
          <div
            className="tc-content"
            style={{
              "--tc-cols": order
                .map(
                  (k) =>
                    ({
                      priority: "1fr",
                      date: "1.12fr",
                      steps: ".85fr",
                      tags: "1.14fr",
                      project: "1.45fr",
                      person: ".68fr",
                    })[k],
                )
                .join(" "),
            }}
          >
            {view === "table" && (
              <div className="tc-row tc-heading">
                <span />
                {["title", ...order].map((k) => (
                  <button
                    key={k}
                    onClick={() => {
                      setColumn(k);
                      open("column");
                    }}
                  >
                    {k === "title" ? "Název" : columns[k]}
                    {filter.sort === k ? (
                      <ArrowUp size={12} />
                    ) : filter.sort === "-" + k ? (
                      <ArrowDown size={12} />
                    ) : (
                      <ChevronDown size={12} />
                    )}
                  </button>
                ))}
              </div>
            )}
            {groups.map(([label, items]) => {
              const minutes = items.reduce(
                (sum, t) =>
                  sum + (t.status !== "done" ? t.estimateMinutes || 0 : 0),
                0,
              );
              return (
                <section key={label}>
                  {label && (
                    <button
                      className="tc-group"
                      aria-expanded={!collapsed.includes(label)}
                      data-overdue={label === "Po termínu"}
                      onClick={() =>
                        collapse(
                          collapsed.includes(label)
                            ? collapsed.filter((l) => l !== label)
                            : [...collapsed, label],
                        )
                      }
                    >
                      {label === "Po termínu" ? (
                        <AlarmClock size={17} />
                      ) : (
                        <CalendarDays size={16} />
                      )}
                      {label}
                      <small>{items.length}</small>
                      <ChevronDown size={15} />
                      <span>{minutes ? formatEstimate(minutes) : ""}</span>
                    </button>
                  )}
                  {!collapsed.includes(label) && (
                    <div className="tc-items">
                      {items.map((t) => (
                        <TaskEntry
                          key={t.id}
                          task={t}
                          {...{ app, lookup, order, open, toggle, today }}
                          phone={phone && view !== "table"}
                          card={view === "cards"}
                          selecting={!!selection}
                          selected={selection?.includes(t.id)}
                          focused={focusId === t.id}
                        />
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>
        {!visible.length && !app.loaded && <PageLoading label="Načítám úkoly…" />}
        {!visible.length && app.loaded && (
          <div className="tc-empty">
            <Search />
            <b>
              {app.loaded ? "Žádné úkoly v tomto pohledu" : "Načítám úkoly…"}
            </b>
            {tasks.length > 0 && (
              <Button variant="secondary" onClick={reset}>
                Zobrazit aktivní
              </Button>
            )}
          </div>
        )}
      </div>
      <Dialog
        open={!!dialog}
        className={
          kind === "tags"
            ? "zt-tags-dialog"
            : kind === "filters"
              ? "zt-filters-dialog"
              : ""
        }
        subtitle={kind === "tags" ? task?.title : undefined}
        title={
          kind === "column"
            ? columns[column] || "Název"
            : titles[kind] || "Úkol"
        }
        onClose={() => !busy && close()}
      >
        <div className="tc-dialog" data-kind={kind}>
          {kind === "column" && (
            <>
              <Button variant="secondary" onClick={() => sort(column)}>
                <ArrowUp size={16} />{" "}
                {column === "priority"
                  ? "Od nejvyšší priority"
                  : column === "date"
                    ? "Od nejbližšího termínu"
                    : "Řadit vzestupně"}
              </Button>
              <Button variant="secondary" onClick={() => sort("-" + column)}>
                <ArrowDown size={16} />{" "}
                {column === "priority"
                  ? "Od nejnižší priority"
                  : column === "date"
                    ? "Od nejpozdějšího termínu"
                    : "Řadit sestupně"}
              </Button>
              {column === "title" && (
                <Field label="Hledat">
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </Field>
              )}
              {choices[filterKey] && (
                <Field label="Filtrovat">
                  <Select
                    options={options(choices[filterKey])}
                    value={filter[filterKey]}
                    onChange={(value) =>
                      setFilter({ ...filter, [filterKey]: value })
                    }
                  />
                </Field>
              )}
              {["project", "date"].includes(column) && (
                <button
                  onClick={() => {
                    setFilter({ ...filter, group: column });
                    collapse([]);
                    close();
                  }}
                >
                  Seskupit podle sloupce
                </button>
              )}
              <Button onClick={close}>Zobrazit · {visible.length}</Button>
            </>
          )}
          {kind === "filters" && (
            <div className="tc-fm">
              <div className="tc-fm-tabs" role="tablist" aria-label="Sekce filtrů">
                {[
                  ["filters", "Filtry"],
                  ["view", "Zobrazení"],
                  ["saved", "Pohledy"],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={filterTab === key}
                    className={filterTab === key ? "is-active" : ""}
                    onClick={() => setFilterTab(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="tc-fm-body">
                {filterTab === "filters" && (
                  <>
                    <div className="tc-fm-search-wrap">
                      <Search size={14} className="tc-fm-search-ico" aria-hidden="true" />
                      <input
                        type="search"
                        className="tc-fm-search"
                        placeholder="Hledat v úkolech…"
                        aria-label="Hledat v úkolech"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </div>

                    <div className="tc-fields">
                      {filterPrimaryKeys.map((key) => (
                        <Field
                          key={key}
                          label={key === "tag" ? "Štítek" : fields[key]}
                        >
                          <Select
                            value={filter[key].replace(/^-/, "")}
                            onChange={(v) => {
                              setFilter({ ...filter, [key]: v });
                              collapse([]);
                            }}
                            options={richOptions(key, choices[key])}
                          />
                        </Field>
                      ))}
                    </div>

                    <Field label={fields.minutes}>
                      <Select
                        value={filter.minutes}
                        onChange={(v) => {
                          setFilter({ ...filter, minutes: v });
                          collapse([]);
                        }}
                        options={richOptions("minutes", choices.minutes)}
                      />
                    </Field>

                    <button
                      type="button"
                      className={`tc-fm-toggle ${filter.stale ? "is-on" : ""}`}
                      role="switch"
                      aria-checked={!!filter.stale}
                      onClick={() =>
                        setFilter({ ...filter, stale: !filter.stale })
                      }
                    >
                      <span>Čekám alespoň tři dny od poslední změny</span>
                      <span className="tc-fm-switch" aria-hidden="true" />
                    </button>

                    {canEditContent && (
                      <button
                        type="button"
                        className="tc-fm-ai"
                        onClick={() => {
                          close();
                          window.dispatchEvent(new CustomEvent("openAiTriage"));
                        }}
                      >
                        <Sparkles size={14} aria-hidden="true" />
                        <span>Roztřídit s AI</span>
                      </button>
                    )}
                  </>
                )}

                {filterTab === "view" && (
                  <>
                    <div className="tc-fields">
                      <Field label={fields.group}>
                        <Select
                          value={filter.group}
                          onChange={(v) => {
                            setFilter({ ...filter, group: v });
                            collapse([]);
                          }}
                          options={richOptions("group", choices.group)}
                        />
                      </Field>
                      <Field label={fields.sort}>
                        <Select
                          value={filter.sort.replace(/^-/, "")}
                          onChange={(v) => {
                            setFilter({ ...filter, sort: v });
                            collapse([]);
                          }}
                          options={richOptions("sort", choices.sort)}
                        />
                      </Field>
                    </div>

                    <Field label="Vedle názvu na telefonu">
                      <Select
                        options={[
                          { value: "auto", label: "Automaticky · priorita, termín" },
                          ...options(columns),
                        ]}
                        value={prefs.mobile || "auto"}
                        onChange={(mobile) => save({ mobile })}
                      />
                    </Field>

                    <div className="tc-fm-group-label">Pořadí sloupců</div>
                    <div className="tc-fm-list">
                      {order.map((key, i) => (
                        <div className="tc-fm-list-row" key={key}>
                          <span>{columns[key]}</span>
                          <IconButton
                            icon={ArrowUp}
                            label={"Posunout výš · " + columns[key]}
                            disabled={!i}
                            onClick={() => {
                              const next = [...order];
                              next.splice(i, 1);
                              next.splice(i - 1, 0, key);
                              save({ order: next });
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {filterTab === "saved" && (
                  <>
                    <div className="tc-fm-group-label">Uložit aktuální pohled</div>
                    <div className="tc-fm-save-row">
                      <input
                        className="tc-fm-input"
                        placeholder="Název pohledu…"
                        aria-label="Název pohledu"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                      />
                      <button
                        type="button"
                        className="tc-fm-save-btn"
                        disabled={!name.trim()}
                        onClick={saveView}
                      >
                        Uložit
                      </button>
                    </div>

                    {compatible.length > 0 && !prefs.imported && (
                      <button
                        type="button"
                        className="tc-fm-ai"
                        onClick={() => {
                          const imported = compatible.map((v) => ({
                            title: v.label,
                            view: "list",
                            filter: {
                              ...defaults,
                              status: normalizeStatus(v.statusFilter || "active"),
                              priority: v.priorityFilter || "all",
                              project: v.projectFilter || "all",
                              tag: v.tagFilter || "all",
                              date: v.dateFilter || "all",
                              sort: v.sortBy || "default",
                            },
                          }));
                          save({
                            imported: true,
                            saved: [
                              ...(prefs.saved || []),
                              ...imported.filter(
                                (v) =>
                                  !prefs.saved?.some(
                                    (item) => item.title === v.title,
                                  ),
                              ),
                            ],
                          });
                        }}
                      >
                        Převzít původní pohledy · {compatible.length}
                      </button>
                    )}

                    <div className="tc-fm-group-label">Vaše pohledy</div>
                    {prefs.saved?.length ? (
                      <div className="tc-fm-list">
                        {prefs.saved.map((v) => (
                          <div key={v.title} className="tc-fm-list-row">
                            <button
                              type="button"
                              className="tc-fm-saved-open"
                              onClick={() => {
                                setFilter({ ...defaults, ...v.filter });
                                save({ view: v.view });
                                choose("");
                                collapse([]);
                                close();
                              }}
                            >
                              {v.title}
                            </button>
                            <IconButton
                              icon={X}
                              label="Odstranit pohled"
                              onClick={() =>
                                save({ saved: prefs.saved.filter((x) => x !== v) })
                              }
                            />
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="tc-fm-empty">Zatím nemáš uložené žádné pohledy.</p>
                    )}
                  </>
                )}
              </div>

              <div className="tc-fm-foot">
                <button type="button" className="tc-fm-reset" onClick={reset}>
                  Vymazat filtry
                </button>
                <button type="button" className="tc-fm-apply" onClick={close}>
                  Zobrazit · {visible.length}
                </button>
              </div>
            </div>
          )}
          {kind === "pick" && (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  save({ focus: null });
                  close();
                }}
              >
                Automatický výběr
              </Button>
              {candidates.map((t) => (
                <button
                  key={t.id}
                  onClick={() => {
                    save({ focus: t.id });
                    close();
                  }}
                >
                  {t.title}
                </button>
              ))}
            </>
          )}
          {task && kind !== "more" && kind !== "tags" && <strong>{task.title}</strong>}
          {kind === "focus" && task && (
            <>
              <FocusTimer storageKey={scope + ":" + task.id} />
              {step && (
                <Button
                  disabled={!canEditContent}
                  onClick={() =>
                    edit(task.id, (current) => ({
                      subtasks: current.subtasks.map((s) =>
                        s.id === step.id
                          ? { ...s, done: true, pinnedNext: false }
                          : s,
                      ),
                    }))
                  }
                >
                  Dokončit krok · {step.text}
                </Button>
              )}
              <Button variant="secondary" onClick={() => openDetail(task.id)}>
                Otevřít detail
              </Button>
            </>
          )}
          {kind === "more" && task && (
            <>
              <Field label="Název úkolu">
                <input
                  readOnly={!canEditContent}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </Field>
              {name.trim() !== task.title && (
                <Button
                  disabled={!name.trim() || busy}
                  onClick={() => apply({ title: name.trim() })}
                >
                  Uložit název
                </Button>
              )}
              <Button variant="secondary" onClick={() => openDetail(task.id)}>
                Otevřít detail
              </Button>
              <div>
                {lookup.project[task.projectId] || "Bez projektu"} ·{" "}
                {dateLabel(task.dueDate, today)} ·{" "}
                {lookup.person[task.assigneeUserId] || "Nepřiřazeno"}
              </div>
              {task.waitingFor && <p>{task.waitingFor}</p>}
              {canEditContent && (
                <>
                  <button onClick={() => apply({ starred: !task.starred })}>
                    <Star size={16} />
                    {task.starred ? "Odebrat z Top" : "Přidat do Top"}
                  </button>
                  <button
                    onClick={() => {
                      const copy = app.addTask({
                        title: "Kopie: " + task.title,
                        description: task.description,
                        priority: task.priority,
                        projectId: task.projectId,
                        tagIds: task.tagIds,
                        estimateMinutes: task.estimateMinutes,
                      });
                      if (copy) openDetail(copy.id);
                    }}
                  >
                    <Copy size={16} />
                    Duplikovat
                  </button>
                </>
              )}
            </>
          )}
          {["more", "bulk"].includes(kind) && canEditContent && (
            <>
              {[
                "status",
                "priority",
                "date",
                "project",
                "person",
                ...(task ? ["tags", "steps"] : []),
              ].map((key) => (
                <button key={key} onClick={() => open(key, task?.id)}>
                  {fields[key]} <ChevronDown size={15} />
                </button>
              ))}
              <button
                className="tc-danger"
                onClick={() => open("remove", task?.id)}
              >
                <Trash2 size={16} />
                Smazat
              </button>
            </>
          )}
          {kind === "remove" && (
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => apply(null)}
            >
              Přesunout do koše · {targets.length}
            </Button>
          )}
          {kind === "date" && (
            <>
              <input
                aria-label="Termín"
                type="date"
                onClick={openNativeDatePicker}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
              <div className="tc-summary">
                <button onClick={() => setDate(today)}>Dnes</button>
                <button onClick={() => setDate(shift(today, 1))}>Zítra</button>
                <button onClick={() => setDate("")}>Bez termínu</button>
              </div>
              <Button
                disabled={busy}
                onClick={() => apply({ dueDate: date || null })}
              >
                Uložit
              </Button>
            </>
          )}
          {["project", "person", "priority", "status"].includes(kind) &&
            options(kind === "status" ? labels(STATUSES) : choices[kind])
              .filter((o) => o.value !== "all")
              .map((o) => (
                <button
                  key={o.value}
                  disabled={busy}
                  onClick={() =>
                    apply({
                      [{ project: "projectId", person: "assigneeUserId" }[
                        kind
                      ] || kind]: ["inbox", "none"].includes(o.value)
                        ? null
                        : o.value,
                    })
                  }
                >
                  {o.label}
                </button>
              ))}
          {kind === "tags" && task && (
            <TagsPickerSheet
              task={task}
              tags={tags}
              canEditContent={canEditContent}
              onToggleTag={(tagId) =>
                edit(task.id, (current) => ({
                  tagIds: current.tagIds.includes(tagId)
                    ? current.tagIds.filter((id) => id !== tagId)
                    : [...current.tagIds, tagId],
                }))
              }
              onCreateTag={(name, chosenColor) => {
                if (!canEditContent) return;
                const trimmed = name.trim();
                if (!trimmed) return;
                const match = tags.find((tg) => tg.name.trim().toLowerCase() === trimmed.toLowerCase());
                if (match) {
                  if (!task.tagIds.includes(match.id)) {
                    edit(task.id, (current) => ({
                      tagIds: [...(current.tagIds || []), match.id],
                    }));
                  }
                  return;
                }
                const palette = [
                  "#e11d48", "#db2777", "#c084fc", "#6366f1", "#3b82f6",
                  "#06b6d4", "#14b8a6", "#10b981", "#f59e0b", "#f97316",
                ];
                const color = chosenColor || palette[Math.floor(Math.random() * palette.length)];
                const created = app.addTag({ name: trimmed, color });
                if (created?.id) {
                  edit(task.id, (current) => ({
                    tagIds: [...(current.tagIds || []), created.id],
                  }));
                }
              }}
              onDone={close}
            />
          )}
          {kind === "steps" && task && (
            <>
              {canEditContent && (
                <div className="tc-steps-add">
                  <input
                    value={newStep}
                    onChange={(e) => setNewStep(e.target.value)}
                    onKeyDown={(e) => {
                      const text = newStep.trim();
                      if (e.key === "Enter" && text) {
                        e.preventDefault();
                        edit(task.id, (current) => ({
                          subtasks: [
                            ...(current.subtasks || []),
                            { id: uuid4(), text, done: false },
                          ],
                        }));
                        setNewStep("");
                      }
                    }}
                    placeholder="Nový podúkol…"
                    aria-label="Nový podúkol"
                  />
                  <button
                    type="button"
                    className="tc-steps-add-btn"
                    aria-label="Přidat podúkol"
                    disabled={!newStep.trim()}
                    onClick={() => {
                      const text = newStep.trim();
                      if (!text) return;
                      edit(task.id, (current) => ({
                        subtasks: [
                          ...(current.subtasks || []),
                          { id: uuid4(), text, done: false },
                        ],
                      }));
                      setNewStep("");
                    }}
                  >
                    <Plus size={18} />
                  </button>
                </div>
              )}
              <div className="tc-steps-list">
                {task.subtasks.map((s) => (
                  <label key={s.id} className="tc-step-row" data-done={s.done || undefined}>
                    <input
                      type="checkbox"
                      checked={s.done}
                      disabled={!canEditContent}
                      onChange={() =>
                        edit(task.id, (current) => ({
                          subtasks: current.subtasks.map((item) =>
                            item.id === s.id
                              ? { ...item, done: !item.done }
                              : item,
                          ),
                        }))
                      }
                    />
                    <span>{s.text}</span>
                  </label>
                ))}
              </div>
              <Button onClick={() => openDetail(task.id)}>
                Otevřít detail úkolu
              </Button>
            </>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
      </Dialog>
    </DesignRoot>
  );
}
