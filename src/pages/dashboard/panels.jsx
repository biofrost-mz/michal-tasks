import { useState } from "react";
import {
  AlarmClock,
  CalendarCheck2,
  CalendarDays,
  Star,
  Check,
  Flame,
  ListChecks,
  CheckCheck,
  ChartColumn,
  ArrowUpRight,
  Layers,
  Flag,
  ArrowDownAZ,
  ListOrdered,
  ChartPie,
  Trophy,
  CalendarRange,
} from "lucide-react";
import { day, fmt, labels } from "./model.js";
const filterIcons = {
  Aktivní: ListChecks,
  Dnes: CalendarDays,
  "Po termínu": AlarmClock,
  Top: Star,
  "Za 7 dní": ChartColumn,
  "Dnes hotovo": CheckCheck,
};
export function Filters({ view, choose, lists }) {
  return (
    <div className="filterLists">
      {[
        ["Rychlý výběr", ["Aktivní", "Dnes", "Po termínu", "Top"]],
        ["Podle stavu", Object.values(labels)],
        ["Dokončeno", ["Dnes hotovo", "Za 7 dní"]],
      ].map(([heading, fields]) => (
        <section key={heading}>
          <h3>{heading}</h3>
          <div>
            {fields.map((label) => {
              const state = Object.keys(labels).find(
                  (k) => labels[k] === label,
                ),
                _Icon = filterIcons[label];
              return (
                <button
                  aria-pressed={view === label}
                  onClick={() => choose(label)}
                  key={label}
                >
                  {_Icon ? (
                    <_Icon />
                  ) : (
                    <i data-status={state}>{state === "done" && <Check />}</i>
                  )}
                  {label}
                  <small>{lists[label].length}</small>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
const sortIcons = {
  Stav: ChartPie,
  Projekt: Layers,
  Priorita: Flag,
  Termín: CalendarDays,
  Výchozí: ListOrdered,
  Název: ArrowDownAZ,
};
export function Sorting({ data, patch, back }) {
  return (
    <>
      {[
        ["group", "Seskupit podle", ["Stav", "Projekt", "Priorita", "Termín"]],
        ["sort", "Řadit podle", ["Výchozí", "Termín", "Priorita", "Název"]],
      ].map(([k, label, options]) => (
        <section className="sorting" key={k}>
          <h3>{label}</h3>
          <div>
            {options.map((s) => {
              const _Icon = sortIcons[s];
              return (
                <button
                  key={s}
                  onClick={() => patch({ [k]: s })}
                  aria-pressed={data[k] === s}
                >
                  <_Icon />
                  {s}
                  <i>{data[k] === s && <Check />}</i>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <div className="formEnd">
        <button onClick={() => patch({ group: "Stav", sort: "Výchozí" })}>
          Obnovit výchozí
        </button>
        <button className="primary" onClick={back}>
          Hotovo
        </button>
      </div>
    </>
  );
}
function HeatMap({ stats, open, compact = false }) {
  const [hover, set] = useState(null),
    weeks = stats.streak.weeks,
    cells = weeks.flat();
  return (
    <div className={"heatBlock" + (compact ? " streakMap" : "")}>
      <div className="bar sectionLine">
        <h3>Posledních 12 týdnů</h3>
      </div>
      <div className="monthKeys">
        {weeks.map(([c], i) => (
          <span key={c.dateKey}>
            {(!i ||
              weeks[i - 1][0].dateKey.slice(5, 7) !== c.dateKey.slice(5, 7)) &&
            i < 11
              ? fmt(c.dateKey, { month: "short" })
              : ""}
          </span>
        ))}
      </div>
      <div className="heatLayout">
        <div className="axis">
          {["Po", "", "St", "", "Pá", "", "Ne"].map((x, i) => (
            <span key={i}>{x}</span>
          ))}
        </div>
        <div
          className="heat"
          onMouseLeave={() => set(null)}
          onBlur={() => set(null)}
        >
          {cells.map((c) => {
            const info = fmt(c.dateKey) + " · dokončeno " + c.count;
            return (
              <button
                key={c.dateKey}
                data-level={c.level}
                disabled={c.dateKey > day()}
                aria-label={info}
                title={info}
                onClick={() => open("Dokončené úkoly", c.dateKey)}
                onFocus={() => set(c)}
                onMouseEnter={() => set(c)}
              />
            );
          })}
        </div>
      </div>
      <div className="heatKey">
        <small>
          {hover
            ? fmt(hover.dateKey) + " · hotovo " + hover.count
            : "Úkoly podle dne"}
        </small>
        <small>0</small>
        {[0, 1, 2, 3, 4].map((v) => (
          <span data-level={v} key={v} />
        ))}
        <small>4+</small>
      </div>
      {compact && (
        <div className="streakHint">
          <b>
            {hover
              ? fmt(hover.dateKey, {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                })
              : "Aktivita podle dní"}
          </b>
          <small>
            {hover
              ? "Dokončeno · " + hover.count
              : "Vyber den a prohlédni si dokončené úkoly."}
          </small>
        </div>
      )}
    </div>
  );
}
function Streak({ stats, open }) {
  const { current, best } = stats.streak;
  const weeks = Math.floor(current / 7);
  const today = day();
  const past = stats.streak.weeks.flat().filter((c) => c.dateKey <= today);
  const daysActive = (n) => past.slice(-n).filter((c) => c.count).length;
  return (
    <>
      <div className="bar streakTop">
        <h3>Série</h3>
        <span>
          <Flame />
          {weeks}{" "}
          {weeks === 1 ? "týden" : weeks > 1 && weeks < 5 ? "týdny" : "týdnů"}
        </span>
      </div>
      <div className="streakSummary">
        <div className="streakMeter">
          <svg viewBox="0 0 96 96" className="art" aria-hidden="true">
            <circle cx="48" cy="48" r="42" />
            <circle
              cx="48"
              cy="48"
              r="42"
              pathLength="7"
              strokeDasharray={Math.min(current, 7) + " 7"}
            />
          </svg>
          <b>{current}</b>
          <small>
            {current === 1
              ? "den"
              : current >= 2 && current <= 4
                ? "dny"
                : "dní"}
          </small>
        </div>
        <div>
          <span>
            Rekord
            <b>
              <Trophy />
              {best}
            </b>
          </span>
          <span>
            Aktivní dny<b>{daysActive(7)} / 7</b>
          </span>
          <span>
            Za 30 dní<b>{daysActive(30)} / 30</b>
          </span>
        </div>
      </div>
      <HeatMap stats={stats} open={open} compact />
      <div className="chartFoot">
        <small>Hotovo za týden · {stats.doneLast7Days}</small>
        <button onClick={() => open("Aktivita")}>
          Podrobnosti <ArrowUpRight />
        </button>
      </div>
    </>
  );
}
export function Activity({ stats, open, large = false }) {
  if (!large) return <Streak stats={stats} open={open} />;
  const { weeks, current, best } = stats.streak;
  const past = weeks.flat().filter((c) => c.dateKey <= day()),
    last = past.slice(-7);
  const max = Math.max(1, ...last.map((c) => c.count));
  const active = (n) => past.slice(-n).filter((c) => c.count).length;
  return (
    <>
      <div className="bar activityHead">
        <h3>Posledních 7 dní</h3>
        <span className="fire">
          <Flame />
          {current}{" "}
          {current === 1 ? "den" : current >= 2 && current <= 4 ? "dny" : "dní"}{" "}
          v řadě
        </span>
      </div>
      <div className="weekChart">
        {last.map((c) => (
          <button
            key={c.dateKey}
            title={fmt(c.dateKey) + " · hotovo " + c.count}
            onClick={() => open("Dokončené úkoly", c.dateKey)}
          >
            <span>
              <b>{c.count}</b>
              <span
                style={{ height: Math.max(3, (68 * c.count) / max) + "px" }}
              />
            </span>
            <small>
              {c.dateKey === day()
                ? "Dnes"
                : fmt(c.dateKey, { weekday: "short" })}
            </small>
          </button>
        ))}
      </div>
      <>
        <div className="summaryGrid">
          {[
            [CalendarCheck2, "Aktivní dny za týden", active(7) + " / 7"],
            [CalendarRange, "Aktivní dny za měsíc", active(30) + " / 30"],
            [
              Trophy,
              "Nejdelší série",
              best +
                " " +
                (best === 1 ? "den" : best >= 2 && best <= 4 ? "dny" : "dní"),
            ],
            [
              ChartColumn,
              "Průměr za týden",
              stats.doneWeekAvg.toLocaleString("cs-CZ"),
            ],
          ].map(([_Icon, label, val]) => (
            <div key={label}>
              <_Icon />
              <b>{val}</b>
              <small>{label}</small>
            </div>
          ))}
        </div>
        <HeatMap stats={stats} open={open} />
        <small>Průměr vychází ze čtyř předchozích týdnů.</small>
      </>
    </>
  );
}
