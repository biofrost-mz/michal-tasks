import { useState } from "react";
import { Pencil, Plus, ChevronDown, Zap, ArrowUpRight } from "lucide-react";
import { SegmentedControl } from "../../design/Controls.jsx";
import { Button } from "../../components/ui/index.js";
import { rules, personalLinks } from "../../context/tagStudio.js";
import { Artwork } from "./Artwork.jsx";
import { useStudio, Pin, Chip, Task, colorVars } from "./Elements.jsx";
export default function Detail({ row }) {
  const { show, canEdit, pin, rows, today, app, select } = useStudio();
  const [tab, set] = useState("tasks");
  const { tasks, meta } = row;
  const projects = [...new Set(tasks.map((t) => t.projectId).filter(Boolean))];
  const done = tasks.filter((t) => t.status === "done"),
    open = tasks.filter((t) => t.status !== "done");
  const late = open.filter((t) => t.dueDate && t.dueDate < today);
  const notes = (app.notes || []).filter(
    (n) =>
      n.workspaceId === app.activeWorkspaceId &&
      n.status !== "deleted" &&
      Array.isArray(n.tags) &&
      n.tags.some(
        (name) =>
          typeof name === "string" &&
          name.trim().toLowerCase() === row.name.toLowerCase(),
      ),
  );
  const related = rows
    .filter((t) => t !== row && !t.archived)
    .map((t) => [t, tasks.filter((task) => task.hits.includes(t.id)).length])
    .filter(([, n]) => n)
    .sort((a, b) => b[1] - a[1]);
  return (
    <div className="tg-detail" style={colorVars(row.color)}>
      <header className="tg-hero">
        <Artwork />
        <h2>{row.name}</h2>
        <p>
          {tasks.length}{" "}
          {tasks.length === 1
            ? "úkol"
            : tasks.length >= 2 && tasks.length <= 4
              ? "úkoly"
              : "úkolů"}{" "}
          · {projects.length}{" "}
          {projects.length === 1
            ? "projekt"
            : projects.length >= 2 && projects.length <= 4
              ? "projekty"
              : "projektů"}
        </p>
        <div className="tg-inline">
          {canEdit && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => show("edit", row)}
            >
              <Pencil size={14} />
              Upravit
            </Button>
          )}
          <Pin active={meta.pin} onClick={() => pin(row)} />
        </div>
      </header>
      <section className="tg-stack">
        {meta.description && <p>{meta.description}</p>}
        {row.archived ? (
          <small>V osobním archivu</small>
        ) : (
          meta.rule &&
          meta.rule !== "none" && (
            <small className="tg-inline">
              <Zap size={14} />
              {rules[meta.rule]} {meta.rule === "text" && "· " + meta.words} ·
              místní pravidlo
            </small>
          )
        )}
        <SegmentedControl
          label="Detail štítku"
          value={tab}
          onChange={set}
          options={[
            { value: "tasks", label: "Úkoly" },
            { value: "info", label: "Přehled" },
            { value: "links", label: "Vazby" },
          ]}
        />
        {tab === "tasks" && (
          <>
            <div>
              <div className="tg-between">
                <h3>
                  Otevřené <small>{open.length}</small>
                </h3>
                {canEdit && !row.archived && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => show("assign", row)}
                  >
                    <Plus size={15} />
                    Přiřadit
                  </Button>
                )}
              </div>
              {canEdit && !row.archived && app.addTask && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => show("newtask", row)}
                >
                  <Plus size={15} /> Nový úkol
                </Button>
              )}
              {open.map((t) => (
                <Task task={t} tag={row} key={t.id} />
              ))}
              {!open.length && <p>Žádné otevřené úkoly.</p>}
            </div>
            {!!done.length && (
              <details>
                <summary className="tg-between">
                  <h3>
                    Hotové <small>{done.length}</small>
                  </h3>
                  <ChevronDown size={16} />
                </summary>
                {done.map((t) => (
                  <Task key={t.id} tag={row} task={t} />
                ))}
              </details>
            )}
          </>
        )}
        {tab === "info" && (
          <>
            <div className="tg-stats">
              {[
                ["Otevřené", open.length],
                ["Hotové", done.length],
                ["Po termínu", late.length],
              ].map(([label, n]) => (
                <div key={label}>
                  <small>{label}</small>
                  <strong>{n}</strong>
                </div>
              ))}
            </div>
            <div>
              <div className="tg-between">
                Dokončeno{" "}
                <strong>
                  {tasks.length
                    ? Math.round((done.length / tasks.length) * 100)
                    : 0}{" "}
                  %
                </strong>
              </div>
              <progress max={tasks.length || 1} value={done.length} />
            </div>
            <small>
              Přímo přiřazeno ·{" "}
              {tasks.filter((t) => t.tagIds.includes(row.id)).length} z{" "}
              {tasks.length}
            </small>
            <small>
              Poslední změna přiřazeného úkolu ·{" "}
              {tasks.some((t) => t.updatedAt)
                ? new Date(
                    Math.max(...tasks.map((t) => t.updatedAt || 0)),
                  ).toLocaleDateString("cs-CZ")
                : "Nedostupná"}
            </small>
            {meta.until && (
              <p>
                Platnost do{" "}
                {new Date(meta.until + "T12:00:00").toLocaleDateString("cs-CZ")}
              </p>
            )}
          </>
        )}
        {tab === "links" && (
          <>
            <h3>Projekty s tímto štítkem</h3>
            {projects.map((id) => (
              <div className="tg-between" key={id}>
                {app.projects.find((p) => p.id === id)?.name ||
                  "Nedostupný projekt"}
                <b>{tasks.filter((t) => t.projectId === id).length}</b>
              </div>
            ))}
            {!projects.length && <small>Žádné propojené projekty.</small>}
            {!!notes.length && (
              <>
                <h3>Poznámky se stejným štítkem</h3>
                {notes.map((n) => (
                  <button
                    key={n.id}
                    className="tg-between"
                    onClick={() => app.openNote(n.id)}
                  >
                    {n.title || "Bez názvu"}
                    <ArrowUpRight size={16} />
                  </button>
                ))}
                <small>
                  Poznámky ukládají název štítku. Při přejmenování nebo
                  odstranění jim zůstane původní text.
                </small>
              </>
            )}
            <div className="tg-between">
              <h3>Osobní vazby</h3>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => show("personal-links", row)}
              >
                Upravit
              </Button>
            </div>
            {personalLinks(meta).map((l) => {
              const items = app[l.type] || [];
              const item = items.find(
                (t) =>
                  (l.type === "workspaceMembers" ? t.userId : t.id) === l.id,
              );
              return (
                <div key={l.type + l.id} className="tg-between">
                  {item?.name ||
                    item?.title ||
                    item?.text ||
                    item?.displayName ||
                    item?.email ||
                    "Nedostupná položka"}
                </div>
              );
            })}
            <h3>Často spolu</h3>
            {related.map(([t, n]) => (
              <button
                key={t.id}
                className="tg-between"
                onClick={() => select(t)}
              >
                <Chip row={t} />
                <span className="tg-inline">
                  {n}× <ArrowUpRight size={16} />
                </span>
              </button>
            ))}
            {!related.length && <small>Žádné společné štítky.</small>}
          </>
        )}
      </section>
    </div>
  );
}
