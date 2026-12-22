import { openNativeDatePicker } from "../../utils/openNativeDatePicker.js";
import { scheduled } from "./today";
import { useState } from "react";
import {
  NotebookPen,
  Sparkles,
  Check,
  ListChecks,
  ListTree,
  Clock,
  CalendarDays,
  ArrowLeft,
  ChevronDown,
  WandSparkles,
  Flag,
  Pencil,
  Layers,
} from "lucide-react";
import { parse, duration, when, priorities } from "./model.js";
import { fold } from "./catalog.mjs";
import { Chip, allTags } from "./tags";
import { ProjectSelect, ProjectGlyph } from "./library";
import { Field, Select, WindowActions } from "../../design/Controls.jsx";
import Button from "../../components/ui/Button.jsx";
import { priorityOptions } from "../../components/pickers/pickers.jsx";

const samples = [
  [
    "Web",
    "Připravit návrh webu zítra (45 min). Vybrat fotografie (25 min). Odeslat návrh klientovi (15 min).",
  ],
  [
    "Porada",
    "Sepsat program porady dnes (20 min)\nPozvat kolegy (10 min)\nPřipravit podklady na schůzku zítra (30 min)",
  ],
];
function divide(raw, data) {
  const library = allTags(data);
  const known = new Set(data.tasks.map((t) => fold(t.title)));
  return raw
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .split(/\n+|;\s*|\.\s+(?=\p{Lu})/u)
    .map((s) =>
      s
        .trim()
        .replace(/^(?:[-*•]|\d+[.)])\s+/, "")
        .replace(/\.$/, ""),
    )
    .filter(Boolean)
    .map((s) => {
      const explicit = s.match(/\(?(\d{1,4})\s*min(?:ut)?\b\)?/i);
      const task = parse(
        explicit ? s.replace(explicit[0], "").trim() : s,
        data.projects,
        library,
      );
      const title = fold(task.title);
      const duplicate = known.has(title);
      known.add(title);
      const suggested = [
        ["Web", /web|strank/],
        ["Foto", /fot[oik]|snimk/],
        ["Design", /navrh|design|grafik/],
        ["Schůzky", /porad|schuz|pozvat/],
        ["Vývoj", /testov|kodu/],
      ]
        .filter(([, re]) => re.test(title))
        .map(([tag]) => tag)
        .filter((tag) => library.some((t) => fold(t.name) === fold(tag)));
      const min = explicit
        ? Math.max(1, Math.min(+explicit[1], 1440))
        : /odeslat|poslat|zavolat|pozvat/.test(title)
          ? 15
          : /navrh|pripravit/.test(title)
            ? 45
            : 30;
      return {
        ...task,
        min,
        tags: [...new Set([...task.tags, ...suggested])],
        selected: !duplicate,
        duplicate,
        match: data.tasks.find(
          (v) => v.status !== "done" && fold(v.title) === title,
        )?.id,
      };
    })
    .filter((t) => t.title.trim());
}
export function Batch({ data, text, commit, active, doneToday }) {
  const [noteList, showNotes] = useState(false);
  const [input, type] = useState(text || ""),
    [items, set] = useState([]),
    [empty, warn] = useState(false),
    [parent, title] = useState(""),
    [mode, select] = useState(0),
    [p, project] = useState(0),
    [defaultPriority, setDefaultPriority] = useState("none");
  const chosen = items.filter((t) => t.selected),
    total = chosen.filter((t) => !t.merge).reduce((a, t) => a + t.min, 0);
  const update = (item, part) =>
    set(items.map((t) => (t === item ? { ...item, ...part } : t)));
  const free =
    data.capacity -
    [...active.filter(scheduled), ...doneToday].reduce((a, t) => a + t.min, 0);
  function apply() {
    if (mode) {
      const tasks = {
        ...parse("", data.projects),

        p,
        title: parent.trim(),
        min: total,
        tags: [...new Set(chosen.flatMap((t) => t.tags))],
        steps: chosen.map((t) => ({ title: t.title.trim(), done: false })),
      };
      commit([tasks, ...data.tasks]);
      return;
    }
    const additions = chosen
      .filter((t) => !t.merge)
      .map((t) => {
        const task = { ...t };
        for (const key of ["selected", "merge", "duplicate", "match"])
          delete task[key];
        return {
          ...task,

          p: p || task.p,
          title: task.title.trim(),
        };
      });
    commit([
      ...additions,
      ...data.tasks.map((v) =>
        chosen
          .filter((t) => t.merge && t.match === v.id)
          .reduce(
            (a, t) => ({
              ...a,
              due: t.due || a.due,
              p: p || t.p || a.p,
              priority: t.priority === "none" ? a.priority : t.priority,
              tags: [...new Set([...a.tags, ...t.tags])],
            }),
            v,
          ),
      ),
    ]);
  }
  if (!items.length)
    return (
      <div className="aiModalBody">
        <div className="aiComposer">
          <textarea
            rows="4"
            aria-label="Zadání"
            placeholder="Vlož poznámky z porady, odrážky nebo jen napiš, co je potřeba zařídit…"
            value={input}
            onChange={(e) => {
              warn(false);
              type(e.target.value);
            }}
          />
          <div className="aiComposerBar">
            {data.notes.length > 0 ? (
              <button
                type="button"
                className="aiMiniChip is-accent"
                aria-expanded={noteList}
                onClick={() => showNotes((v) => !v)}
              >
                <NotebookPen size={13} />
                <span>Vložit z poznámky</span>
                <ChevronDown size={13} />
              </button>
            ) : <span />}
            <div className="aiSamplesInline">
              {samples.map(([label, value]) => (
                <button
                  type="button"
                  key={label}
                  className="aiMiniChip"
                  onClick={() =>
                    type([input.trim(), value].filter(Boolean).join("\n"))
                  }
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {noteList && data.notes.length > 0 && (
          <div className="aiNotesDrop">
            {data.notes.map((n) => (
              <button
                type="button"
                key={n.id}
                onClick={() => {
                  type(
                    [input.trim(), n.body.trim() || n.title]
                      .filter(Boolean)
                      .join("\n"),
                  );
                  if (
                    !p &&
                    !input.trim() &&
                    data.projects.some(
                      (a) => a.id === n.p && a.status === "active",
                    )
                  )
                    project(n.p);
                  if (!parent) title(n.title);
                  showNotes(false);
                }}
              >
                <NotebookPen size={13} />
                <span>{n.title}</span>
              </button>
            ))}
          </div>
        )}

        <div className="aiSeg" role="group" aria-label="Výsledek">
          {[
            [ListChecks, "Samostatné úkoly"],
            [ListTree, "Jeden úkol s podúkoly"],
          ].map(([_Icon, label], i) => (
            <button
              type="button"
              key={i}
              aria-pressed={i === mode}
              onClick={() => select(i)}
            >
              <_Icon size={14} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {mode === 1 && (
          <label className="aiParentField">
            Název hlavního úkolu
            <input
              value={parent}
              onChange={(e) => title(e.target.value)}
              placeholder="Např. Spuštění webu"
            />
          </label>
        )}

        <div className="aiMetaRow">
          <ProjectSelect
            projects={data.projects.filter((v) => v.status === "active")}
            value={p}
            change={project}
          />
          <Field label="Výchozí priorita">
            <Select
              value={defaultPriority}
              onChange={setDefaultPriority}
              options={priorityOptions.map((o) => ({
                ...o,
                value: o.value || "none",
              }))}
            />
          </Field>
        </div>

        <small className="aiQuietNote">
          <Sparkles size={13} />
          <span>Návrh vznikne v prohlížeči — před uložením vše upravíš.</span>
        </small>
        {empty && (
          <small role="alert" className="red">
            Doplň aspoň jeden název úkolu.
          </small>
        )}
        <WindowActions>
        <Button
          disabled={!input.trim() || (!!mode && !parent.trim())}
          onClick={() => {
            const raw = divide(input, data);
            const result = defaultPriority === "none"
              ? raw
              : raw.map((t) => (t.priority === "none" ? { ...t, priority: defaultPriority } : t));
            warn(!result.length);
            set(result);
          }}
        >
          <WandSparkles size={16} aria-hidden="true" />
          Navrhnout úkoly
        </Button>
        </WindowActions>
      </div>
    );
  return (
    <>
      <div className="assistStats">
        <div className="bar">
          <Layers />
          <b>
            {mode
              ? parent
              : "Vybráno · " + chosen.length + " z " + items.length}
          </b>
          <small>
            <Clock />
            {duration(total)}
          </small>
        </div>
        <small>
          {total === 0
            ? "Bez další práce"
            : free >= total
              ? "Do dnešní kapacity se vejde celý výběr."
              : "Na celý výběr dnes chybí " +
                duration(total - Math.max(free, 0)) +
                "."}
        </small>
      </div>
      <small>
        {mode
          ? "Podúkoly převezmou společný projekt. Vlastní termíny se neuloží."
          : "Shodné názvy jsou vynechané. Tužkou můžeš upravit návrh."}
      </small>
      <div className="batchItems">
        {items.map((t, i) => {
          const pr = data.projects.find((a) => a.id === (p || t.p));
          return (
            <div key={i} className="batchItem">
              <button
                className="batchPick"
                aria-pressed={t.selected}
                onClick={() =>
                  update(t, { selected: !t.selected, merge: false })
                }
              >
                <i>{t.selected && <Check />}</i>
                <span>
                  <b>{t.title || "Doplň název"}</b>
                  <span>
                    {pr && (
                      <small>
                        <ProjectGlyph project={pr} />
                        {pr.name}
                      </small>
                    )}
                    {!mode && t.due && (
                      <small>
                        <CalendarDays />
                        {when(t.due)}
                      </small>
                    )}
                    {!mode && t.priority !== "none" && (
                      <small>
                        <Flag />
                        {priorities[t.priority]}
                      </small>
                    )}
                    <small>
                      <Clock />
                      {duration(t.min)}
                    </small>
                  </span>
                  {t.tags.length > 0 && (
                    <span>
                      {t.tags.map((name) => (
                        <Chip key={name} data={data} name={name} />
                      ))}
                    </span>
                  )}
                </span>
              </button>
              <details>
                <summary aria-label={"Upravit návrh " + (i + 1)}>
                  <Pencil />
                  <ChevronDown />
                </summary>
                <label>
                  Název
                  <input
                    value={t.title}
                    onChange={(e) =>
                      update(t, {
                        title: e.target.value,
                        merge: false,
                        match: undefined,
                        duplicate: false,
                      })
                    }
                  />
                </label>
                <div className="pair">
                  <label>
                    Odhad (min)
                    <input
                      type="number"
                      min="1"
                      max="1440"
                      value={t.min || ""}
                      onChange={(e) =>
                        update(t, { min: Number(e.target.value) })
                      }
                    />
                  </label>
                  {!mode && (
                    <label>
                      Termín
                      <input
                        type="date"
                        onClick={openNativeDatePicker}
                        value={t.due}
                        onChange={(e) => update(t, { due: e.target.value })}
                      />
                    </label>
                  )}
                </div>
                {t.tags.length > 0 && (
                  <button
                    className="removeTags"
                    onClick={() => update(t, { tags: [] })}
                  >
                    Odebrat štítky
                  </button>
                )}
              </details>
              {t.duplicate && (
                <small>
                  Shodný název
                  {t.merge
                    ? " · doplní štítky a zadaný termín, prioritu či projekt"
                    : ""}
                </small>
              )}
              {!mode && t.match != null && (
                <div className="seg">
                  {["Přeskočit", "Vytvořit", "Sloučit"].map((s, k) => (
                    <button
                      key={k}
                      aria-pressed={k === (!t.selected ? 0 : t.merge ? 2 : 1)}
                      onClick={() =>
                        update(t, { selected: k > 0, merge: k === 2 })
                      }
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {mode === 1 && total > 1440 && (
        <small className="red">
          Uprav odhad hlavního úkolu na nejvýše 24 h.
        </small>
      )}
      <WindowActions>
        <Button variant="secondary" onClick={() => set([])}>
          <ArrowLeft size={16} aria-hidden="true" />
          Zadání
        </Button>
        <Button
          disabled={
            !chosen.length ||
            chosen.some(
              (t) =>
                !t.title.trim() ||
                !Number.isInteger(t.min) ||
                t.min < 1 ||
                t.min > 1440,
            ) ||
            (mode === 1 && total > 1440)
          }
          onClick={apply}
        >
          {mode ? "Vytvořit úkol" : "Přidat vybrané"}
        </Button>
      </WindowActions>
    </>
  );
}
