import { IconUpload } from "../../design/IconImage.jsx";
import { projectsKey } from "../../sync/keys.js";
import { usePrefsReload } from "../../sync/usePreferenceSync.js";
import { theme } from "./projectTheme.js";
import { useState } from "react";
import {
  Star,
  List,
  LayoutGrid,
  Plus,
  Search,
  Ellipsis,
  Sparkles,
  ArrowLeft,
  Pencil,
  Check,
  Group,
} from "lucide-react";
import { DesignRoot } from "../../design/DesignRoot.jsx";
import { Dialog, Field, Select, IconButton } from "../../design/Controls.jsx";
import { Button } from "../../components/ui/index.js";
import { useConfirm } from "../../components/Confirm.jsx";
import { PROJ_STATUS } from "../../constants.js";
import { projectBrief } from "./projectBrief.js";
import { useProjectSignals } from "./ProjectBrief.jsx";
import { fold } from "../tasks/collection.js";
import { StatusGlyph } from "../../components/tasks/TaskDetailControls.jsx";
import {
  Art,
  colors,
  icons,
  PROJECT_ICON_OPTIONS,
  ProjectIcon,
  readLocalProjectIcon,
  saveLocalProjectIcon,
} from "./ProjectArt.jsx";
import ProjectContent, { Due } from "./ProjectContent.jsx";
import "./projects.css";
import PageLoading from "../../components/states/PageLoading.jsx";

const filters = {
  active: "Aktivní",
  attention: "K řešení",
  star: "Oblíbené",
  late: "Po termínu",
  idea: "Nápady",
  done: "Hotové",
  archived: "Archiv",
  all: "Vše",
};
const options = (obj) =>
  Object.entries(obj).map(([value, label]) => ({ value, label }));
