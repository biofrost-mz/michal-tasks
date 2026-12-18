// Statistiky Administrace (etapa 8) podle předlohy scratch/zentero-admin.
// Skutečná data aktivního prostoru. Každý graf otevírá seznam ze stejných
// polí, ze kterých se počítá, takže čísla v grafu a v detailu vždy sedí.
import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlarmClock, ArrowDownToLine, ArrowLeft, ArrowUpRight, CalendarDays, ChartColumn, ChartNoAxesCombined,
  Check, ChevronDown, ChevronRight, Flag, FolderOpen, Layers, ListChecks, NotebookPen, Paperclip,
  ScanEye, Search, Users, X, Zap,
} from "lucide-react";
import { DesignRoot } from "../../design/DesignRoot.jsx";
import { initials, spaceColor } from "../../shell/parts.jsx";
import {
  PERIODS, RANK_MODES, STATE_LABEL, STATE_ORDER, assigneeProgress, attentionGroups, dayKey, dueLabel, fold,
  formatBytes, overdueDays, projectProgress, rankProjects, scopeAttachments, scopeNotes, scopeTasks, shortDate, stateGroups,
  sumBy, toCsv, trendSeries,
} from "./adminStats.js";
import "./adminStats.css";

const PRIORITY_LABEL = { high: "Vysoká", medium: "Střední", low: "Nízká" };
const textBytes = (s) => new TextEncoder().encode(String(s || "").replace(/<[^>]*>/g, "")).length;

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ProjectMark({ project, size = 34 }) {
  if (!project) return <span className="as-mark as-mark-all" style={{ width: size, height: size }}><Layers aria-hidden /></span>;
  return (
    <span className="as-mark" aria-hidden style={{ width: size, height: size, background: project.color || spaceColor(project.id) }}>
      {initials(project.name)}
    </span>
  );
}

function Dialog({ dialog, close }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (dialog && !el.open) el.showModal?.();
    if (!dialog && el.open) el.close();
  }, [dialog]);
  return (
    <dialog
      ref={ref}
      className="as-dialog"
      aria-label={dialog?.title}
      onCancel={(e) => { e.preventDefault(); close(); }}
      onClick={(e) => { if (e.target === e.currentTarget) close(); }}
    >
      {dialog && (
        <div className="as-dialog-body">
          <div className="as-dialog-head">
            <h2>{dialog.title}</h2>
            <button type="button" className="as-icon" aria-label="Zavřít" onClick={close}><X aria-hidden /></button>
          </div>
          {dialog.body}
        </div>
      )}
    </dialog>
  );
}

