import { useState } from "react";
import {
  ArrowRight,
  CalendarPlus,
  Check,
  LockKeyhole,
  Scale,
  Clock3,
} from "lucide-react";
import { fmt, time, dt, available, load, defaultWeekdays } from "./model.js";
export function Day({
  date,
  exceptions,
  capacity,
  tasks,
  save,
  add,
  fill,
  weekdays = defaultWeekdays,
}) {
  const standard = weekdays.includes(dt(date).getUTCDay()) ? capacity : 0;
  const [day, set] = useState(exceptions[date] || {});
  const minutes = day.minutes ?? standard,
    block = day.block || 0,
    used = load(tasks, date),
    left = available(date, capacity, { [date]: day }, weekdays) - used;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save(day);
      }}
    >
      <div className="day-summary">
        <span>
          <Clock3 /> Naplánováno <b>{time(used)}</b>
        </span>
        <strong className={left < 0 ? "red" : ""}>
          {left < 0 ? "Navíc " : "Zbývá "}
          {time(Math.abs(left))}
        </strong>
      </div>
      <label>
        Pracovní doba · {time(minutes)}
        <input
          type="range"
          min="0"
          max="720"
          step="30"
          value={minutes}
          onChange={(e) =>
            set({
              ...day,
              minutes: +e.target.value,
              block: Math.min(block, +e.target.value),
            })
          }
        />
      </label>
      <div className="seg">
        {[0, 240, 360, 480].map((m) => (
          <button
            type="button"
            key={m}
            aria-pressed={minutes === m}
            onClick={() =>
              set({ ...day, minutes: m, block: Math.min(m, block) })
            }
          >
            {m ? time(m) : "Volno"}
          </button>
        ))}
      </div>
      {minutes > 0 && (
        <>
          <label>
            Rezervovaný čas · {time(block)}
            <input
              type="range"
              min="0"
              max={minutes}
              step="15"
              value={block}
              onChange={(e) => set({ ...day, block: +e.target.value })}
            />
          </label>
          {block > 0 && (
            <label>
              Důvod rezervace
              <input
                maxLength="60"
                placeholder="Např. schůzka s klientem"
                value={day.reason || ""}
                onChange={(e) => set({ ...day, reason: e.target.value })}
              />
            </label>
          )}
        </>
      )}
      <p>
        Na úkoly zbývá celkem {time(minutes - block)}. Úprava platí jen pro
        tento den.
      </p>
      <div className="bar">
        <button type="button" onClick={() => set({})}>
          Výchozí
        </button>
        <button className="primary">Uložit den</button>
      </div>
      <button
        type="button"
        onClick={() => {
          save(day, () => add(date));
        }}
      >
        <CalendarPlus />
        Uložit a přidat úkol
      </button>
      {fill && (
        <button type="button" onClick={() => save(day, () => fill(date))}>
          <CalendarPlus /> Uložit a doplnit den ze zásobníku
        </button>
      )}
    </form>
  );
}
export function Balance({
  moves,
  tasks,
  days,
  free,
  commit,
  openDay,
  projects,
}) {
  const [off, set] = useState([]);
  const selected = moves.filter((t) => !off.includes(t.id));
  const from = (t) => tasks.find((a) => a.id === t.id)?.date;
  const delta = (d) =>
    selected.reduce(
      (sum, t) => sum + (from(t) === d ? t.min : t.date === d ? -t.min : 0),
      0,
    );
  const remaining = days.filter((d) => free(d) + delta(d) < 0);
  const invalid = remaining.some((d) => delta(d) < 0);
  return (
    <>
      <p className="hint">
        <LockKeyhole />
        Přesouvají se jen nezamčené úkoly ve stavu K řešení. Termíny odevzdání
        zůstávají stejné.
      </p>
      {moves.map((t) => (
        <button
          key={t.id}
          className="proposal"
          aria-pressed={!off.includes(t.id)}
          onClick={() =>
            set(
              off.includes(t.id)
                ? off.filter((id) => id !== t.id)
                : [...off, t.id],
            )
          }
        >
          <span className="tick">{!off.includes(t.id) && <Check />}</span>
          <span>
            {t.title}
            <small>
              {projects[t.p]} · {time(t.min)}
            </small>
          </span>
          <span>
            {fmt(from(t))}
            <ArrowRight />
            {fmt(t.date)}
          </span>
        </button>
      ))}
      {selected.length > 0 && (
        <div className="comparison">
          {days
            .filter((d) => delta(d))
            .map((d) => (
              <div key={d}>
                {fmt(d)}
                <b className={free(d) + delta(d) < 0 ? "red" : ""}>
                  {free(d) + delta(d) < 0 ? "Navíc " : "Volno "}
                  {time(Math.abs(free(d) + delta(d)))}
                </b>
              </div>
            ))}
        </div>
      )}
      {invalid && (
        <p className="red">
          Vybraná část přesunů by přetížila další den. Vyber i související
          přesun.
        </p>
      )}
      {remaining.length ? (
        <>
          <p>Pro tyto dny ještě chybí čas. Kliknutím upravíš kapacitu.</p>
          {remaining.map((d) => (
            <button className="usage" key={d} onClick={() => openDay(d)}>
              {fmt(d)}
              <b className="red">+{time(-free(d) - delta(d))}</b>
            </button>
          ))}
        </>
      ) : (
        <div className="hint ok">
          <Scale />
          Po přesunu se práce vejde do všech dní.
        </div>
      )}
      {moves.length > 0 && (
        <button
          className="primary"
          disabled={!selected.length || invalid}
          onClick={() => commit(selected)}
        >
          Použít přesuny · {selected.length}
        </button>
      )}
    </>
  );
}
