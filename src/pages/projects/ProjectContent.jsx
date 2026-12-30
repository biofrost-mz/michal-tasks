import { Communication } from "../../communication/Communication.jsx";
import {ProjectBrief} from "./ProjectBrief.jsx";
import ContextPanel from "../../insights/ContextPanel.jsx";
import { LinkedContacts } from "../tags/Directory.jsx";
import { useTagMarks } from "../tags/useTagMarks.js";
import { Glyph } from "../tags/Elements.jsx";
import { ProjectGlyph } from "../../components/pickers/pickers.jsx";
import { useAppearance } from "../../sync/useAppearance.js";
import { readNotePrefs, notesKey } from "../notes/model.js";
import { NoteMark, noteCover } from "../notes/Cover.jsx";
import { useState, useRef, useEffect, useLayoutEffect } from "react";
import {
  CalendarDays,
  List,
  Columns3,
  StickyNote,
  Sparkles,
  Plus,
  Clock,
  Pin,
  GripVertical,
  ArrowDown,
  ArrowUp,
  Search,
  Undo2,
  ChevronDown,
  Check,
  ArrowRight,
  Tags,
} from "lucide-react";
import QuickAdd from "../../components/QuickAdd.jsx";
import { DateField } from "../../design/Calendar.jsx";
import ProjectAssistant from "./ProjectAssistant.jsx";
import {
  getRelatedNotes,
  getNoteTaskIds,
  getNoteProjectIds,
  stripNotePlainText,
} from "../../services/noteRelationsService.js";
import { Select, IconButton } from "../../design/Controls.jsx";
import { Button } from "../../components/ui/index.js";
import { STATUSES, STATUS_KEYS, PRIORITIES } from "../../constants.js";
import {
  PriorityGlyph,
  StatusGlyph,
} from "../../components/tasks/TaskDetailControls.jsx";
import { formatEstimate } from "../../utils/taskDetailFields.js";
import { dateLabel, fold } from "../tasks/collection.js";
import { begin } from "./drag.js";

export function Due({ task: t, today, onClick }) {
  const date = t.dueDate;
  const Element = onClick ? "button" : "small";
  return (
    <Element
      className={onClick ? "pj-due pj-meta-action" : "pj-due"}
      {...(onClick ? { type: "button", onClick, "aria-label": "Termín · " + t.title } : {})}
      data-empty={!date || undefined}
      data-when={
        date && t.status !== "done"
          ? date < today
            ? "late"
            : date === today
              ? "today"
              : ""
          : ""
      }
    >
      <CalendarDays size={13} />
      {dateLabel(date, today)}
    </Element>
  );
}
function Add({ app, p, status = "todo", close }) {
  const [title, setTitle] = useState(""),
    [date, setDate] = useState(""),
    [busy, setBusy] = useState(false);
  async function save(e) {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    const result = await app.addTask({
      title: title.trim(),
      projectId: p.id,
      dueDate: date || null,
      status,
    }, { recover: true })?.persistPromise;
    setBusy(false);
    if (result?.ok) {
      setTitle("");
      setDate("");
      close?.();
    }
  }
  return (
    <form
      className="pj-add"
      onSubmit={save}
      onKeyDown={(e) => {
        if (e.key === "Escape") close?.();
      }}
    >
      <Plus size={17} className="pj-add-lead" aria-hidden="true" />
      <input
        aria-label="Nový úkol"
        placeholder="Přidat úkol do projektu…"
        value={title}
        disabled={busy}
        onChange={(e) => setTitle(e.target.value)}
      />
      <DateField compact label="Termín" placeholder="Termín" clearLabel="Bez termínu" value={date} onChange={setDate} disabled={busy} />
      <Button
        type="submit"
        aria-label="Přidat úkol"
        disabled={!title.trim()}
        loading={busy}
      >
        <Plus size={18} />
      </Button>
    </form>
  );
}
const choices = {
  status: STATUS_KEYS.map((value) => ({
    value,
    label: (
      <span className="td-option-label" data-status={value}>
        <StatusGlyph status={value} />
        {STATUSES[value].label}
      </span>
    ),
  })),
  priority: ["none", ...Object.keys(PRIORITIES)].map((value) => ({
    value,
    label: (
      <span className="td-option-label" data-priority={value}>
        <PriorityGlyph priority={value === "none" ? null : value} />
        {PRIORITIES[value]?.label || "Bez priority"}
      </span>
    ),
  })),
};
function Picker({ t, field, disabled, change, labeled = false }) {
  const status = field === "status";
  const label = status
    ? STATUSES[t.status]?.label
    : PRIORITIES[t.priority]?.label || "Bez priority";
  return (
    <span
      className="pj-pick"
      data-labeled={labeled || undefined}
      title={label}
      aria-label={disabled ? label : undefined}
      role={disabled ? "img" : undefined}
    >
      {status ? (
        <StatusGlyph status={t.status} />
      ) : (
        <PriorityGlyph priority={t.priority} size={15} />
      )}
      {labeled && <span className="pj-priority-label">{label}</span>}
      {labeled && !disabled && (
        <ChevronDown className="pj-priority-chevron" size={13} />
      )}
      {!disabled && (
        <Select
          aria-label={
            (status ? "Stav" : "Priorita") + " · " + t.title + " · " + label
          }
          value={t[field] || "none"}
          onChange={(v) => change(v === "none" ? null : v)}
          options={choices[field]}
        />
      )}
    </span>
  );
}
const columns = ["Úkol", "Priorita", "Termín", "Odhad", "Štítky"];
const byPosition = (a, b) =>
  a.position - b.position || a.id.localeCompare(b.id);
