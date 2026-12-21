import { initialPicks } from "./model.js";
import { Chip, allTags } from "./tags";
import * as D from "@radix-ui/react-dialog";
import { NewProject } from "./library";
import { X, FolderPlus } from "lucide-react";
import { ProjectSelect, ProjectGlyph } from "./library";
import { Dropdown } from "./dropdown";
import { ArrowUpRight, AlarmClock } from "lucide-react";
import { scheduled, schedule } from "./today";
import { useState, useRef, useContext } from "react";
import { PortalHost } from "../../design/DesignRoot.jsx";
import { Tag as TagIcon, ChevronLeft, ChevronRight } from "lucide-react";
import TagsPickerSheet from "../../components/task-drawer/TagsPickerSheet.jsx";
import {
  Check,
  Star,
  Ellipsis,
  Repeat,
  Flag,
  Clock,
  CalendarDays,
  ListChecks,
  Plus,
  ChevronDown,
  ArrowUp,
  SlidersHorizontal,
  Sparkles,
  Copy,
} from "lucide-react";
import { parse, labels, priorities, duration, when, day } from "./model.js";
import { buildTaskSuggestionReason } from "../../services/dashboardService";
export function Dot({ status }) {
  return <i data-status={status}>{status === "done" && <Check />}</i>;
}
export function Row({ t, data, open, update }) {
  const p = data.projects.find((p) => p.id === t.p),
    ref = useRef();
  const more = () => {
    clearTimeout(ref.current);
    open("Možnosti", t.id);
  };
  const stop = () => clearTimeout(ref.current);
  return (
    <div
      className={"row " + (t.overdue ? "late" : t.status)}
      onContextMenu={(e) => {
        e.preventDefault();
        more();
      }}
    >
      <button
        className="dot"
        aria-label={"Stav · " + t.title + " · " + labels[t.status]}
        onClick={() => open("Stav", t.id)}
      >
        <Dot status={t.status} />
      </button>
      <div className="taskTitle">
        <button
          type="button"
          className="taskTitleLink"
          onPointerDown={(e) => {
            if (e.button === 0) ref.current = setTimeout(more, 550);
          }}
          onPointerUp={stop}
          onPointerCancel={stop}
          onPointerLeave={stop}
          onClick={() => open("Detail", t.id)}
        >
          <b>{t.title}</b>
          {t.desc && <small>{t.desc}</small>}
        </button>
        <div className="meta">
          {p && (
            <button type="button" className="metaAction" title={p.name} style={{ "--tone": p.color }}
              onClick={() => data.detail(t.id, "project")} aria-label={"Projekt · " + t.title}>
              <ProjectGlyph project={p} />
              <span className="metaValue">{p.name}</span>
            </button>
          )}
          {t.due && (
            <button type="button" className="metaAction due" onClick={() => data.detail(t.id, "due")}
              aria-label={"Termín · " + t.title}>
              <CalendarDays />
              {when(t.due)}
            </button>
          )}
          <button type="button" className="metaAction" onClick={() => data.detail(t.id, "estimate")}
            aria-label={"Odhad · " + t.title}>
            <Clock />
            {t.min ? duration(t.min) : "Bez odhadu"}
          </button>
          {t.steps.length > 0 && (
            <button type="button" className="metaAction" onClick={() => data.detail(t.id, "subtasks")}
              aria-label={"Podúkoly · " + t.title}>
              <ListChecks />
              {t.steps.filter((s) => s.done).length}/{t.steps.length}
            </button>
          )}
          {t.recurrence && <Repeat />}
          {t.tags.length > 0 && (
            <button type="button" className="metaAction metaTags" aria-label={"Štítky · " + t.title}
              onClick={() => data.detail(t.id, "tags")}>
              {t.tags.slice(0, 2).map((tag) => <Chip key={tag} name={tag} data={data} />)}
              {t.tags.length > 2 && "+" + (t.tags.length - 2)}
            </button>
          )}
        </div>
      </div>
      <button
        className={"flag " + t.priority}
        aria-label={"Priorita · " + t.title}
        title={priorities[t.priority]}
        onClick={() => open("Priorita", t.id)}
      >
        <Flag fill="currentColor" />
      </button>
      <button
        className={"star " + (t.starred ? "on" : "")}
        aria-pressed={!!t.starred}
        aria-label={"Top · " + t.title}
        disabled={!data.can}
        onClick={() => update(t, { starred: !t.starred })}
      >
        <Star fill={t.starred ? "currentColor" : "none"} />
      </button>
      <button aria-label={"Více · " + t.title} onClick={more}>
        <Ellipsis />
      </button>
    </div>
  );
}
export function Group({ list, name, ctx }) {
  const [expand, toggle] = useState(false);
  if (!list.length) return null;
  return (
    <section className="bucket">
      <div className={"bar " + (name === "Po termínu" ? "red" : "")}>
        {name === "Po termínu" && <AlarmClock />}
        <h3>{name}</h3>
        <small>{list.length}</small>
        <span className="groupTime">
          <Clock />
          {duration(list.reduce((sum, t) => sum + t.min, 0))}
        </span>
        {list.length > 3 && (
          <button onClick={() => toggle(!expand)}>
            {expand ? "Méně" : "Další · " + (list.length - 3)}
            <ChevronDown />
          </button>
        )}
      </div>
      {list.slice(0, expand ? undefined : 3).map((t) => (
        <Row key={t.id} t={t} {...ctx} />
      ))}
    </section>
  );
}
export function Quick({ ctx, quick }) {
  const { data, save, open, inputText: text, type } = ctx;
  const temp = parse(text, data.projects, allTags(data));
  return (
    <form
      className="quick"
      onSubmit={(e) => {
        e.preventDefault();
        if (temp.title) {
          save(temp);
        }
      }}
    >
      <div className="bar">
        <button
          type="button"
          aria-label="Nový úkol"
          onClick={() => open("Nový úkol", temp)}
        >
          <Plus />
        </button>
        <input
          ref={quick}
          placeholder="Co potřebuješ udělat?"
          aria-label="Rychlé přidání"
          value={text}
          onChange={(e) => type(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.shiftKey) {
              e.preventDefault();
              open("Nový úkol", temp);
            }
          }}
        />
        <button
          type="button"
          aria-label="Přidat více úkolů"
          title="Rozdělit zadání"
          onClick={() => open("Rozdělit zadání", text)}
        >
          <Sparkles />
        </button>
        <button className="primary" aria-label="Přidat" disabled={!temp.title}>
          <ArrowUp />
        </button>
      </div>
      {text && (
        <div className="tokens">
          {[
            temp.due && when(temp.due),
            temp.remind,
            data.projects.find((p) => p.id === temp.p)?.name,

            temp.priority !== "none" && priorities[temp.priority],
          ]
            .filter(Boolean)
            .join(" · ") ||
            (temp.tags.length ? "" : "Např. zítra v 10:00 @Zentero")}
          {temp.tags.map((name) => (
            <Chip key={name} data={data} name={name} />
          ))}
          <button type="button" onClick={() => open("Nový úkol", temp)}>
            <SlidersHorizontal />
            Detail
          </button>
        </div>
      )}
    </form>
  );
}
export function Editor({ data, save, t, back, update }) {
  const portalHost = useContext(PortalHost);
  const [creating, show] = useState(false);
  const [calOpen, setCalOpen] = useState(false);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [calView, setCalView] = useState(() => {
    if (t.due && /^\d{4}-\d{2}-\d{2}$/.test(t.due)) {
      const [y, m] = t.due.split("-").map(Number);
      return { year: y, month: m - 1 };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [initial] = useState(t);
  const [draft, set] = useState(t),
    [step, text] = useState("");
  const patch = (part) => set({ ...draft, ...part });
  function append() {
    if (step.trim()) {
      patch({ steps: [...draft.steps, { title: step.trim(), done: false }] });
      text("");
    }
  }
  const availableTags = allTags(data).map((item) => ({
    id: item.name,
    name: item.name,
    color: item.color || "#00783D",
  }));
  const MONTHS_CZ = [
    "Leden", "Únor", "Březen", "Duben", "Květen", "Červen",
    "Červenec", "Srpen", "Září", "Říjen", "Listopad", "Prosinec",
  ];
  const calDays = (() => {
    const first = new Date(calView.year, calView.month, 1);
    const startOffset = (first.getDay() + 6) % 7;
    const daysInMonth = new Date(calView.year, calView.month + 1, 0).getDate();
    const prevLast = new Date(calView.year, calView.month, 0).getDate();
    const cells = [];
    for (let i = startOffset - 1; i >= 0; i -= 1) {
      cells.push({ label: prevLast - i, dim: true, iso: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = `${calView.year}-${String(calView.month + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      cells.push({ label: d, dim: false, iso });
    }
    return cells;
  })();
  const todayIso = day();
  return (
    <>
      <D.Root open={creating} onOpenChange={show}>
        <D.Portal container={portalHost}>
          <D.Overlay className="zd-overlay subOverlay" />
          <D.Content className="nestedProject" aria-describedby={undefined}>
            <div className="bar head">
              <span className="modalicon">
                <FolderPlus />
              </span>
              <D.Title>Nový projekt</D.Title>
              <D.Close aria-label="Zavřít">
                <X />
              </D.Close>
            </div>
            <NewProject
              data={data}
              patch={update}
              back={() => show(false)}
              onCreate={(p) => patch({ p })}
            />
          </D.Content>
        </D.Portal>
      </D.Root>

      {/* Glass Calendar Modal inside Nový úkol */}
      <D.Root open={calOpen} onOpenChange={setCalOpen}>
        <D.Portal container={portalHost}>
          <D.Overlay className="zd-overlay subOverlay" />
          <D.Content className="edInnerGlass" aria-describedby={undefined}>
            <div className="edInnerHead">
              <D.Title>Vybrat termín</D.Title>
              <D.Close className="edInnerClose" aria-label="Zavřít">
                <X size={15} />
              </D.Close>
            </div>
            <div className="edCalBody">
              <div className="edCalPresets">
                {[
                  ["Dnes", day()],
                  ["Zítra", day(1)],
                  ["+7 dní", day(7)],
                  ["Bez termínu", ""],
                ].map(([label, date]) => (
                  <button
                    type="button"
                    key={label}
                    className={draft.due === date ? "is-active" : ""}
                    onClick={() => {
                      patch({ due: date, remindAt: null, remind: "" });
                      setCalOpen(false);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="edCalNav">
                <button
                  type="button"
                  aria-label="Předchozí měsíc"
                  onClick={() =>
                    setCalView((v) =>
                      v.month === 0 ? { year: v.year - 1, month: 11 } : { year: v.year, month: v.month - 1 },
                    )
                  }
                >
                  <ChevronLeft size={15} />
                </button>
                <b>{MONTHS_CZ[calView.month]} {calView.year}</b>
                <button
                  type="button"
                  aria-label="Další měsíc"
                  onClick={() =>
                    setCalView((v) =>
                      v.month === 11 ? { year: v.year + 1, month: 0 } : { year: v.year, month: v.month + 1 },
                    )
                  }
                >
                  <ChevronRight size={15} />
                </button>
              </div>
              <div className="edCalGrid">
                {["Po", "Út", "St", "Čt", "Pá", "So", "Ne"].map((w) => (
                  <span key={w} className="edCalDow">{w}</span>
                ))}
                {calDays.map((c, idx) => (
                  <button
                    key={c.iso || `dim-${idx}`}
                    type="button"
                    disabled={c.dim}
                    className={
                      "edCalDay" +
                      (c.dim ? " is-dim" : "") +
                      (c.iso === todayIso ? " is-today" : "") +
                      (c.iso && c.iso === draft.due ? " is-selected" : "")
                    }
                    onClick={() => {
                      patch({ due: c.iso, remindAt: null, remind: "" });
                      setCalOpen(false);
                    }}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
          </D.Content>
        </D.Portal>
      </D.Root>

      {/* Glass Štítky Modal inside Nový úkol */}
      <D.Root open={tagsOpen} onOpenChange={setTagsOpen}>
        <D.Portal container={portalHost}>
          <D.Overlay className="zd-overlay subOverlay" />
          <D.Content className="edInnerGlass edInnerTags" aria-describedby={undefined}>
            <div className="edInnerHead">
              <div className="edInnerTitleInline">
                <D.Title>Štítky</D.Title>
                {draft.title?.trim() && (
                  <>
                    <span className="edInnerSlash" aria-hidden="true">/</span>
                    <span className="edInnerCtx">{draft.title.trim()}</span>
                  </>
                )}
              </div>
              <D.Close className="edInnerClose" aria-label="Zavřít">
                <X size={15} />
              </D.Close>
            </div>
            <div className="td-sheet td-tags-sheet-modal edTagsSheetWrap">
              <TagsPickerSheet
                tags={availableTags}
                selectedIds={draft.tags}
                canEditContent={true}
                onToggleTag={(tagName) => {
                  patch({
                    tags: draft.tags.includes(tagName)
                      ? draft.tags.filter((x) => x !== tagName)
                      : [...draft.tags, tagName],
                  });
                }}
                onCreateTag={(tagName, color) => {
                  const trimmed = tagName.trim();
                  if (!trimmed) return;
                  if (!data.tags?.some((tg) => tg.name?.toLowerCase() === trimmed.toLowerCase())) {
                    update?.({
                      tags: [...(data.tags || []), { name: trimmed, color: color || "#00783D" }],
                    });
                  }
                  if (!draft.tags.includes(trimmed)) {
                    patch({ tags: [...draft.tags, trimmed] });
                  }
                }}
                onDone={() => setTagsOpen(false)}
              />
            </div>
          </D.Content>
        </D.Portal>
      </D.Root>

      <form
        className="edit taskEditor edModernForm"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.title.trim())
            save(
              {
                ...draft,
                title: draft.title.trim(),
                steps: step.trim()
                  ? [...draft.steps, { title: step.trim(), done: false }]
                  : draft.steps,
              },
              initial,
            );
        }}
      >
        {/* Elevated composer card (title + description) */}
        <div className="edComposer">
          <div className="edTitleLine">
            <Dot status={draft.status} />
            <input
              aria-label="Název úkolu"
              required
              placeholder="Co je potřeba udělat?"
              value={draft.title}
              onChange={(e) => patch({ title: e.target.value })}
            />
          </div>
          <textarea
            rows="2"
            aria-label={draft.status === "waiting" ? "Na koho nebo na co čekám" : "Popis"}
            placeholder={
              draft.status === "waiting"
                ? "Na koho nebo na co čekám…"
                : "Přidej popis nebo kontext… (volitelné)"
            }
            value={draft.desc || ""}
            onChange={(e) => patch({ desc: e.target.value })}
          />
        </div>

        <div className="pair edGrid">
          <ProjectSelect
            create={() => show(true)}
            projects={data.projects.filter(
              (p) => p.status === "active" || p.id === draft.p,
            )}
            value={draft.p}
            change={(p) => patch({ p })}
          />
          <Dropdown
            label="Priorita"
            value={draft.priority}
            change={(priority) => patch({ priority })}
            items={Object.entries(priorities)}
            icons={Object.keys(priorities).map((k) => () => (
              <Flag
                className={"priority " + k}
                fill={k === "none" ? "none" : "currentColor"}
              />
            ))}
          />
          <Dropdown
            label="Stav"
            value={draft.status}
            change={(status) => patch({ status })}
            items={Object.entries(labels)}
            icons={Object.keys(labels).map((status) => () => (
              <Dot status={status} />
            ))}
          />
          <div className="edField">
            <span className="edFieldLabel">Termín</span>
            <button
              type="button"
              className="edDateTrigger"
              onClick={() => setCalOpen(true)}
            >
              <CalendarDays size={15} />
              <span>{draft.due ? when(draft.due) : "Vybrat termín"}</span>
              <ChevronDown size={14} />
            </button>
          </div>
          <label className="edField">
            <span className="edFieldLabel">Odhad (min)</span>
            <input
              type="number"
              min="1"
              max="1440"
              required
              value={draft.min}
              onChange={(e) => patch({ min: e.target.value })}
            />
          </label>
        </div>

        <div className="edField">
          <span className="edFieldLabel">Štítky</span>
          <button
            type="button"
            className="edTagsTrigger"
            onClick={() => setTagsOpen(true)}
          >
            <span className="edTagsPills">
              {draft.tags.length ? (
                draft.tags.map((name) => {
                  const found = availableTags.find((tg) => tg.name === name);
                  return (
                    <span key={name} className="edTagPill">
                      <span
                        className="edTagDot"
                        style={{ background: found?.color || "#00783D" }}
                        aria-hidden="true"
                      />
                      {name}
                    </span>
                  );
                })
              ) : (
                <span className="edTagsEmpty">
                  <TagIcon size={14} /> Vybrat štítky…
                </span>
              )}
            </span>
            <span className="edTagsAction">Upravit</span>
          </button>
        </div>

        <details className="extraFields">
          <summary>
            <ListChecks />
            Podúkoly
            <small>
              {draft.steps.filter((s) => s.done).length} / {draft.steps.length}
            </small>
            <ChevronDown />
          </summary>
          {draft.steps.map((s, i) => (
            <button
              type="button"
              className={"step " + (s.done ? "checked" : "")}
              key={i}
              onClick={() =>
                patch({
                  steps: draft.steps.map((v) =>
                    v === s ? { ...s, done: !s.done } : v,
                  ),
                })
              }
            >
              <i>{s.done && <Check />}</i>
              {s.title}
            </button>
          ))}
          <div className="bar">
            <input
              placeholder="Nový podúkol"
              value={step}
              onChange={(e) => text(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  append();
                }
              }}
            />
            <button type="button" aria-label="Přidat podúkol" onClick={append}>
              <Plus />
            </button>
          </div>
        </details>
        {draft.remind && <small>Připomínka · {draft.remind}</small>}
        <div className="formEnd">
          <button type="button" onClick={back}>
            Zrušit
          </button>
          {t.id && (
            <button type="button" onClick={() => data.detail(t.id)}>
              Celý detail
            </button>
          )}
          <button className="primary" disabled={!draft.title.trim()}>
            {t.id != null ? "Uložit úkol" : "Přidat úkol"}
          </button>
        </div>
      </form>
    </>
  );
}
export function Recommendations({ ctx, plan = false }) {
  const { suggestions, open, data, apply } = ctx,
    [copied, set] = useState("");
  const [picked, pick] = useState(() =>
    initialPicks(
      suggestions,
      [...ctx.active.filter(scheduled), ...ctx.doneToday],
      data.capacity,
    ),
  );
  const top = suggestions.filter((t) => picked.includes(t.id));
  const additions = top.filter((t) => !scheduled(t));
  const planned = [...ctx.active.filter(scheduled), ...additions];
  async function addToToday() {
    const ok = await ctx.commit(
      data.tasks.map((t) =>
        additions.some((a) => a.id === t.id) ? { ...t, ...schedule(true) } : t,
      ),
    );
    if (ok) ctx.choose("Dnes");
  }
  const reason = (t) =>
    buildTaskSuggestionReason({
      ...t,
      due: t.due && when(t.due),
      waitingFor: t.waitingFor,
      hasSubtasks: t.steps.length,
      doneSubtasks: t.steps.filter((s) => s.done).length,
    });
  const usedMins =
    planned.reduce((a, b) => a + (b.min || 0), 0) +
    ctx.doneToday.reduce((a, b) => a + (b.min || 0), 0);
  const capMins = data.capacity || 0;
  const capPct = capMins > 0 ? Math.min(100, Math.round((usedMins / capMins) * 100)) : 0;
  const freeMins = Math.max(0, capMins - usedMins);
  const ringR = 25;
  const ringCirc = 2 * Math.PI * ringR;
  const ringOffset = ringCirc - (capPct / 100) * ringCirc;
  const edgeOf = (t) => {
    if (t.overdue) return "#EF4444";
    if (t.priority === "high") return "#F59E0B";
    if (t.priority === "medium") return "#3B82F6";
    return "#00783D";
  };
  const pillClsOf = (t) => {
    if (t.overdue) return "dp-pill dp-pill-red";
    if (t.priority === "high") return "dp-pill dp-pill-amber";
    if (t.priority === "medium") return "dp-pill dp-pill-blue";
    return "dp-pill dp-pill-muted";
  };
  return (
    <>
      {plan && (
        <div className="dp-cap-card">
          <div className="dp-ring-wrap" aria-label={`Využití denní kapacity ${capPct} %`}>
            <svg width="60" height="60" viewBox="0 0 60 60" aria-hidden="true">
              <circle cx="30" cy="30" r={ringR} fill="none" stroke="currentColor" strokeOpacity="0.12" strokeWidth="5.5" />
              <circle
                cx="30"
                cy="30"
                r={ringR}
                fill="none"
                stroke="var(--dp-emerald, #00783D)"
                strokeWidth="5.5"
                strokeLinecap="round"
                strokeDasharray={ringCirc}
                strokeDashoffset={ringOffset}
                style={{ transition: "stroke-dashoffset 0.25s ease" }}
              />
            </svg>
            <div className="dp-ring-label">
              <b>{capPct}%</b>
            </div>
          </div>
          <div className="dp-cap-right">
            <div className="dp-cap-stats">
              <div className="dp-stat">
                <small>Úkoly</small>
                <b>{planned.length}</b>
              </div>
              <div className="dp-stat">
                <small>Plán</small>
                <b>{usedMins ? duration(usedMins) : "0 min"}</b>
              </div>
              <div className="dp-stat">
                <small>Volno</small>
                <b>{capMins ? (freeMins ? duration(freeMins) : "0 min") : "—"}</b>
              </div>
            </div>
            <div className="dp-cap-note">
              Předvýběr jen do volné kapacity · přesuny ručně
            </div>
          </div>
        </div>
      )}
      <div className="proposals">
        {(plan ? [false, true] : [null]).map((inDay) => {
          const rows = suggestions.filter(
            (t) => inDay === null || scheduled(t) === inDay,
          );
          if (!rows.length) return null;
          return (
            <section key={String(inDay)}>
              {plan && (
                <div className="sectionLine bar">
                  <h3>{inDay ? "Už v mém dni" : "Přidat na dnešek"}</h3>
                  <small>{rows.length}</small>
                  {inDay && (
                    <small className="inDayLabel">V plánu zůstanou</small>
                  )}
                </div>
              )}
              {rows.map((t) => {
                const project = data.projects.find((p) => p.id === t.p);
                const selected = picked.includes(t.id);
                const context = t.overdue
                  ? "Po termínu · " + when(t.due)
                  : t.steps.length
                    ? "Podúkoly · " +
                      t.steps.filter((s) => s.done).length +
                      " / " +
                      t.steps.length
                    : t.priority === "high"
                      ? "Vysoká priorita"
                      : labels[t.status];
                const toggle = () => {
                  set("");
                  pick(
                    selected
                      ? picked.filter((id) => id !== t.id)
                      : [...picked, t.id],
                  );
                };
                return (
                  <div
                    key={t.id}
                    className={"proposal" + (plan && selected ? " is-selected" : "")}
                    style={plan ? { "--dp-edge": edgeOf(t) } : undefined}
                  >
                    <button
                      className="proposalMain"
                      disabled={plan && t.locked && !scheduled(t)}
                      title={t.locked ? "Den zamčený v Plánu" : reason(t)}
                      aria-pressed={plan ? selected : undefined}
                      onClick={plan ? toggle : () => open("Upravit úkol", t.id)}
                    >
                      {plan ? (
                        <i>{selected && <Check />}</i>
                      ) : (
                        <Dot status={t.status} />
                      )}
                      <span>
                        <b>{t.title}</b>
                        <small>
                          {project && (
                            <span>
                              <ProjectGlyph project={project} />
                              {project.name}
                            </span>
                          )}
                          <span className={plan ? pillClsOf(t) : t.overdue ? "red" : ""}>
                            {!plan && (t.overdue ? (
                              <AlarmClock />
                            ) : t.steps.length ? (
                              <ListChecks />
                            ) : t.priority === "high" ? (
                              <Flag
                                className="priority high"
                                fill="currentColor"
                              />
                            ) : (
                              <Dot status={t.status} />
                            ))}
                            {plan && !inDay && t.planDay
                              ? (t.locked ? "Zamčeno · " : "Přesunout · ") +
                                when(t.planDay)
                              : context}
                          </span>
                        </small>
                      </span>
                      <small className={plan ? "dp-pill dp-pill-muted" : undefined}>
                        {!plan && <Clock />}
                        {t.min ? duration(t.min) : "Bez odhadu"}
                      </small>
                    </button>
                    <button
                      className="proposalEdit"
                      aria-label={"Upravit · " + t.title}
                      onClick={() => open("Detail", t.id)}
                    >
                      <ArrowUpRight />
                    </button>
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>

      {!suggestions.length && <p>Žádné otevřené úkoly.</p>}
      {plan && suggestions.length > 0 && (
        <div className="planBottom dp-foot">
          <div className="planActions dp-foot-tools">
            <button disabled={!top.length} onClick={() => apply(top)}>
              <Star />
              <span>Top · {top.length}</span>
            </button>
            <button
              className="dp-copy-btn"
              disabled={!top.length}
              title={copied || "Kopírovat plán"}
              aria-label={copied || "Kopírovat plán"}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    top
                      .map(
                        (t) =>
                          "- [ ] " +
                          t.title +
                          " · " +
                          duration(t.min) +
                          " · " +
                          reason(t),
                      )
                      .join("\n"),
                  );
                  set("Zkopírováno");
                } catch {
                  set("Kopírování není dostupné");
                }
              }}
            >
              <Copy />
            </button>
          </div>
          <button
            className="primary dp-primary"
            disabled={!!additions.length && !data.planReady}
            onClick={() =>
              additions.length ? addToToday() : ctx.choose("Dnes")
            }
          >
            {additions.length
              ? "Přidat na dnešek · " + additions.length
              : "Zobrazit dnešní"}
          </button>
        </div>
      )}
    </>
  );
}
