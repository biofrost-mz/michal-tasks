import { useState } from "react";
import { ChevronRight, Plus, Folder, Check, FolderOpen } from "lucide-react";
import { Art, icons, colors, ProjectIcon } from "../projects/ProjectArt";
import { NoteMark, Cover } from "../notes/Cover";
import { Dropdown } from "./dropdown";
import { when } from "./model.js";

const artIndex = (p) => p.art ?? 0;
export function ProjectGlyph({ project: p }) {
  if (!p) return <Folder style={{ color: "var(--muted)" }} />;
  return <ProjectIcon project={p} fallbackIndex={artIndex(p)} size={16} style={{ color: p?.color || "var(--muted)" }} />;
}
export function ProjectSelect({ projects, value, change, create }) {
  const items = [null, ...projects];
  if (create) items.push({ id: "new", name: "Nový projekt" });
  return (
    <Dropdown
      label="Projekt"
      create={create}
      value={value}
      change={(v) => (v === "new" ? create() : change(v === "0" ? 0 : v))}
      items={items.map((p) => [p?.id || 0, p?.name || "Bez projektu"])}
      icons={items.map((p) =>
        p?.id === "new" ? Plus : () => <ProjectGlyph project={p} />,
      )}
    />
  );
}
function Picture({ p, wide = false }) {
  const idx = artIndex(p);
  return (
    <span className={"projectArt" + (wide ? " wide" : "")}>
      <Art i={idx} />
      <span>
        <ProjectIcon project={p} fallbackIndex={idx} size={22} />
      </span>
      {wide && <b>{p.name || "Název projektu"}</b>}
    </span>
  );
}
export function ProjectList({ data, open, all = false }) {
  return (
    <>
      <div className="projectShelf">
        {data.projects
          .filter((p) => all || p.status === "active")
          .slice(0, all ? undefined : 8)
          .map((p) => {
            const list = data.tasks.filter((t) => t.p === p.id),
              done = list.filter((t) => t.status === "done").length;
            const pc = list.length ? Math.round((done / list.length) * 100) : 0;
            return (
              <button
                key={p.id}
                onClick={() => open("Projekt", p.id)}
                style={{ "--tone": p.color }}
              >
                <Picture p={p} />
                <span className="pSummary">
                  <span className="bar">
                    <b>{p.name}</b>
                    <small>{pc} %</small>
                  </span>
                  <span className="track">
                    <div style={{ width: pc + "%" }} />
                  </span>
                  <small>
                    {list.length
                      ? done + " z " + list.length + " hotovo"
                      : "Zatím bez úkolů"}
                    {p.status === "done" && " · Dokončeno"}
                  </small>
                </span>
                <ChevronRight />
              </button>
            );
          })}
      </div>
      <button
        hidden={!data.can}
        className="addItem"
        onClick={() => open("Nový projekt")}
      >
        <Plus />
        Nový projekt
      </button>
    </>
  );
}
export function NewProject({ data, patch, back, onCreate }) {
  const [name, set] = useState(""),
    [art, pick] = useState(data.projects.length % icons.length),
    [desc, description] = useState("");
  const project = {
    name: name.trim(),
    desc: desc.trim(),
    art,
    color: colors[art],
    status: "active",
  };
  return (
    <form
      className="edit projectEditor"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!project.name) return;
        const created = await patch({ newProject: project });
        if (!created) return;
        onCreate?.(created.id);
        back();
      }}
    >
      <Picture p={project} wide />
      <label>
        Název projektu
        <input
          name="subject"
          required
          placeholder="Např. Nový web"
          maxLength={80}
          value={name}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <label>
        Popis
        <textarea
          rows="2"
          placeholder="Co je cílem projektu?"
          maxLength={300}
          value={desc}
          onChange={(e) => description(e.target.value)}
        />
      </label>
      <div className="fieldName">Motiv projektu</div>
      <div className="themeGrid">
        {icons.map((Icon, i) => (
          <button
            type="button"
            key={i}
            style={{ "--tone": colors[i] }}
            aria-label={
              ["Vrstvy", "Kniha", "Káva", "Kód", "Fotoaparát", "Dům"][i]
            }
            aria-pressed={i === art}
            onClick={() => pick(i)}
          >
            <Icon />
            {i === art && <Check />}
          </button>
        ))}
      </div>
      <div className="formEnd">
        <button type="button" onClick={back}>
          Zrušit
        </button>
        <button className="primary" disabled={!project.name}>
          Vytvořit projekt
        </button>
      </div>
    </form>
  );
}
export function Notes({ data, open, all = false }) {
  return (
    <>
      <div className="noteShelf">
        {data.notes.slice(0, all ? undefined : 4).map((n) => (
          <button key={n.id} onClick={() => open("Poznámka", n.id)}>
            <NoteMark note={n} cover={n.cover} />
            <span>
              <b>{n.title}</b>
              <span>{n.body}</span>
              <small>
                <FolderOpen />
                {data.projects.find((p) => p.id === n.p)?.name ||
                  "Bez projektu"}
                <time>{when(n.date)}</time>
              </small>
            </span>
          </button>
        ))}
      </div>
      <button
        hidden={!data.can}
        className="addItem"
        onClick={() => open("Nová poznámka")}
      >
        <Plus />
        Nová poznámka
      </button>
    </>
  );
}
export function NoteEditor({ data, patch, back }) {
  const [p, choose] = useState(0);
  const [title, set] = useState("");
  const style = { color: 2 };
  return (
    <form
      className="edit"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!title.trim()) return;
        if (
          !(await patch({
            newNote: {
              title: title.trim(),
              body: e.currentTarget.body.value,
              p,
            },
          }))
        )
          return;
        back();
      }}
    >
      <div className="noteCover">
        <Cover color={style.color} />
        <NoteMark cover={style} />
        <b>{title || "Nová poznámka"}</b>
      </div>
      <label>
        Název
        <input
          name="subject"
          required
          value={title}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <label>
        Text
        <textarea rows="5" name="body" />
      </label>
      <ProjectSelect projects={data.projects} value={p} change={choose} />
      <div className="formEnd">
        <button type="button" onClick={back}>
          Zrušit
        </button>
        <button className="primary" disabled={!title.trim()}>
          Uložit poznámku
        </button>
      </div>
    </form>
  );
}