function Tasks({ p, app, today, board, boardRef }) {
  const marks = useTagMarks();
  const [sort, setSort] = useState(2),
    [desc, setDesc] = useState(false),
    [adding, setAdding] = useState(""),
    [busy, setBusy] = useState(false),
    [undo, setUndo] = useState(null);
  const drag = useRef(),
    mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      drag.current?.();
    };
  }, []);
  const tasks = [...p.tasks].sort(byPosition);
  const lanes = Object.fromEntries(
    STATUS_KEYS.map((k) => [k, tasks.filter((t) => t.status === k)]),
  );
  const disabled = !app.canEditContent || busy;
  async function move(t, status, before, reverse = false) {
    if (disabled || !t) return;
    const lane = lanes[status].filter((x) => x.id !== t.id);
    const index = before ? lane.findIndex((x) => x.id === before) : lane.length;
    const from = lanes[t.status].findIndex((x) => x.id === t.id);
    if (index < 0 || from < 0 || (t.status === status && from === index))
      return;
    setBusy(true);
    try {
      let result;
      if (t.status === status) {
        lane.splice(index, 0, t);
        result = await app.reorderTasks(lane);
      } else {
        const a = Number(lane[index - 1]?.position),
          b = Number(lane[index]?.position);
        let position = !index
          ? lane.length
            ? b - 1000
            : 1000
          : index === lane.length
            ? a + 1000
            : Math.floor((a + b) / 2);
        if (!Number.isSafeInteger(position) || position <= a || position >= b) {
          const ok = await app.reorderTasks(lane);
          if (!ok?.ok || !mounted.current) return;
          position = (index + 0.5) * 1000;
        }
        result = await app.updateTask(t.id, { status, position });
      }
      if (result?.ok)
        setUndo(
          !reverse && board && !t.recurrence
            ? {
                id: t.id,
                status: t.status,
                before: lanes[t.status][from + 1]?.id,
              }
            : null,
        );
    } finally {
      setBusy(false);
    }
  }
  const tag = (t) => app.tags.find((item) => t.tagIds.includes(item.id));
  const values = (t) => [
    t.title,
    ["high", "medium", "low", null].indexOf(t.priority),
    t.dueDate || "z",
    t.estimateMinutes || 0,
    tag(t)?.name || "",
  ];
  const rows = tasks.filter((t) => t.status !== "done");
  if (sort >= 0)
    rows.sort(
      (a, b) =>
        String(values(a)[sort]).localeCompare(String(values(b)[sort]), "cs", {
          numeric: true,
        }) * (desc ? -1 : 1),
    );
  const minutes = rows.reduce((sum, t) => sum + (t.estimateMinutes || 0), 0);
  function keyboard(e, t) {
    const lane = lanes[t.status],
      i = lane.indexOf(t),
      k = STATUS_KEYS.indexOf(t.status);
    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key))
      return;
    e.preventDefault();
    if (e.key === "ArrowUp" && i) move(t, t.status, lane[i - 1].id);
    if (e.key === "ArrowDown") move(t, t.status, lane[i + 2]?.id);
    const status = STATUS_KEYS[k + (e.key === "ArrowLeft" ? -1 : 1)];
    if (status && ["ArrowLeft", "ArrowRight"].includes(e.key)) move(t, status);
  }
  function row(t) {
    const labels = t.tagIds.map((id) => app.tags.find((item) => item.id === id)).filter(Boolean);
    const shownLabels = labels.slice(0, 2);
    return (
      <div
        key={t.id}
        data-id={t.id}
        data-status={t.status}
        data-overdue={
          (!!t.dueDate && t.dueDate < today && t.status !== "done") || undefined
        }
        className={board ? "pj-tile" : "pj-row"}
        onPointerDown={(e) => {
          if (board && !disabled) {
            drag.current?.();
            drag.current = begin(e, (s, id) => move(t, s, id));
          }
        }}
      >
        <div className="pj-task">
          <Picker
            field="status"
            t={t}
            disabled={disabled}
            change={(status) =>
              board ? move(t, status) : app.updateTask(t.id, { status })
            }
          />
          <button
            className="pj-open"
            title={t.title}
            onClick={() => app.setTaskDetail(t.id)}
          >
            {t.title}
          </button>
          {board && app.canEditContent && (
            <button
              className="pj-grip"
              title="Přetáhni nebo použij šipky"
              aria-label={"Přesunout šipkami · " + t.title}
              disabled={busy}
              onKeyDown={(e) => keyboard(e, t)}
            >
              <GripVertical size={17} />
            </button>
          )}
        </div>
        <div className="pj-priority">
          <Picker
            field="priority"
            labeled={!board}
            disabled={disabled}
            t={t}
            change={(priority) => app.updateTask(t.id, { priority })}
          />
        </div>
        <Due task={t} today={today} onClick={app.canEditContent ? () => app.setTaskDetail(t.id, "due") : undefined} />
        <button
          type="button"
          className="pj-time pj-meta-action" data-empty={!t.estimateMinutes || undefined}
          disabled={!app.canEditContent}
          aria-label={"Odhad · " + t.title}
          onClick={() => app.setTaskDetail(t.id, "estimate")}
        >
          <Clock size={13} />
          {t.estimateMinutes ? formatEstimate(t.estimateMinutes) : "—"}
        </button>
        <button
          type="button"
          className="pj-tag pj-meta-action" data-empty={!labels.length || undefined}
          aria-label={"Štítky · " + t.title}
          title={labels.map((label) => label.name).join(", ") || "Přidat štítek"}
          onClick={() => app.setTaskDetail(t.id, "tags")}
        >
          {shownLabels.length ? (
            <>
              {shownLabels.map((label) => (
                <small key={label.id} style={{ "--tag-color": label.color || "var(--zt-action)" }}>
                  {marks[label.id]?.icon ? <Glyph name={marks[label.id].icon} size={14} /> : <i aria-hidden="true" />}{label.name}
                </small>
              ))}
              {labels.length > shownLabels.length && <small className="pj-tag-more">+{labels.length - shownLabels.length}</small>}
            </>
          ) : <span className="pj-empty-tag"><Tags size={14} /> Štítky</span>}
        </button>
      </div>
    );
  }
  function order(i) {
    setDesc(sort === i && !desc);
    setSort(i);
  }
  if (!board)
    return (
      <section className="pj-panel">
        {app.canEditContent && <Add app={app} p={p} />}
        <div className="pj-summary">
          <span>Otevřené · {rows.length}</span>
          {minutes > 0 && (
            <small>
              <Clock size={14} /> Odhad {formatEstimate(minutes)}
            </small>
          )}
          {minutes > 0 && rows.some((t) => !t.estimateMinutes) && (
            <small>
              Bez odhadu · {rows.filter((t) => !t.estimateMinutes).length}
            </small>
          )}
          <div className="pj-phone-sort">
            <Select
              aria-label="Řadit úkoly"
              options={[
                { value: "-1", label: "Původní pořadí" },
                ...columns.map((label, i) => ({ label, value: String(i) })),
              ]}
              value={String(sort)}
              onChange={(v) => order(Number(v))}
            />
            {sort >= 0 && (
              <IconButton
                icon={desc ? ArrowDown : ArrowUp}
                label="Obrátit pořadí"
                onClick={() => setDesc(!desc)}
              />
            )}
          </div>
        </div>
        <div className="pj-row pj-head">
          {columns.map((c, i) => (
            <button key={c} onClick={() => order(i)}>
              {c}
              {sort === i &&
                (desc ? <ArrowDown size={14} /> : <ArrowUp size={14} />)}
            </button>
          ))}
        </div>
        {rows.map(row)}
        {!rows.length && (
          <p>
            {tasks.length
              ? "Všechny úkoly jsou hotové."
              : "Zatím tu nejsou žádné úkoly."}
          </p>
        )}
        {!!lanes.done.length && (
          <details>
            <summary>
              <Check size={16} /> Hotovo · {lanes.done.length}
              <ChevronDown size={16} />
            </summary>
            {lanes.done.map(row)}
          </details>
        )}
      </section>
    );
  const previous = tasks.find((t) => t.id === undo?.id);
  return (
    <>
      <div className="pj-lanes" ref={boardRef} aria-busy={busy}>
        {STATUS_KEYS.map((k) => (
          <section className="pj-lane" key={k} data-lane={k} data-status={k}>
            <div className="pj-lane-head">
              <StatusGlyph status={k} />
              {STATUSES[k].label}
              <small>{lanes[k].length}</small>
              {app.canEditContent && (
                <IconButton
                  label={"Přidat · " + STATUSES[k].label}
                  icon={Plus}
                  onClick={() => setAdding(adding === k ? "" : k)}
                />
              )}
            </div>
            {adding === k && (
              <Add app={app} p={p} status={k} close={() => setAdding("")} />
            )}
            {lanes[k].map(row)}
            {!lanes[k].length && (
              <div className="pj-drop">
                {app.canEditContent ? "Přetáhni sem úkol" : "Bez úkolů"}
              </div>
            )}
          </section>
        ))}
      </div>
      {previous && (
        <Button
          disabled={busy}
          variant="secondary"
          onClick={() => move(previous, undo.status, undo.before, true)}
        >
          <Undo2 size={16} />
          Vrátit přesun
        </Button>
      )}
    </>
  );
}
function Notes({ app, p, notes }) {
  const key = notesKey(app.userId, app.activeWorkspaceId);
  const prefs = useAppearance(key, readNotePrefs);
  const [q, setQ] = useState(""),
    [all, setAll] = useState(false),
    [newTitle, setNewTitle] = useState("");
  const visible = (
    all
      ? app.notes.filter(
          (n) =>
            !n.archived &&
            n.status !== "deleted" &&
            (!n.workspaceId || n.workspaceId === app.activeWorkspaceId),
        )
      : notes
  )
    .filter((n) =>
      fold(n.title + " " + stripNotePlainText(n.content)).includes(
        fold(q.trim()),
      ),
    )
    .sort(
      (a, b) =>
        Number(!!b.pinned) - Number(!!a.pinned) || b.updatedAt - a.updatedAt,
    );
  return (
    <section className="pj-panel">
      {app.canEditContent && (
        <form
          className="pj-add pj-note-add"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newTitle.trim()) return;
            const note = app.addNote({
              title: newTitle.trim(),
              primaryProjectId: p.id,
            });
            if (note) {
              setNewTitle("");
              app.openNote(note.id);
            }
          }}
        >
          <input
            aria-label="Nová poznámka"
            placeholder={"Nová poznámka pro " + p.name}
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
          />
          <Button
            type="submit"
            disabled={!newTitle.trim()}
            aria-label="Přidat poznámku"
          >
            <Plus size={18} />
          </Button>
        </form>
      )}
      <div className="pj-tools pj-note-tools">
        <div className="pj-tabs">
          <button aria-pressed={!all} onClick={() => setAll(false)}>
            Tento projekt
          </button>
          <button aria-pressed={all} onClick={() => setAll(true)}>
            Všechny projekty
          </button>
        </div>
        <label className="pj-search">
          <Search size={16} />
          <input
            aria-label="Hledat poznámky"
            placeholder="Hledat poznámky…"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
      </div>
      <div className="pj-grid pj-note-grid">
        {visible.map((n) => {
          const linked = p.tasks.find((t) => getNoteTaskIds(n).includes(t.id));
          const owner = app.projects.find((project) =>
            getNoteProjectIds(n).includes(project.id),
          );
          return (
            <article className="pj-note" key={n.id}>
              <div className="pj-info">
                <span className="pj-note-icon">
                  <NoteMark note={n} cover={noteCover(n,prefs)} />
                </span>
                <IconButton
                  icon={Pin}
                  label="Připnout"
                  aria-pressed={!!n.pinned}
                  disabled={!app.canEditContent}
                  onClick={() => app.updateNote(n.id, { pinned: !n.pinned })}
                />
              </div>
              <button
                className="pj-open pj-note-title"
                onClick={() => app.openNote(n.id)}
              >
                {n.title || "Bez názvu"}
              </button>
              <p>{stripNotePlainText(n.content).slice(0, 160)}</p>
              {linked ? (
                <button
                  className="pj-open"
                  onClick={() => app.setTaskDetail(linked.id)}
                >
                  <StatusGlyph status={linked.status} />
                  {linked.title}
                </button>
              ) : (
                owner && (
                  <button
                    className="pj-open pj-note-link"
                    onClick={() => app.openNote(n.id)}
                  >
                    <ProjectGlyph project={owner} size={15} />{owner.name}
                    <ArrowRight size={14} />
                  </button>
                )
              )}
            </article>
          );
        })}
      </div>
      {app.notesLoadError ? (
        <p role="alert">Poznámky se nepodařilo načíst. Obnov stránku.</p>
      ) : (
        !visible.length && <p>Žádné poznámky v tomto výběru.</p>
      )}
    </section>
  );
}
function FluidProjectTabs({ tab, selectTab }) {
  const trackRef = useRef(null);
  const btnRefs = useRef([]);
  const [indicator, setIndicator] = useState({ left: 0, width: 0, ready: false });

  useLayoutEffect(() => {
    const update = () => {
      const btn = btnRefs.current[tab];
      if (!btn || !trackRef.current) return;
      setIndicator({ left: btn.offsetLeft, width: btn.offsetWidth, ready: true });
    };
    update();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    if (ro && trackRef.current) ro.observe(trackRef.current);
    return () => ro?.disconnect();
  }, [tab]);

  return (
    <div className="pj-tabs pj-fluid-tabs" ref={trackRef}>
      {indicator.ready && (
        <span
          className="pj-tab-indicator"
          aria-hidden="true"
          style={{ transform: `translateX(${indicator.left}px)`, width: `${indicator.width}px` }}
        />
      )}
      {[List, Columns3, StickyNote, Sparkles].map((Icon, i) => (
        <button
          key={i}
          ref={(el) => { btnRefs.current[i] = el; }}
          aria-pressed={tab === i}
          onClick={() => selectTab(i)}
        >
          <Icon size={16} />
          {["Úkoly", "Kanban", "Poznámky", "AI chat"][i]}
        </button>
      ))}
    </div>
  );
}

