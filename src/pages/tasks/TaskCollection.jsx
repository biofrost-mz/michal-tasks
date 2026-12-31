import { useTagMarks } from "../tags/useTagMarks.js";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Columns3, Layers, LayoutGrid, List, ListFilter, Rows3, Search, SquareCheck, Table2, Trash2, X } from "lucide-react";
import { tasksKey } from "../../sync/keys.js";
import { usePrefsReload } from "../../sync/usePreferenceSync.js";
import { useApp } from "../../context/AppContext.jsx";
import { DesignRoot } from "../../design/DesignRoot.jsx";
import { Dialog, IconButton } from "../../design/Controls.jsx";
import { Button } from "../../components/ui/index.js";
import QuickAdd from "../../components/QuickAdd.jsx";
import { useToast } from "../../components/Toast.jsx";
import PageLoading from "../../components/states/PageLoading.jsx";
import { useTaskKeyboard } from "../../hooks/useTaskKeyboard.js";
import { formatDateKey } from "../../locale.js";
import { STATUS_SHORT } from "../../constants.js";
import { triggerConfettiBurst } from "../../utils.js";
import { usePlanner } from "../plan/usePlanner.js";
import { fmt, tasksCount } from "../plan/model.js";
import { boardColumns, dayBoard, dropOn, groupBy, inTab, levelDay, place, spreadOut } from "./board.js";
import { columnOrder, defaults, matches, shift } from "./collection.js";
import { TaskHero, useFocus } from "./TaskHero.jsx";
import { TaskGroups } from "./TaskGroups.jsx";
import { TaskBoard } from "./TaskBoard.jsx";
import { TaskTable } from "./TaskTable.jsx";
import { QuickPanel, QuickWindow } from "./QuickTask.jsx";
import { FiltersWindow, OptionsWindow, ViewWindow, filterSummary, groupOptions } from "./TaskFilters.jsx";
import { TaskPick } from "./TaskPick.jsx";
import "./collection.css";
import "./my-tasks.css";

const views = [
  { value: "list", label: "Seznam", icon: List },
  { value: "cards", label: "Karty", icon: LayoutGrid },
  { value: "board", label: "Nástěnka", icon: Columns3 },
  { value: "table", label: "Tabulka", icon: Table2 },
];
const viewOptions = views.map(({ icon: _Icon, ...v }) => ({ ...v, icon: <_Icon /> }));
const tabs = { active: "Vše", today: "Dnes", waiting: "Čekám", done: "Hotovo" };
const natural = { list: "when", cards: "when", board: "state", table: "when" };
const PAGE = 100;
const PANEL_FROM = 1040;

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
const normalizeStatus = (value) => (value === "wait" ? "waiting" : value);
const focusQuick = () => document.querySelector(".tc-quick input[name=quick-add-task]")?.focus();
const flip = (list, item) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

