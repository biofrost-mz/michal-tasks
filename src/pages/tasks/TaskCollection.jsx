import { useEffect, useState, useMemo } from "react";
import {
  List,
  LayoutGrid,
  Table2,
  SlidersHorizontal,
  SquareCheck,
  Plus,
  ChevronDown,
  CalendarDays,
  Check,
  AlarmClock,
  ArrowUp,
  ArrowDown,
  Star,
  Copy,
  Tag,
  Trash2,
  Sparkles,
  Search,
  X,
} from "lucide-react";
import { useApp } from "../../context/AppContext.jsx";
import { DesignRoot } from "../../design/DesignRoot.jsx";
import { Dialog, Field, Select, IconButton } from "../../design/Controls.jsx";
import { Button } from "../../components/ui/index.js";
import QuickAdd from "../../components/QuickAdd.jsx";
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
  const [newTagQuery, setNewTagQuery] = useState("");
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
    setNewTagQuery("");
    show({ kind, id });
  };
  const close = () => { setNewStep(""); setNewTagQuery(""); show(null); };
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
          <div className="tc-tabs">
            {Object.entries(tabs).map(([key, label]) => (
              <button
                key={key}
                aria-pressed={key === filter.status}
                onClick={() => setTab(key)}
              >
                {label}
                <small>
                  {base.filter((t) => fitsStatus(t, key, today)).length}
                </small>
              </button>
            ))}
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
            <>
              <Field label="Hledat v úkolech">
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </Field>
              <div className="tc-fields">
                {Object.entries(choices).map(([key, dict]) => (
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
                      options={options(dict)}
                    />
                  </Field>
                ))}
              </div>
              <label>
                <input
                  type="checkbox"
                  checked={filter.stale}
                  onChange={(e) =>
                    setFilter({ ...filter, stale: e.target.checked })
                  }
                />{" "}
                Čekám alespoň tři dny od poslední změny
              </label>
              <details>
                <summary>Sloupce a mobilní seznam</summary>
                <Field label="Vedle názvu na telefonu">
                  <Select
                    options={[{ value: "auto", label: "Automaticky · priorita, termín pod názvem" }, ...options(columns)]}
                    value={prefs.mobile || "auto"}
                    onChange={(mobile) => save({ mobile })}
                  />
                </Field>
                {order.map((key, i) => (
                  <div className="tc-summary" key={key}>
                    {columns[key]}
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
              </details>
              <details>
                <summary>Uložené pohledy</summary>
                {compatible.length > 0 && !prefs.imported && (
                  <Button
                    variant="secondary"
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
                  </Button>
                )}
                {prefs.saved?.map((v) => (
                  <div key={v.title} className="tc-summary">
                    <button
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
                <Field label="Název pohledu">
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </Field>
                <Button disabled={!name.trim()} onClick={saveView}>
                  Uložit pohled
                </Button>
              </details>
              {canEditContent && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    close();
                    window.dispatchEvent(new CustomEvent("openAiTriage"));
                  }}
                >
                  <Sparkles size={16} />
                  Roztřídit s AI
                </Button>
              )}
              <div className="tc-summary tc-filter-actions">
                <Button variant="ghost" onClick={reset}>
                  Vymazat filtry
                </Button>
                <Button onClick={close}>Zobrazit · {visible.length}</Button>
              </div>
            </>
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
          {task && kind !== "more" && <strong>{task.title}</strong>}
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
          {kind === "tags" && task && (() => {
            const trimmedTag = newTagQuery.trim();
            const normalizedTag = trimmedTag.toLowerCase();
            const filteredTags = normalizedTag
              ? tags.filter((tg) => tg.name.toLowerCase().includes(normalizedTag))
              : tags;
            const exactTag =
              trimmedTag &&
              tags.some((tg) => tg.name.trim().toLowerCase() === normalizedTag);
            const createTagQuick = () => {
              if (!trimmedTag || !canEditContent) return;
              const match = tags.find((tg) => tg.name.trim().toLowerCase() === normalizedTag);
              if (match) {
                if (!task.tagIds.includes(match.id)) {
                  edit(task.id, (current) => ({
                    tagIds: [...(current.tagIds || []), match.id],
                  }));
                }
              } else {
                const palette = [
                  "#e11d48", "#db2777", "#c084fc", "#6366f1", "#3b82f6",
                  "#06b6d4", "#14b8a6", "#10b981", "#f59e0b", "#f97316",
                ];
                const color = palette[Math.floor(Math.random() * palette.length)];
                const created = app.addTag({ name: trimmedTag, color });
                if (created?.id) {
                  edit(task.id, (current) => ({
                    tagIds: [...(current.tagIds || []), created.id],
                  }));
                }
              }
              setNewTagQuery("");
            };
            return (
              <div className="tc-tags-modal">
                <input
                  type="search"
                  className="tc-tag-search"
                  value={newTagQuery}
                  onChange={(e) => setNewTagQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && trimmedTag && !exactTag && canEditContent) {
                      e.preventDefault();
                      createTagQuick();
                    }
                  }}
                  placeholder="Hledat nebo vytvořit štítek…"
                  aria-label="Hledat nebo vytvořit štítek"
                />
                <div className="tc-tag-list" role="listbox" aria-multiselectable="true">
                  {trimmedTag && !exactTag && canEditContent && (
                    <button
                      type="button"
                      className="tc-tag-row is-create"
                      onClick={createTagQuick}
                    >
                      <Plus size={16} aria-hidden="true" />
                      <span>Vytvořit štítek „{trimmedTag}“</span>
                    </button>
                  )}
                  {filteredTags.length > 0 ? (
                    filteredTags.map((tag) => {
                      const active = task.tagIds.includes(tag.id);
                      return (
                        <button
                          key={tag.id}
                          type="button"
                          role="option"
                          aria-selected={active}
                          disabled={!canEditContent}
                          className={`tc-tag-row ${active ? "is-selected" : ""}`}
                          onClick={() =>
                            edit(task.id, (current) => ({
                              tagIds: current.tagIds.includes(tag.id)
                                ? current.tagIds.filter((id) => id !== tag.id)
                                : [...current.tagIds, tag.id],
                            }))
                          }
                        >
                          <Tag
                            size={16}
                            style={{ color: tag.color || "var(--zt-action)", flexShrink: 0 }}
                            aria-hidden="true"
                          />
                          <span>{tag.name}</span>
                          {active && <Check size={16} className="tc-tag-check" aria-hidden="true" />}
                        </button>
                      );
                    })
                  ) : (
                    <p className="tc-tag-empty">
                      {trimmedTag
                        ? "Žádný odpovídající štítek."
                        : "V prostoru zatím nejsou žádné štítky."}
                    </p>
                  )}
                </div>
                <div className="tc-tag-foot">
                  {canEditContent && task.tagIds.length > 0 ? (
                    <button
                      type="button"
                      className="tc-tag-clear"
                      onClick={() => edit(task.id, { tagIds: [] })}
                    >
                      Zrušit výběr
                    </button>
                  ) : (
                    <span />
                  )}
                  <button type="button" className="tc-primary-pill" onClick={close}>
                    Hotovo
                  </button>
                </div>
              </div>
            );
          })()}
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