const order = options({
  star: "Oblíbené první",
  risk: "Podle naléhavosti",
  date: "Nejbližší termín",
  name: "Podle názvu",
  new: "Nejnovější",
  progress: "Podle průběhu",
  count: "Počet úkolů",
});
function describe(p, tasks, favorites, today) {
  const active = tasks
    .filter((t) => t.status !== "done")
    .sort(
      (a, b) =>
        (a.dueDate || "z").localeCompare(b.dueDate || "z") ||
        a.position - b.position,
    );
  const next = active[0],
    done = tasks.length - active.length;
  return {
    ...p,
    tasks,
    next,
    done,
    star: favorites.includes(p.id),
    late: !!next?.dueDate && next.dueDate < today && p.status === "active",
    percent: tasks.length ? Math.round((done / tasks.length) * 100) : 0,
  };
}
function Progress({ p }) {
  return (
    <div className="pj-progress">
      <span>{p.tasks.length ? `Hotovo · ${p.done} z ${p.tasks.length}` : "Zatím bez úkolů"}</span>
      <strong>{p.percent} %</strong>
      <progress max="100" value={p.percent} aria-label="Dokončené úkoly" />
    </div>
  );
}
function Cover({ p, toggle, hero, edit, today }) {
  const i = theme(p);
  return (
    <div className={hero ? "pj-hero" : "pj-cover"}>
      <Art i={i} />
      <span className="pj-emblem">
        <ProjectIcon project={p} fallbackIndex={i} size={24} />
      </span>
      {!hero&&p.brief.issues.length>0&&<span className="pb-cover-alert">{p.brief.title}</span>}
      {hero && (
        <>
          <div className="pj-copy">
            {p.status !== "active" && (
              <small>{PROJ_STATUS[p.status]?.label}</small>
            )}
            <h1>{p.name}</h1>
            {p.late && <span className="pj-late-label">Po termínu · {p.tasks.filter(t => t.status !== "done" && t.dueDate && t.dueDate < today).length}</span>}
            {p.description && <p>{p.description}</p>}
          </div>
          <Progress p={p} />
        </>
      )}
      <button
        className="pj-star"
        aria-label={"Oblíbené · " + p.name}
        aria-pressed={p.star}
        onClick={toggle}
      >
        <Star size={17} fill={p.star ? "currentColor" : "none"} />
      </button>
      {edit && (
        <button
          className="pj-star pj-edit"
          aria-label="Upravit projekt"
          onClick={edit}
        >
          <Pencil size={17} />
        </button>
      )}
    </div>
  );
}
function ProjectForm({ app, p, close }) {
  const confirm = useConfirm();
  const [name, setName] = useState(p?.name || ""),
    [description, setDescription] = useState(p?.description || ""),
    [status, setStatus] = useState(p?.status || "active"),
    [color, setColor] = useState(p ? p.color : colors[0]),
    [iconKey, setIconKey] = useState(() => p?.icon || readLocalProjectIcon(p?.id) || ""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e) {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    const patch = {
      name: name.trim(),
      description: description.trim(),
      color,
      status,
      icon: iconKey || null,
    };
    const result = p
      ? await app.updateProject(p.id, patch)
      : await app.addProject(patch)?.persistPromise;
    setBusy(false);
    if (result?.ok === false || (app.userId && !result))
      setError("Změny se nepodařilo uložit. Zkus to znovu.");
    else {
      const targetId = p?.id || result?.id || result?.project?.id;
      // Piktogram je v databázi, místní kopie z dřívějška už nemá co říkat.
      if (targetId) saveLocalProjectIcon(targetId, "");
      close(status);
    }
  }
  return (
    <Dialog
      open
      title={p ? "Upravit projekt" : "Nový projekt"}
      onClose={() => !busy && close()}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={close}>
            Zrušit
          </Button>
          <Button
            form="pj-form"
            type="submit"
            disabled={!name.trim()}
            loading={busy}
          >
            {p ? "Uložit" : "Vytvořit projekt"}
          </Button>
        </>
      }
    >
      <form id="pj-form" className="pj-form" onSubmit={submit}>
        <Field label="Název projektu">
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="Popis">
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
        <Field label="Stav projektu">
          <Select
            value={status}
            onChange={setStatus}
            options={Object.entries(PROJ_STATUS).map(([value, s]) => ({
              value,
              label: s.label,
            }))}
          />
        </Field>
        Motiv
        <div className="pj-swatches">
          {icons.map((Icon, i) => (
            <button
              type="button"
              key={i}
              style={{ background: colors[i] }}
              aria-label={
                ["Vrstvy", "Kniha", "Káva", "Kód", "Fotoaparát", "Dům"][i]
              }
              aria-pressed={theme({ color, id: p?.id || "" }) === i}
              onClick={() => setColor(colors[i])}
            >
              <Icon size={19} />
            </button>
          ))}
        </div>
        Piktogram projektu
        <div className="pj-icon-grid">
          {PROJECT_ICON_OPTIONS.map(({ key, label, Icon: Glyph }) => (
            <button
              type="button"
              key={key}
              title={label}
              aria-label={label}
              aria-pressed={iconKey === key}
              onClick={() => setIconKey(iconKey === key ? "" : key)}
            >
              <Glyph size={18} strokeWidth={1.85} />
            </button>
          ))}
        </div>
        <IconUpload value={iconKey} onChange={setIconKey} />
        {error && <div role="alert">{error}</div>}
        {p && app.canDeleteProject && (
          <Button
            variant="ghost"
            style={{ color: "var(--zt-danger)" }}
            disabled={busy}
            onClick={async () => {
              if (
                await confirm(
                  "Přesunout projekt do koše? Úkoly s ním zůstanou propojené, dokud projekt trvale nesmažeš.",
                  { confirmLabel: "Do koše" },
                )
              ) {
                setBusy(true);
                const result = await app.deleteProject(p.id);
                setBusy(false);
                if (result?.ok) close();
              }
            }}
          >
            Přesunout do koše
          </Button>
        )}
      </form>
    </Dialog>
  );
}
function read(key) {
  try {
    const a = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(a)) return a;
  } catch {
    /* preferences unavailable */
  }
  return [];
}
export default function ProjectStudio({ app, detail, renderGenerator }) {
  const key = projectsKey(app.userId, app.activeWorkspaceId);
  const [favorites, setFavorites] = useState(() => read(key)),
    [list, setList] = useState(() => read(key + ":view")[0] === "list"),
    [tab, setTab] = useState("active"),
    [q, setQ] = useState(""),
    [grouped, setGrouped] = useState(false),
    [sort, setSort] = useState("star"),
    [edit, setEdit] = useState(null),
    [ai, setAi] = useState(false);
  usePrefsReload(key, () => setFavorites(read(key)));
  const signals=useProjectSignals(app);
  const {today,moves,graph}=signals;
  const groups = new Map();
  for (const task of app.tasks) {
    if (
      task.status==="deleted" || !task.projectId ||
      (task.workspaceId && task.workspaceId !== app.activeWorkspaceId)
    )
      continue;
    if (!groups.has(task.projectId)) groups.set(task.projectId, []);
    groups.get(task.projectId).push(task);
  }
  const projects = app.projects.filter(p=>!p.workspaceId||p.workspaceId===app.activeWorkspaceId).map((p) =>{
    const tasks=groups.get(p.id)||[];
    const card=describe(p,tasks,favorites,today);
    const brief=projectBrief(p,tasks,today,moves,graph);
    return {...card,brief,earliest:card.next?.dueDate,next:brief.next?.projectId===p.id?brief.next:card.next};
  });
  const selected = projects.find((p) => p.id === app.selProject);
  const matches = (p, k) =>
    k === "all" ||
    p.status === k ||
    (k === "star" && p.star) ||
    (k === "attention" && p.brief.issues.length>0) ||
    (k === "late" && p.late);
  const filtered = projects.filter((p) =>
    fold(p.name + " " + p.description).includes(fold(q.trim())),
  );
  const visible = filtered
    .filter((p) => matches(p, tab))
    .sort(
      (a, b) =>
        ({
          star: Number(b.star) - Number(a.star),
          risk: b.brief.late-a.brief.late || b.brief.issues.length-a.brief.issues.length,
          date: (a.earliest || "z").localeCompare(b.earliest || "z"),
          name: a.name.localeCompare(b.name, "cs"),
          new: b.createdAt - a.createdAt,
          progress: b.percent - a.percent,
          count: b.tasks.length - a.tasks.length,
        })[sort] || a.position - b.position,
    );
  const sections =
    grouped && (tab === "all" || tab === "star")
      ? Object.keys(PROJ_STATUS)
          .map((status) => ({
            status,
            items: visible.filter((p) => p.status === status),
          }))
          .filter((s) => s.items.length)
      : [{ status: "", items: visible }];
  function save(k, value) {
    try {
      localStorage.setItem(k, JSON.stringify(value));
    } catch {
      /* session only */
    }
  }
  function toggle(p) {
    const next = p.star
      ? favorites.filter((id) => id !== p.id)
      : [...favorites, p.id];
    setFavorites(next);
    save(key, next);
  }
  const can = app.canEditContent;
  return (
    <DesignRoot className="pj-root" settings={app.uiSettings}>
      <div className="pj-page">
        {!app.loaded ? (
          <PageLoading label="Načítám projekty…" />
        ) : detail ? (
          <>
            <button className="pj-back" onClick={() => app.setPage("projects")}>
              <ArrowLeft size={17} /> Projekty
            </button>
            {selected ? (
              <div
                style={{ "--pj": selected.color || colors[theme(selected)] }}
              >
                <Cover
                  hero today={today}
                  p={selected}
                  toggle={() => toggle(selected)}
                  edit={can ? () => setEdit(selected) : null}
                />
                <ProjectContent signals={signals} key={JSON.stringify([app.userId, app.activeWorkspaceId, selected.id])} p={selected} app={app} today={today} />
              </div>
            ) : (
              <p>Projekt už není dostupný.</p>
            )}
          </>
        ) : (
          <>
            <div className="pj-top pj-collection-title">
              <h1>Projekty</h1>
              <label className="pj-search">
                <Search size={17} />
                <input
                  type="search"
                  aria-label="Hledat projekty"
                  placeholder="Hledat projekty…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </label>

              <div className="pj-tabs">
                {[LayoutGrid, List].map((Icon, i) => (
                  <button
                    key={i}
                    aria-label={i ? "Seznam" : "Karty"}
                    aria-pressed={list === !!i}
                    onClick={() => {
                      setList(!!i);
                      save(key + ":view", [i ? "list" : "grid"]);
                    }}
                  >
                    <Icon size={17} />
                  </button>
                ))}
              </div>
              {can && (
                <>
                  <IconButton
                    icon={Sparkles}
                    label="Navrhnout projekt s AI"
                    onClick={() => setAi(true)}
                  />
                  <Button
                    aria-label="Nový projekt"
                    onClick={() => setEdit(true)}
                  >
                    <Plus size={18} />
                    <span>Nový projekt</span>
                  </Button>
                </>
              )}
            </div>
            <div className="pj-collection-toolbar">
              <div className="pj-filters">
                {Object.entries(filters).map(([k, label]) => (
                  <button
                    key={k}
                    aria-pressed={tab === k}
                    onClick={() => setTab(k)}
                  >
                    {label}{" "}
                    <small>
                      {filtered.filter((p) => matches(p, k)).length}
                    </small>
                  </button>
                ))}
              </div>
              <div className="pj-tools">
                {(tab === "all" || tab === "star") && (
                  <IconButton
                    label="Seskupit podle stavu"
                    aria-pressed={grouped}
                    icon={Group}
                    onClick={() => setGrouped(!grouped)}
                  />
                )}
                <Select
                  aria-label="Řazení projektů"
                  options={order}
                  value={sort}
                  onChange={setSort}
                />
              </div>
            </div>
            {sections.map(({ status, items }) => (
              <section key={status}>
                {status && (
                  <h2>
                    {filters[status]} · {items.length}
                  </h2>
                )}
                <div className={list ? "pj-list" : "pj-grid"}>
                  {items.map((p) => (
                    <article
                      key={p.id}
                      className="pj-card" data-late={p.late || undefined}
                      style={{ "--pj": p.color || colors[theme(p)] }}
                    >
                      <Cover p={p} toggle={() => toggle(p)} />
                      <div className="pj-info">
                        <div className="pj-copy">
                          <button
                            className="pj-title"
                            onClick={() => app.openProject(p.id)}
                          >
                            {p.name}
                          </button>
                          <p>
                            {tab === "all" || tab === "star"
                              ? PROJ_STATUS[p.status]?.label + " · "
                              : ""}
                            {list&&p.brief.issues.length ? <span className="pb-alert">{p.brief.title}</span> : p.description}
                          </p>
                        </div>
                        {can && (
                          <IconButton
                            icon={Ellipsis}
                            label={"Upravit · " + p.name}
                            onClick={() => setEdit(p)}
                          />
                        )}
                      </div>
                      <Progress p={p} />
                      {p.next ? (
                        <div className="pj-next">
                          <button
                            type="button"
                            className="pj-next-task"
                            onClick={() => app.setTaskDetail(p.next.id)}
                          >
                            <StatusGlyph status={p.next.status} />
                            <span>{p.next.title}</span>
                          </button>
                          <Due
                            task={p.next}
                            today={today}
                            onClick={can ? () => app.setTaskDetail(p.next.id, "due") : undefined}
                          />
                        </div>
                      ) : (
                        <span className="pj-next">
                          <Check size={16} />
                          {p.done ? "Vše hotovo" : "Zatím bez úkolů"}
                        </span>
                      )}
                    </article>
                  ))}
                </div>
              </section>
            ))}
            {!visible.length && (
              <div className="pj-empty">
                Žádné projekty v tomto výběru.
                <Button
                  variant="secondary"
                  onClick={() => {
                    setTab("all");
                    setQ("");
                  }}
                >
                  Zobrazit všechny
                </Button>
              </div>
            )}
          </>
        )}
      </div>
      {edit && can && (
        <ProjectForm
          p={edit === true ? null : edit}
          app={app}
          close={(status) => {
            if (typeof status === "string" && !detail) {
              setTab(status);
              setQ("");
            }
            setEdit(null);
          }}
        />
      )}
      {ai && can && renderGenerator(() => setAi(false))}
    </DesignRoot>
  );
}