import {useGraph} from "../../insights/Dependencies.jsx";
import {useFinishCheck} from "../../work/Flow.jsx";
export default function TaskCollection() {
  const app = useApp();
  const checkFinish=useFinishCheck(app,useGraph(app));
  const { tasks, projects, tags, workspaceMembers, userId, activeWorkspaceId, canEditContent: can, search, setSearch, dashFilter, setDashFilter, tasksPageFilter, setTasksPageFilter } = app;
  const phone = app.isMobile;
  const toast = useToast();
  const planner = usePlanner(app);
  const { plan } = planner;
  const scope = tasksKey(userId, activeWorkspaceId);
  const [prefs, setPrefs] = useState(() => read(scope, {}));
  usePrefsReload(scope, () => setPrefs(read(scope, {})));
  const save = (patch) => {
    const value = { ...prefs, ...patch };
    setPrefs(value);
    try {
      localStorage.setItem(scope, JSON.stringify(value));
    } catch {
      /* Session only */
    }
  };
  const [filter, setFilter] = useState({ ...defaults, status: normalizeStatus(tasksPageFilter || "active") });
  const [tableSort, setTableSort] = useState("default");
  const [dialog, setDialog] = useState(null);
  const [collapsed, setCollapsed] = useState([]);
  const [selection, select] = useState(null);
  const [focused, setFocused] = useState(null);
  const [selected, setSelected] = useState(null);
  const [quick, setQuick] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [wide, setWide] = useState(false);
  const [clockNow, setNow] = useState(() => new Date());
  const root = useRef(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  useLayoutEffect(() => {
    if (!root.current) return undefined;
    const watch = new ResizeObserver(([entry]) => setWide(entry.contentRect.width >= PANEL_FROM));
    watch.observe(root.current);
    return () => watch.disconnect();
  }, []);
  const today = formatDateKey(clockNow), now = clockNow.getHours() * 60 + clockNow.getMinutes();
  const view = natural[prefs.view] ? prefs.view : "list";
  const by = prefs.by?.[view] || natural[view];
  const order = columnOrder(prefs.order);
  const sort = view === "table" ? tableSort : filter.sort;
  const tagMarks = useTagMarks();
  const lookup = useMemo(() => ({
    project: Object.fromEntries(projects.map((p) => [p.id, p.name])),
    tag: Object.fromEntries(tags.map((t) => [t.id, t.name])),
    person: Object.fromEntries(workspaceMembers.map((m) => [m.userId, m.displayName || m.email || "Člen prostoru"])),
  }), [projects, tags, workspaceMembers]);
  const projectMap = useMemo(() => Object.fromEntries(projects.map((p) => [p.id, p])), [projects]);

  useEffect(() => {
    if (!dashFilter && (!tasksPageFilter || tasksPageFilter === "active")) return;
    const f = dashFilter || {};
    // Shell requests replace any previous local filters.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- požadavek přichází z obalu aplikace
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
    setCollapsed([]);
    select(null);
    setDashFilter(null);
    setTasksPageFilter("active");
  }, [dashFilter, tasksPageFilter, setDashFilter, setTasksPageFilter]);
  useEffect(() => {
    const reveal = () => { setQuick(true); focusQuick(); };
    window.addEventListener("focusQuickAdd", reveal);
    return () => window.removeEventListener("focusQuickAdd", reveal);
  }, []);

  // Políčko jde zaměřit až po vykreslení, dřív je schované.
  useEffect(() => { if (quick) focusQuick(); }, [quick]);

  const base = tasks.filter((t) => matches(t, filter, today, search, lookup));
  const at = (t) => place(t, plan, today);
  // Nástěnka má sloupec i pro hotové, záložky na ní proto nejsou.
  const tab = view === "board" && tabs[filter.status] ? "all" : filter.status;
  const visible = base.filter((t) => inTab(t, tab, at(t)));
  const summary = filterSummary(app, filter);
  const activeCount = Object.keys(defaults).filter((k) => !["status", "sort"].includes(k) && filter[k] !== defaults[k]).length;
  const day = dayBoard(tasks, plan, today, now);
  const next = tasks.find((t) => t.id === day.next) || null;
  const context = { plan, today, now, projects, lookup, sort };
  // Úkol na řadě je v hlavní ploše, v seznamu by byl dvakrát.
  const solo = next && by === "when" && ["list", "cards"].includes(view) && ["active", "today"].includes(tab) && !summary.length && !selection;
  let groups;
  if (view === "table") groups = sort === "default" ? groupBy(visible, "when", context) : groupBy(visible, "none", context);
  else if (view === "board") groups = boardColumns(visible, by, context);
  else {
    groups = groupBy(solo ? visible.filter((t) => t.id !== day.next) : visible, by, context);
    if (solo) {
      const i = groups.findIndex((g) => g.key === "today");
      if (i >= 0) groups[i] = { ...groups[i], label: "Dnes ještě" };
      else if (can) groups.splice(groups[0]?.key === "late" ? 1 : 0, 0, { key: "today", label: "Dnes ještě", items: [], minutes: 0 });
    }
  }
  const rows = groups.filter((g) => !collapsed.includes(g.key) || ["board", "table"].includes(view)).flatMap((g) => g.items);
  const chosen = visible.filter((t) => selection?.includes(t.id));
  const panel = view === "list" && wide && !phone && !selection;
  const shownTask = panel ? visible.find((t) => t.id === selected) || (solo ? next : null) || rows[0] || null : null;
  const focusId = rows.some((t) => t.id === focused) ? focused : null;

  const close = () => setDialog(null);
  const ask = (kind, id) => setDialog({ kind, id });
  const open = (id) => { if (panel) setSelected(id); else ask("quick", id); };
  const toggle = (id) => select((old) => flip(old || [], id));
  const resetLists = () => { setCollapsed([]); select(null); setLimit(PAGE); };
  const reset = () => { setFilter(defaults); setTableSort("default"); setSearch(""); resetLists(); };
  const undoToast = (title, run) => toast({ title, action: { label: "Vrátit", run } }, "success");

  // Vrací počet úkolů, které se nepodařilo uložit.
  async function apply(targets, patch, title) {
    const before = targets.map((t) => Object.fromEntries(Object.keys(patch).map((k) => [k, t[k] ?? null])));
    const results = await Promise.allSettled(targets.map((t) => app.updateTask(t.id, patch, { silent: !!title })));
    const failed = targets.filter((_, i) => results[i].status === "rejected" || results[i].value?.ok === false);
    if (failed.length && targets.length > 1) select(failed.map((t) => t.id));
    if (!failed.length && title) undoToast(title, () => targets.forEach((t, i) => app.updateTask(t.id, before[i], { silent: true })));
    return failed.length;
  }
  async function finish(t, e) {
    if (!can) return;
    if (t.status === "done") { apply([t], { status: "todo" }, "Zpátky mezi aktivními"); return; }
    if(!await checkFinish(t))return;
    if (e) triggerConfettiBurst(e);
    if (focus.run?.id === t.id) focus.toggle(t.id);
    apply([t], { status: "done" }, "Hotovo");
  }
  const setStatus = (t, status, e) => (status === "done" ? finish(t, e) : app.updateTask(t.id, { status }, { silent: true }));
  const focus = useFocus(scope + ":focus", (id) => {
    navigator.vibrate?.([80, 60, 80]);
    toast(`25 minut je pryč · ${tasks.find((t) => t.id === id)?.title || "Soustředění"}`, "success");
  });
  const actions = {
    toToday: (list) => planner.schedule(list.map((t) => ({ id: t.id, date: today })), { title: `${tasksCount(list.length)} · Dnes` }),
    spread: (list) => {
      const changes = spreadOut(tasks, plan, today).filter((c) => list.some((t) => t.id === c.id));
      if (!changes.length) { toast("V příštích dnech není volno", "info"); return; }
      planner.schedule(changes.map(({ id, date }) => ({ id, date })), { title: "Rozplánováno · " + tasksCount(changes.length) });
    },
    level: () => {
      const moved = levelDay(tasks, plan, today, now);
      if (!moved.length) { toast("Dnešní úkoly nejde přesunout", "info"); return; }
      const target = moved[0].date === shift(today, 1) ? "zítra" : fmt(moved[0].date);
      planner.schedule(moved.map(({ id, date }) => ({ id, date })), { title: `${moved.length === 1 ? moved[0].title : tasksCount(moved.length)} → ${target}` });
    },
  };
  function addToday(title) {
    const added = app.addTask({ title }, { silent: true, recover: true });
    if (added) planner.schedule([{ id: added.id, date: today }]);
  }
  function drop(t, key) {
    const change = dropOn(by, key, t, today);
    if (!change) return;
    if (change.ask) { ask("plan", t.id); return; }
    const title = groups.find((g) => g.key === key)?.label || "Přesunuto";
    if (change.patch?.status === "done") { finish(t); return; }
    if ("date" in change) planner.schedule([{ id: t.id, date: change.date }], { title, patches: change.patch ? { [t.id]: change.patch } : {} });
    else apply([t], change.patch, title);
  }
  async function remove(targets) {
    close();
    const results = await Promise.allSettled(targets.map((t) => app.deleteTask(t.id)));
    const failed = targets.filter((_, i) => results[i].status === "rejected" || results[i].value?.ok === false);
    if (targets.length > 1 || selection) select(failed.length ? failed.map((t) => t.id) : null);
  }
  const edit = (id, patch) => can && app.updateTask(id, patch);
  useTaskKeyboard({
    tasks: rows,
    focusedId: focusId,
    setFocusedId: (id) => {
      setFocused(id);
      if (panel) setSelected(id);
      document.querySelector('.mu-page [data-task="' + CSS.escape(id) + '"]')?.scrollIntoView({ block: "nearest" });
    },
    onOpen: app.setTaskDetail,
    onStatusChange: (id) => { const t = tasks.find((x) => x.id === id); if (t) finish(t); },
    onStar: (id) => edit(id, (current) => ({ starred: !current.starred })),
    onPriorityChange: (id, priority) => edit(id, { priority }),
    onSnooze: (id, n) => { if (can) planner.schedule([{ id, date: shift(today, n) }], { title: n ? "Naplánováno · " + fmt(shift(today, n)) : "Naplánováno · dnes" }); },
    onToggleSelect: (id) => can && toggle(id),
  });

  const ctx = {
    app, tagMarks, can, phone, planner, today, by, at, lookup, projects: projectMap, team: workspaceMembers.length > 1, starts: day.starts,
    selection, focused: focusId, selected: panel ? shownTask?.id : null, open, toggle, ask, finish, setStatus, apply,
  };
  const dialogTask = tasks.find((t) => t.id === dialog?.id);
  const kind = dialog?.kind;
  const targets = kind === "bulk" ? chosen : dialogTask ? [dialogTask] : [];
  const pickProps = { app, planner, today };
  const setTab = (status) => { setFilter({ ...filter, status }); resetLists(); };
  const pickView = (value) => { save({ view: value }); resetLists(); };
  const pickBy = (value) => { save({ by: { ...prefs.by, [view]: value } }); setCollapsed([]); };
  const current = views.find((v) => v.value === view), _ViewIcon = current.icon;
  const table = view === "table" ? groups.flatMap((g) => g.items) : [];

  return (
    <DesignRoot settings={app.uiSettings} className="tc-root">
      <div className="mu-page" data-view={view} data-phone={phone || undefined} ref={root}>
        <TaskHero {...{ day, next, ctx, focus }} filters={activeCount > 0} onFilter={() => ask("filters")} />
        <div className="mu-tools">
          {view === "board" ? <h2 className="mu-view-name"><_ViewIcon aria-hidden="true" />{current.label}</h2> : (
            <div className="mu-tabs" role="group" aria-label="Které úkoly">
              {Object.entries(tabs).map(([key, label]) => (
                <button type="button" key={key} aria-pressed={key === filter.status} onClick={() => setTab(key)}>{label}<b>{base.filter((t) => inTab(t, key, at(t))).length}</b></button>
              ))}
            </div>
          )}
          {phone ? (
            <button type="button" className="mu-view" aria-label={"Zobrazení: " + current.label} onClick={() => ask("view")}><_ViewIcon /><ChevronDown className="mu-chev" /></button>
          ) : <>
            <div className="mu-views" role="group" aria-label="Zobrazení">
              {views.map(({ value, label, icon: _Icon }) => <button type="button" key={value} aria-pressed={view === value} onClick={() => pickView(value)}><_Icon aria-hidden="true" /><span>{label}</span></button>)}
            </div>
            {view === "table"
              ? <button type="button" className="mu-act" aria-pressed={!!prefs.dense} onClick={() => save({ dense: !prefs.dense })}><Rows3 aria-hidden="true" />Hustě</button>
              : <button type="button" className="mu-act" data-on={by !== natural[view] || undefined} onClick={() => ask("view")}><Layers aria-hidden="true" />Podle: {groupOptions.find((o) => o.value === by)?.label}</button>}
            {can && <button type="button" className="mu-act" aria-pressed={!!selection} onClick={() => select(selection ? null : [])}><SquareCheck aria-hidden="true" />{selection ? "Zrušit" : "Vybrat"}</button>}
            <button type="button" className="mu-act" data-on={activeCount || undefined} onClick={() => ask("filters")}><ListFilter aria-hidden="true" />Filtry{activeCount > 0 && " · " + activeCount}</button>
          </>}
        </div>
        {can && (
          <div className="tc-quick" hidden={!quick}>
            <QuickAdd defaultDueDate={null} />
            <IconButton icon={X} label="Skrýt rychlé přidání" onClick={() => setQuick(false)} />
          </div>
        )}
        {(summary.length > 0 || !tabs[filter.status]) && (
          <div className="mu-summary">
            <span>{[...summary, !tabs[filter.status] && (filter.status === "all" ? "Vše i s hotovými" : STATUS_SHORT[filter.status])].filter(Boolean).join(" · ")}</span>
            <button type="button" onClick={reset}>Zrušit filtry<X aria-hidden="true" /></button>
          </div>
        )}
        {selection && (
          <div className="mu-summary mu-selecting">
            <button type="button" onClick={() => select(visible.map((t) => t.id))}>Vybrat vše</button>
            {phone && <button type="button" onClick={() => select(null)}>Zrušit</button>}
            <Button disabled={!chosen.length} onClick={() => ask("bulk")}>Upravit výběr · {chosen.length}</Button>
          </div>
        )}
        {!app.loaded ? <PageLoading label="Načítám úkoly…" /> : !visible.length && !groups.length ? (
          <div className="tc-empty">
            <Search />
            <b>Žádné úkoly v tomto pohledu</b>
            {tasks.length > 0 && <Button variant="secondary" onClick={reset}>Zobrazit aktivní</Button>}
          </div>
        ) : view === "board" ? <TaskBoard key={by} groups={groups} ctx={ctx} onDrop={drop} />
          : view === "table" ? <>
            <TaskTable rows={table.slice(0, limit)} ctx={ctx} order={order} sort={sort} onSort={setTableSort} dense={!phone && prefs.dense} />
            {table.length > limit && <button type="button" className="mu-add" onClick={() => setLimit(limit + PAGE)}>Zobrazit další {Math.min(PAGE, table.length - limit)}</button>}
          </> : (
            <div className="mu-columns" data-panel={panel || undefined}>
              <div>
                <TaskGroups {...{ groups, ctx, collapsed, actions }} cards={view === "cards"} over={day.over} onCollapse={(key) => setCollapsed(flip(collapsed, key))}
                  onAdd={can && !summary.length && ["active", "today"].includes(tab) ? addToday : null} />
              </div>
              {panel && <QuickPanel task={shownTask} ctx={ctx} />}
            </div>
          )}
      </div>
      {kind === "quick" && dialogTask && <QuickWindow task={dialogTask} ctx={ctx} onClose={close} />}
      {kind === "filters" && (
        <FiltersWindow {...{ app, prefs, save, view, by, order }} filter={{ ...filter, sort }} count={visible.length} onReset={reset} onClose={close}
          setFilter={({ sort: value, ...rest }) => { setCollapsed([]); setTableSort(view === "table" ? value : tableSort); setFilter({ ...rest, sort: view === "table" ? filter.sort : value }); }} />
      )}
      {kind === "view" && <ViewWindow phone={phone} views={viewOptions} view={view} by={by} onClose={close} onView={(v) => { pickView(v); close(); }} onBy={(v) => { pickBy(v); close(); }}
        onSelect={can ? () => { select([]); close(); } : null} />}
      {["more", "bulk"].includes(kind) && targets.length > 0 && (
        <OptionsWindow task={dialogTask} count={targets.length} onClose={close} onAsk={(pick) => setDialog({ ...dialog, pick })}
          onFull={() => { close(); app.setTaskDetail(dialogTask.id); }}
          onTop={() => { close(); edit(dialogTask.id, { starred: !dialogTask.starred }); }}
          onCopy={() => {
            close();
            const { title, description, priority, projectId, tagIds, estimateMinutes } = dialogTask;
            const copy = app.addTask({ title: "Kopie: " + title, description, priority, projectId, tagIds, estimateMinutes }, { recover: true });
            if (copy) app.setTaskDetail(copy.id);
          }}>
          {dialog.pick === "remove" ? (
            <Dialog open title="Přesunout do koše?" onClose={() => setDialog({ ...dialog, pick: null })}>
              <Button variant="danger" onClick={() => remove(targets)}><Trash2 size={16} aria-hidden="true" />Přesunout do koše · {targets.length}</Button>
            </Dialog>
          ) : dialog.pick && (
            <TaskPick kind={dialog.pick} tasks={targets} {...pickProps} apply={(patch, title) => apply(targets, patch, title)}
              onClose={() => setDialog((d) => d && { ...d, pick: null })} onDone={() => { close(); if (kind === "bulk") select(null); }} />
          )}
        </OptionsWindow>
      )}
      {dialogTask && !["quick", "more"].includes(kind) && <TaskPick key={kind + dialogTask.id} kind={kind} tasks={[dialogTask]} {...pickProps} apply={(patch, title) => apply([dialogTask], patch, title)} onClose={close} />}
    </DesignRoot>
  );
}
