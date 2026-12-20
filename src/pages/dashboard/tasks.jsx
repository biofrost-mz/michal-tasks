import { openNativeDatePicker } from "../../utils/openNativeDatePicker.js";
import { initialPicks } from "./model.js";
import { Chip, TagPicker, allTags } from "./tags";
import * as D from "@radix-ui/react-dialog";
import { NewProject } from "./library";
import { X, FolderPlus } from "lucide-react";
import { ProjectSelect, ProjectGlyph } from "./library";
import { Dropdown } from "./dropdown";
import { ArrowUpRight, AlarmClock } from "lucide-react";
import { DayCapacity, scheduled, schedule } from "./today";
import { useState, useRef } from "react";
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
  const [creating, show] = useState(false);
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
  return (
    <>
      <D.Root open={creating} onOpenChange={show}>
        <>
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
        </>
      </D.Root>
      <form
        className="edit taskEditor"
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
        <label className="draftTitle">
          <Dot status={draft.status} />
          <input
            aria-label="Název úkolu"
            required
            placeholder="Co je potřeba udělat?"
            value={draft.title}
            onChange={(e) => patch({ title: e.target.value })}
          />
        </label>
        <div className="pair">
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
          <label>
            Termín
            <input
              type="date"
              onClick={openNativeDatePicker}
              value={draft.due}
              onChange={(e) =>
                patch({ due: e.target.value, remindAt: null, remind: "" })
              }
            />
          </label>
          <label>
            Odhad (min)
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
        <div className="datePresets" aria-label="Rychlá volba termínu">
          {[
            ["Dnes", day()],
            ["Zítra", day(1)],
            ["+7 dní", day(7)],
            ["Bez termínu", ""],
          ].map(([label, date]) => (
            <button
              type="button"
              key={label}
              aria-pressed={draft.due === date}
              onClick={() => {
                if (draft.due !== date)
                  patch({ due: date, remindAt: null, remind: "" });
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <label>
          {draft.status === "waiting" ? "Na koho nebo na co čekám" : "Popis"}
          <textarea
            rows="2"
            placeholder="Doplň podrobnosti…"
            value={draft.desc || ""}
            onChange={(e) => patch({ desc: e.target.value })}
          />
        </label>
        <TagPicker
          data={data}
          update={update}
          selected={draft.tags}
          change={(tags) => patch({ tags })}
        />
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
  return (
    <>
      {plan && (
        <>
          <DayCapacity
            list={planned}
            doneToday={ctx.doneToday}
            capacity={data.capacity}
            heading="Na dnešek"
          />
          <small className="planHint">
            Další úkoly předvybírám jen do volné kapacity. Přesuny z jiných dnů
            vybíráš ručně.
          </small>
        </>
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
                  <div key={t.id} className="proposal">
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
                          <span className={t.overdue ? "red" : ""}>
                            {t.overdue ? (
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
                            )}
                            {plan && !inDay && t.planDay
                              ? (t.locked ? "Zamčeno · " : "Přesunout · ") +
                                when(t.planDay)
                              : context}
                          </span>
                        </small>
                      </span>
                      <small>
                        <Clock />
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
        <div className="planBottom">
          <button
            className="primary"
            disabled={!!additions.length && !data.planReady}
            onClick={() =>
              additions.length ? addToToday() : ctx.choose("Dnes")
            }
          >
            {additions.length
              ? "Přidat do mého dne · " + additions.length
              : "Zobrazit dnešní úkoly"}
          </button>
          <div className="planActions">
            <button disabled={!top.length} onClick={() => apply(top)}>
              <Star />
              Přidat mezi Top · {top.length}
            </button>
            <button
              disabled={!top.length}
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
              {copied || "Kopírovat plán"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
