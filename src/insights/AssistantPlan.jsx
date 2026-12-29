import {
  CalendarDays,
  Columns2,
  PanelRightClose,
  CalendarCheck,
} from "lucide-react";
import { DateField } from "../design/Calendar.jsx";
import { useState } from "react";
import { usePlan } from "../pages/plan/usePlan.js";
import { assign } from "../pages/plan/model.js";
import { recordDailyChoice } from "./dailyLearning.js";
import { previewPlan } from "./assistantPlan.js";

const shortDate = (key) =>
  new Date(key + "T12:00Z").toLocaleDateString("cs-CZ", {
    day: "numeric",
    month: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
export default function AssistantPlan({
  app,
  rows,
  targets,
  wide,
  expand,
  proposal,
  memory,
}) {
  const { plan, apply, ready, busy, error, reload, undo } = usePlan(app);
  const [previousChoices, rememberChoices] = useState(null);
  const [edited, set] = useState({});
  const [message, say] = useState("");
  const [day, filter] = useState(null);
  if (error)
    return (
      <div role="alert">
        {error}{" "}
        <button type="button" onClick={reload}>
          Načíst znovu
        </button>
      </div>
    );
  if (!ready) return <small>Načítám Plán…</small>;
  const items = previewPlan(rows, plan, targets).map((r) => ({
    ...r,
    ...edited[r.id],
  }));
  const changes = items
    .filter(
      (r) =>
        !r.reason &&
        !r.skip &&
        r.date !== "" &&
        r.date !== (r.before?.date ?? null),
    )
    .map(({ id, date, before }) => ({ id, date, at: before?.at }));
  function onSaved() {
    say("Uloženo do Plánu · " + changes.length);
    const learning = recordDailyChoice(memory.learning, proposal, changes);
    rememberChoices(null);
    if (learning) {
      rememberChoices({
        before: memory.learning.accepted,
        after: learning.accepted,
      });
      memory.update({ learning });
    }
  }
  function onUndo() {
    say("Přesun vrácen");
    if (
      previousChoices &&
      JSON.stringify(memory.learning.accepted) ===
        JSON.stringify(previousChoices.after)
    )
      memory.update({
        learning: { ...memory.learning, accepted: previousChoices.before },
      });
    rememberChoices(null);
  }
  const edit = (id, patch) =>
    set((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  const week =
    targets.length > 1
      ? Array.from({ length: 7 }, (_, i) =>
          new Date(Date.parse(targets[0]) + 86400000 * i)
            .toISOString()
            .slice(0, 10),
        )
      : [];
  const shown = day ? items.filter((r) => r.date === day) : items;
  return (
    <section className="za-plan">
      <header>
        <CalendarDays size={19} />
        <strong>Návrh přesunu</strong>
        <button
          className="za-expand"
          type="button"
          onClick={() => expand(!wide)}
        >
          {wide ? <PanelRightClose size={16} /> : <Columns2 size={16} />}
          {wide ? "Sloučit" : "Vedle chatu"}
        </button>
      </header>
      {!!week.length && (
        <div className="za-week">
          {week.map((date, i) => {
            const count = items.filter(
              (r) => !r.skip && r.date === date,
            ).length;
            return (
              <button
                key={date}
                type="button"
                aria-pressed={day === date}
                title={date + " · " + count}
                onClick={() => filter(day === date ? null : date)}
              >
                {["Po", "Út", "St", "Čt", "Pá", "So", "Ne"][i]}
                <b>{Number(date.slice(-2))}</b>
                <i data-active={!!count} />
              </button>
            );
          })}
        </div>
      )}
      {day && (
        <button type="button" onClick={() => filter(null)}>
          Zobrazit všechny · {items.length}
        </button>
      )}
      <small>
        Termíny úkolů se nezmění.
        {targets.length > 1 ? " Návrh nepočítá s kapacitou dnů." : ""}
      </small>
      {!items.length && <small>Vyber úkoly v podkladech.</small>}
      {day && !shown.length && <small>Na tento den není nic navrženo.</small>}
      {shown.map((r) => (
        <div className="za-task" key={r.id}>
          <label>
            <input
              type="checkbox"
              disabled={busy || !!r.reason}
              checked={!r.skip && !r.reason}
              onChange={(e) => edit(r.id, { skip: !e.target.checked })}
            />
            <b>{r.title}</b>
          </label>
          <small>
            {r.reason ||
              (r.before?.date ? shortDate(r.before.date) : "Zásobník") +
                (r.date === null
                  ? " → Zásobník"
                  : r.date === r.before?.date
                    ? " · beze změny"
                    : "")}
          </small>
          {!r.reason && r.date !== null && (
            <DateField
              label={"Den práce pro " + r.title}
              compact
              value={r.date}
              disabled={busy || r.skip}
              onChange={(date) => {
                edit(r.id, { date });
                filter(null);
              }}
            />
          )}
          {r.date && r.due && r.date > r.due && (
            <small>Po termínu · {shortDate(r.due)}</small>
          )}
        </div>
      ))}
      <button
        type="button"
        className="za-confirm"
        disabled={busy || !changes.length}
        onClick={() =>
          day
            ? filter(null)
            : apply(assign(plan, changes), onSaved, null, false, true)
        }
      >
        <CalendarCheck size={18} />
        {day
          ? "Zkontrolovat celý výběr"
          : "Potvrdit přesun · " + changes.length}
      </button>
      <span role="status">{message}</span>
      {undo && (
        <button
          type="button"
          disabled={busy || (!!previousChoices && memory.busy)}
          onClick={() => apply(undo, onUndo, null, true)}
        >
          Vrátit přesun
        </button>
      )}
    </section>
  );
}