export default function ProjectContent({ app, p, today, signals }) {
  const tabKey = "zt:project-tab:" + JSON.stringify([app.userId, app.activeWorkspaceId, p.id]);
  const [tab, setTab] = useState(() => {
    try {
      const value = Number(sessionStorage.getItem(tabKey));
      return Number.isInteger(value) && value >= 0 && value <= 3 ? value : 0;
    } catch {
      return 0;
    }
  });
  const [opened, setOpened] = useState(tab === 3);
  function selectTab(value) {
    setTab(value);
    if (value === 3) setOpened(true);
    try {
      sessionStorage.setItem(tabKey, String(value));
    } catch {
      // The active tab still works for the current page.
    }
  }
  const boardRef = useRef(null);
  const notes = getRelatedNotes(app.notes, {
    projectId: p.id,
    workspaceId: app.activeWorkspaceId,
  });
  return (
    <>
      {tab===0 && p.status==="active" && <Communication app={app} project={p.id} />}
      {tab===0 && p.status==="active" && p.brief && <ProjectBrief app={app} project={p} signals={signals}/>}
      {tab === 1 && (
        <div className="pj-jumps">
          {STATUS_KEYS.map((k) => {
            const count = p.tasks.filter((t) => t.status === k).length;
            return (
              <button
                key={k}
                aria-label={STATUSES[k].label + " · " + count}
                onClick={() =>
                  boardRef.current
                    ?.querySelector('[data-lane="' + k + '"]')
                    ?.scrollIntoView({ block: "nearest", inline: "start" })
                }
              >
                <StatusGlyph status={k} size={16} />
                {count}
              </button>
            );
          })}
        </div>
      )}
      <div
        className="pj-top"
        data-section={["tasks", "board", "notes", "chat"][tab]}
      >
        <FluidProjectTabs tab={tab} selectTab={selectTab} />
        {tab === 1 && app.canEditContent && (
          <span className="pj-board-hint">
            <GripVertical size={16} /> Přetáhni úkol mezi sloupci
          </span>
        )}
      </div>
      {app.canEditContent && (
        <div hidden>
          <QuickAdd defaultProjectId={p.id} />
        </div>
      )}
      {tab === 3 ? null : tab === 2 ? (
        <Notes app={app} p={p} notes={notes} />
      ) : (
        <Tasks
          p={p}
          app={app}
          today={today}
          board={tab === 1}
          boardRef={boardRef}
        />
      )}
      {opened && (
        <div hidden={tab !== 3}>
          <ProjectAssistant app={app} p={p} notes={notes} />
        </div>
      )}
      <ContextPanel kind="project" id={p.id}/>
      <LinkedContacts key={p.id} app={app} project={p} />
    </>
  );
}