export function StatList({ title, rows, onOpenTask }) {
  const [query, setQuery] = useState("");
  const [detail, setDetail] = useState(null);
  const q = fold(query.trim());
  const filtered = rows.filter((r) => fold([r.title, r.sub, r.meta].join(" ")).includes(q));
  const csv = () => {
    const lines = [["Název", "Podrobnosti", "Stav / hodnota"], ...filtered.map((r) => [r.title, r.sub, r.meta])];
    const slug = fold(title).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "seznam";
    download(`zentero-${slug}.csv`, toCsv(lines), "text/csv;charset=utf-8");
  };
  if (detail) {
    return (
      <>
        <button type="button" className="as-back" onClick={() => setDetail(null)}><ArrowLeft aria-hidden />Zpět na seznam</button>
        <h3 className="as-detail-title">{detail.title}</h3>
        <dl className="as-dl">
          {detail.details.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>
        {detail.taskId && onOpenTask && (
          <button type="button" className="as-primary" onClick={() => onOpenTask(detail.taskId)}>Otevřít úkol<ChevronRight aria-hidden /></button>
        )}
      </>
    );
  }
  return (
    <>
      <div className="as-search">
        <label>
          <Search aria-hidden />
          <input aria-label="Hledat v seznamu" placeholder="Hledat v seznamu…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <button type="button" onClick={csv} disabled={!filtered.length}><ArrowDownToLine aria-hidden />CSV</button>
      </div>
      <p className="as-found" role="status">Zobrazeno {filtered.length} z {rows.length}</p>
      <div className="as-results">
        {filtered.map((r, i) => {
          const inner = (
            <>
              {r.state && <i className="as-state-dot" data-state={r.state}>{r.state === "done" && <Check aria-hidden />}</i>}
              <span className="as-result-text">{r.title}<small>{r.sub}</small></span>
              <em>{r.meta}</em>
              {r.details && <ChevronRight aria-hidden />}
            </>
          );
          return r.details
            ? <button type="button" className="as-result" key={r.key ?? i} onClick={() => setDetail(r)}>{inner}</button>
            : <div className="as-result" key={r.key ?? i}>{inner}</div>;
        })}
        {!filtered.length && <p className="as-empty">Žádné položky pro tento výběr.</p>}
      </div>
    </>
  );
}

function Trend({ tasks, period, setPeriod, list, now }) {
  const [hover, setHover] = useState(null);
  const [series, setSeries] = useState("both");
  const s = useMemo(() => trendSeries(tasks, period, now), [tasks, period, now]);
  const kinds = [["done", "Dokončeno"], ["created", "Vytvořeno"]];
  const shown = (k) => series === "both" || series === k;
  const every = period === 14 ? 3 : 7;
  return (
    <section className="as-card as-trend" aria-labelledby="as-trend-h">
      <div className="as-bar">
        <h2 id="as-trend-h"><ChartNoAxesCombined aria-hidden />Vývoj úkolů</h2>
        <div className="as-switch" role="group" aria-label="Období">
          {PERIODS.map((n) => (
            <button type="button" key={n} aria-pressed={period === n} onClick={() => { setPeriod(n); setHover(null); }}>{n} dní</button>
          ))}
        </div>
      </div>
      <div className="as-legend">
        {kinds.map(([k, label]) => {
          const value = s.totals[k];
          const diff = value - s.previous[k];
          return (
            <button type="button" key={k} className={k} aria-pressed={shown(k)} onClick={() => setSeries(series === k ? "both" : k)}>
              <i aria-hidden />{label}<b>{value}</b>
              <small title={`Předchozí období · ${s.previous[k]}`} className={diff > 0 ? "up" : diff < 0 ? "down" : ""}>
                {diff > 0 ? "+" : ""}{diff}
              </small>
            </button>
          );
        })}
        <span className="as-indicator">Změna za {period} dní</span>
      </div>
      <div className="as-plot" onMouseLeave={() => setHover(null)}>
        {[0, 1, 2, 3, 4].map((y) => (
          <div className="as-rule" key={y} style={{ bottom: `${y * 25}%` }}><span>{(s.max * y) / 4}</span></div>
        ))}
        {s.days.map((d, j) => {
          const label = d.offset === 0 ? "Dnes" : shortDate(d.key);
          const showLabel = period === 7 || j === period - 1 || (j % every === 0 && j < period - 2);
          return (
            <button
              type="button"
              key={d.key}
              aria-label={`${shortDate(d.key)}: dokončeno ${d.done.length}, vytvořeno ${d.created.length}`}
              onClick={() => list(`Aktivita · ${shortDate(d.key)}`, kinds.filter(([k]) => shown(k)).flatMap(([k, l]) => d[k].map((t) => ({ task: t, meta: l }))))}
              onFocus={() => setHover(j)}
              onBlur={() => setHover(null)}
              onMouseEnter={() => setHover(j)}
            >
              {kinds.map(([k]) => shown(k) && <i key={k} className={k} style={{ height: `${(100 * d[k].length) / s.max}%` }} />)}
              {showLabel && <span>{label}</span>}
            </button>
          );
        })}
        {s.days[hover] && (
          <div className="as-tip" style={{ left: `clamp(72px, ${((hover + 0.5) * 100) / period}%, 100% - 72px)` }}>
            <b>{shortDate(s.days[hover].key)}</b>
            {kinds.map(([k, l]) => <div key={k}>{l}<b>{s.days[hover][k].length}</b></div>)}
          </div>
        )}
      </div>
      <div className="as-compare">
        <CalendarDays aria-hidden />
        {shortDate(s.from)} – {shortDate(s.to)}
        <span>oproti {shortDate(s.prevFrom)} – {shortDate(s.prevTo)}</span>
      </div>
    </section>
  );
}

function Ranking({ tasks, projects, period, now, choose, list }) {
  const [mode, setMode] = useState(0);
  const m = RANK_MODES[mode];
  const ranked = rankProjects(tasks, projects, m.id, period, now);
  const top = ranked[0]?.count || 1;
  return (
    <>
      <div className="as-tabs" role="group" aria-label="Porovnat podle">
        {RANK_MODES.map((x, i) => <button type="button" key={x.id} aria-pressed={i === mode} onClick={() => setMode(i)}>{x.label}</button>)}
      </div>
      <p className="as-hint">{m.hint(period)}</p>
      {ranked.length === 0 && <p className="as-empty">Žádné aktivní projekty.</p>}
      {ranked.map((r) => (
        <div className="as-rank" key={r.project.id}>
          <button type="button" className="as-pick" onClick={() => choose(r.project.id)}>
            <ProjectMark project={r.project} />
            <span className="as-rank-name">{r.project.name}
              <span className="as-track" aria-hidden><span className={`tone-${m.tone}`} style={{ width: `${(100 * r.count) / top}%` }} /></span>
            </span>
          </button>
          <button type="button" className="as-rank-count" aria-label={`${r.project.name}: ${m.label} ${r.count}, zobrazit úkoly`} onClick={() => list(`${r.project.name} · ${m.label}`, r.items.map((t) => ({ task: t })))}>
            <b>{r.count}</b><ChevronRight aria-hidden />
          </button>
        </div>
      ))}
      <p className="as-hint">Výběrem projektu se na něj zúží statistiky.</p>
    </>
  );
}

function Attention({ groups, openTask, now, taskRow }) {
  const cats = [["late", "Po termínu", "late"], ["soon", "Dnes a zítra", "info"], ["waiting", "Čekám", "waiting"]];
  const [mode, setMode] = useState(() => Math.max(0, cats.findIndex(([k]) => groups[k].length)));
  const [key, label] = cats[mode];
  return (
    <>
      <div className="as-tabs" role="group" aria-label="Skupina">
        {cats.map(([k, l, tone], i) => (
          <button type="button" key={k} aria-pressed={mode === i} onClick={() => setMode(i)}>{l}<b className={`tone-${tone}`}>{groups[k].length}</b></button>
        ))}
      </div>
      <p className="as-hint">Řazeno podle termínu a priority. Úkol může být ve více skupinách, do součtu se počítá jen jednou.</p>
      <StatList
        key={key}
        title={label}
        rows={groups[key].map((t) => {
          const r = taskRow(t);
          return { ...r, sub: r.sub + (t.priority === "high" ? " · Vysoká priorita" : ""), meta: dueLabel(t, now) };
        })}
        onOpenTask={openTask}
      />
    </>
  );
}

export default function AdminStats({
  tasks = [], projects = [], notes = [], attachments = [], quickTodos = [], members = [], uiSettings, onOpenTask, now: nowProp,
}) {
  const [scope, setScope] = useState(null);
  const [period, setPeriod] = useState(14);
  const [dialog, setDialog] = useState(null);
  const [mountedAt] = useState(() => Date.now());
  const now = nowProp ?? mountedAt;
  const close = () => setDialog(null);

  const liveProjects = useMemo(() => projects.filter((p) => p && p.status !== "deleted"), [projects]);
  const projectById = useMemo(() => new Map(liveProjects.map((p) => [p.id, p])), [liveProjects]);
  const scoped = projectById.get(scope) || null;
  const allTasks = useMemo(() => scopeTasks(tasks), [tasks]);
  const scopedTasks = useMemo(() => scopeTasks(tasks, scoped ? scope : null), [tasks, scope, scoped]);
  const scopedNotes = useMemo(() => scopeNotes(notes, scoped ? scope : null), [notes, scope, scoped]);
  const scopedFiles = useMemo(
    () => scopeAttachments(attachments, { projectId: scoped ? scope : null, tasks, notes }),
    [attachments, scope, scoped, tasks, notes],
  );

  const memberName = (id) => {
    const m = members.find((x) => x.userId === id);
    return m?.displayName || m?.email || "Bývalý člen";
  };
  const taskRow = (t) => {
    const project = projectById.get(t.projectId);
    const who = t.assigneeUserId ? memberName(t.assigneeUserId) : "Nepřiřazeno";
    const created = dayKey(t.createdAt);
    const doneAt = t.completedAt ? dayKey(t.completedAt) : null;
    return {
      key: t.id,
      taskId: t.id,
      title: t.title || "Bez názvu",
      sub: `${project?.name || "Bez projektu"} · ${who}`,
      meta: STATE_LABEL[t.status] || STATE_LABEL.todo,
      state: STATE_LABEL[t.status] ? t.status : "todo",
      details: [
        ["Projekt", project?.name || "Bez projektu"],
        ["Řeší", who],
        ["Stav", STATE_LABEL[t.status] || STATE_LABEL.todo],
        ["Priorita", PRIORITY_LABEL[t.priority] || "Bez priority"],
        ["Vytvořeno", created ? shortDate(created) : "—"],
        ["Termín", t.dueDate ? dueLabel(t, now) : "Bez termínu"],
        ...(doneAt ? [["Dokončeno", shortDate(doneAt)]] : []),
      ],
    };
  };
  const openTask = onOpenTask ? (id) => { close(); onOpenTask(id); } : null;
  const list = (title, items) => setDialog({
    title,
    body: <StatList title={title} onOpenTask={openTask} rows={items.map((x) => (x.task ? { ...taskRow(x.task), ...(x.meta ? { meta: x.meta, key: `${x.task.id}:${x.meta}` } : {}) } : x))} />,
  });
  const listTasks = (title, arr) => list(title, arr.map((task) => ({ task })));

  const groups = stateGroups(scopedTasks);
  const total = scopedTasks.length;
  const done = groups.done.length;
  const active = scopedTasks.filter((t) => t.status !== "done");
  const late = active.filter((t) => (overdueDays(t, now) ?? -1) > 0);
  const urgent = active.filter((t) => t.priority === "high");
  const attention = attentionGroups(scopedTasks, now);
  const progress = projectProgress(scopedTasks, liveProjects);
  const people = assigneeProgress(scopedTasks, members);
  const archivedCount = liveProjects.filter((p) => p.status === "archived").length;
  const noteBytes = scopedNotes.reduce((s, n) => s + textBytes(n.content), 0);
  const noteTags = new Set(scopedNotes.flatMap((n) => n.tags || n.tagIds || [])).size;
  const fileBytes = sumBy(scopedFiles, "size");
  const quickOpen = quickTodos.filter((q) => !q.done);
  const quickDone = quickTodos.filter((q) => q.done);
  const fileRow = (a) => {
    const owner = a.taskId ? tasks.find((t) => t.id === a.taskId)?.title : a.noteId ? notes.find((n) => n.id === a.noteId)?.title : null;
    return { key: a.id, title: a.name || "Bez názvu", sub: owner || "Bez vazby", meta: formatBytes(a.size) };
  };

  const pickScope = (id) => { setScope(id); close(); };
  const openPicker = () => setDialog({
    title: "Rozsah statistik",
    body: (
      <div className="as-picks">
        {[null, ...liveProjects].map((p) => (
          <button type="button" className="as-pick" key={p?.id ?? "all"} aria-pressed={(p?.id ?? null) === (scoped ? scope : null)} onClick={() => pickScope(p?.id ?? null)}>
            <ProjectMark project={p} />
            <span className="as-pick-name">{p?.name ?? "Všechny projekty"}{p?.status === "archived" && <small>Archiv</small>}</span>
            {(p?.id ?? null) === (scoped ? scope : null) && <Check aria-hidden />}
          </button>
        ))}
      </div>
    ),
  });

  const metrics = [
    { icon: ListChecks, name: "Úkoly", value: total, sub: `Aktivní ${active.length} · Hotovo ${done}`, open: () => listTasks("Úkoly", scopedTasks) },
    scoped
      ? { icon: Users, name: "Řešitelé", value: people.filter((p) => p.userId).length, sub: "Včetně hotových úkolů", open: () => list("Řešitelé", people.map((p) => ({ key: p.userId ?? "none", title: p.name, sub: `${p.done} z ${p.total} hotovo`, meta: `${p.percent} %` }))) }
      : { icon: Layers, name: "Projekty", value: liveProjects.length, sub: `${liveProjects.length - archivedCount} aktivních · ${archivedCount} v archivu`, open: () => list("Projekty", liveProjects.map((p) => {
          const items = allTasks.filter((t) => t.projectId === p.id);
          const d = items.filter((t) => t.status === "done").length;
          return { key: p.id, title: p.name, sub: `${d} z ${items.length} hotovo`, meta: p.status === "archived" ? "Archiv" : "Aktivní" };
        })) },
    { icon: NotebookPen, name: "Poznámky", value: scopedNotes.length, sub: `${noteTags ? `Štítky ${noteTags} · ` : ""}${formatBytes(noteBytes)} textu`, open: () => list("Poznámky", scopedNotes.map((n) => ({ key: n.id, title: n.title || "Bez názvu", sub: projectById.get(n.primaryProjectId)?.name || "Bez projektu", meta: formatBytes(textBytes(n.content)) }))) },
    { icon: Paperclip, name: "Přílohy", value: scopedFiles.length, sub: `${formatBytes(fileBytes)} celkem`, open: () => list("Přílohy", scopedFiles.map(fileRow)) },
  ];

  let offset = 0;
  const ring = total
    ? STATE_ORDER.filter((k) => groups[k].length).map((k) => {
        const start = offset;
        offset += (100 * groups[k].length) / total;
        const gap = groups[k].length === total ? 0 : 0.7;
        return `var(--as-${k}) ${start}% ${offset - gap}%, var(--as-surface) ${offset - gap}% ${offset}%`;
      }).join(",")
    : "var(--as-soft) 0 100%";

  return (
    <DesignRoot settings={uiSettings} className="as-root">
      <div className="as-tools">
        <button type="button" className="as-scope" onClick={openPicker} aria-haspopup="dialog">
          <ProjectMark project={scoped} size={24} />
          <span>{scoped?.name || "Všechny projekty"}</span>
          <ChevronDown aria-hidden />
        </button>
        {scoped && <button type="button" className="as-icon" aria-label="Zrušit filtr projektu" onClick={() => setScope(null)}><X aria-hidden /></button>}
        <button type="button" className="as-tool as-push" onClick={() => setDialog({ title: "Porovnat aktivní projekty", body: <Ranking tasks={allTasks} projects={liveProjects} period={period} now={now} choose={pickScope} list={listTasks} /> })}>
          <ChartColumn aria-hidden />Porovnat
        </button>
        <button type="button" className="as-tool" onClick={() => setDialog({ title: "K řešení", body: <Attention groups={attention} openTask={openTask} now={now} taskRow={taskRow} /> })}>
          <ScanEye aria-hidden />K řešení <b className="as-badge">{attention.total}</b>
        </button>
      </div>

      <div className="as-metrics">
        {metrics.map((m, i) => (
          <button type="button" className={`as-card as-metric m${i}`} key={m.name} onClick={m.open}>
            <span className="as-tile"><m.icon aria-hidden /></span>
            <span className="as-metric-text">{m.name}<small>{m.sub}</small></span>
            <b>{m.value}</b>
          </button>
        ))}
      </div>

      <div className="as-cols">
        <Trend tasks={scopedTasks} period={period} setPeriod={setPeriod} list={list} now={now} />
        <section className="as-card as-state" aria-labelledby="as-state-h">
          <div className="as-bar">
            <h2 id="as-state-h"><ListChecks aria-hidden />Stav úkolů</h2>
            <button type="button" className="as-icon" aria-label="Všechny úkoly" onClick={() => listTasks("Úkoly", scopedTasks)}><ArrowUpRight aria-hidden /></button>
          </div>
          <div className="as-state-body">
            <button type="button" className="as-ring" style={{ background: `conic-gradient(${ring})` }} aria-label={`Hotovo ${total ? Math.round((100 * done) / total) : 0} %, zobrazit hotové`} onClick={() => listTasks("Hotovo", groups.done)}>
              <span>{total ? Math.round((100 * done) / total) : 0} %<small>hotovo</small></span>
            </button>
            <div className="as-numbers">
              {STATE_ORDER.map((k) => (
                <button type="button" key={k} onClick={() => listTasks(STATE_LABEL[k], groups[k])}>
                  <i style={{ background: `var(--as-${k})` }} aria-hidden />{STATE_LABEL[k]}<b>{groups[k].length}</b>
                </button>
              ))}
            </div>
          </div>
          <div className="as-warning">
            <button type="button" className="late" onClick={() => listTasks("Po termínu", late)}><AlarmClock aria-hidden />Po termínu<b>{late.length}</b><ChevronRight aria-hidden /></button>
            <button type="button" className="high" onClick={() => listTasks("Vysoká priorita", urgent)}><Flag aria-hidden />Vysoká priorita<b>{urgent.length}</b><ChevronRight aria-hidden /></button>
          </div>
        </section>
      </div>

      <div className="as-cols">
        <section className="as-card as-proj" aria-labelledby="as-proj-h">
          <div className="as-bar">
            <h2 id="as-proj-h"><FolderOpen aria-hidden />{scoped ? "Úkoly podle řešitele" : "Aktivní projekty"}</h2>
            <small>Splněné úkoly</small>
          </div>
          {(scoped ? people : progress).length === 0 && <p className="as-empty">{scoped ? "Projekt zatím nemá úkoly." : "Žádné aktivní projekty."}</p>}
          {scoped
            ? people.map((p) => (
                <button type="button" key={p.userId ?? "none"} onClick={() => listTasks(p.name, p.items)}>
                  <span className="as-initials" aria-hidden>{p.userId ? initials(p.name) : "–"}</span>
                  <b>{p.name}</b>
                  <span className="as-track" aria-hidden><span style={{ width: `${p.percent}%` }} /></span>
                  <span className="as-frac">{p.done} / {p.total}</span>
                  <em>{p.percent} %</em>
                  <ChevronRight aria-hidden />
                </button>
              ))
            : progress.map((p) => (
                <button type="button" key={p.project.id} onClick={() => listTasks(p.project.name, p.items)}>
                  <ProjectMark project={p.project} />
                  <b>{p.project.name}</b>
                  <span className="as-track" aria-hidden><span style={{ width: `${p.percent}%` }} /></span>
                  <span className="as-frac">{p.done} / {p.total}</span>
                  <em>{p.percent} %</em>
                  <ChevronRight aria-hidden />
                </button>
              ))}
        </section>
        <div className="as-stack">
          <section className="as-card as-quick" aria-labelledby="as-quick-h">
            <div className="as-bar">
              <h2 id="as-quick-h"><Zap aria-hidden />Rychlý seznam</h2>
              <small>{scoped ? "Celý prostor" : `${quickTodos.length} celkem`}</small>
            </div>
            <span className="as-track" aria-hidden><span style={{ width: `${quickTodos.length ? (100 * quickDone.length) / quickTodos.length : 0}%` }} /></span>
            {[["Odbavené", quickDone, true], ["Otevřené", quickOpen, false]].map(([n, arr, isDone]) => (
              <button type="button" className={isDone ? "done" : "open"} key={n} onClick={() => list(n, arr.map((q) => ({ key: q.id, title: q.text || "Bez textu", sub: q.dueDate ? `Termín ${shortDate(String(q.dueDate).slice(0, 10))}` : "Bez termínu", meta: q.done ? "Hotovo" : "Otevřeno" })))}>
                <i aria-hidden />{n}<b>{arr.length}</b><ChevronRight aria-hidden />
              </button>
            ))}
          </section>
          <section className="as-card as-files" aria-labelledby="as-files-h">
            <div className="as-bar">
              <h2 id="as-files-h"><Paperclip aria-hidden />Největší přílohy</h2>
              {scopedFiles.length > 0 && <button type="button" className="as-link" onClick={metrics[3].open}>Všechny</button>}
            </div>
            {scopedFiles.length === 0 && <p className="as-empty">Žádné přílohy.</p>}
            {scopedFiles.slice(0, 3).map((a) => (
              <div className="as-file" key={a.id}><span>{a.name || "Bez názvu"}</span><b>{formatBytes(a.size)}</b></div>
            ))}
          </section>
        </div>
      </div>
      <Dialog dialog={dialog} close={close} />
    </DesignRoot>
  );
}
