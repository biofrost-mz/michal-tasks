import { DateField } from "../design/Calendar.jsx";
import { useState } from "react";
import { usePlan } from "../pages/plan/usePlan.js";
import { assign } from "../pages/plan/model.js";
import { previewPlan } from "./assistantPlan.js";

export default function AssistantPlan({ app, rows, targets }) {
  const { plan, apply, ready, busy, error, reload, undo } = usePlan(app);
  const [edited, set] = useState({});
  const [message, say] = useState("");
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
  const edit = (id, patch) =>
    set((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  return (
    <section className="za-plan">
      <strong>Návrh změn v Plánu</strong>
      <small>
        Jen úkoly z vybraných podkladů. Termíny úkolů se nezmění.
        {targets.length > 1
          ? " Rozděleno postupně od pondělí do pátku bez kontroly kapacity."
          : ""}
      </small>
      {!items.length && <small>Vyber úkoly v podkladech.</small>}
      {items.map((r) => (
        <div key={r.id}>
          <label>
            <input
              type="checkbox"
              disabled={busy || !!r.reason}
              checked={!r.skip && !r.reason}
              onChange={(e) => edit(r.id, { skip: !e.target.checked })}
            />
            {r.title}
          </label>
          <small>
            {r.reason ||
              (r.before?.date || "Zásobník") +
                " → " +
                (r.date === null
                  ? "Zásobník"
                  : r.date === r.before?.date
                    ? "beze změny"
                    : "")}
          </small>
          {!r.reason && r.date !== null && (
            <DateField
              label={"Den práce pro " + r.title}
              value={r.date}
              disabled={busy || r.skip}
              onChange={(date) => edit(r.id, { date })}
            />
          )}
          {r.date && r.due && r.date > r.due && (
            <small>Po termínu · {r.due}</small>
          )}
        </div>
      ))}
      <button
        type="button"
        className="za-link"
        disabled={busy || !changes.length}
        onClick={() =>
          apply(
            assign(plan, changes),
            () => say("Uloženo do Plánu · " + changes.length),
            null,
            false,
            true,
          )
        }
      >
        Potvrdit přesun · {changes.length}
      </button>
      <span role="status">{message}</span>
      {undo && (
        <button
          type="button"
          disabled={busy}
          onClick={() => apply(undo, () => say("Přesun vrácen"), null, true)}
        >
          Vrátit přesun
        </button>
      )}
    </section>
  );
}
