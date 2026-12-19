import {
  Plus,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  Clock,
  CalendarDays,
} from "lucide-react";
import { day, fmt, duration, parse, when } from "./model.js";
import { shiftDateKey as move } from "../../services/taskStatsService.js";
import { Dot } from "./tasks";
import { ProjectGlyph } from "./library";
const sum = (list) => list.reduce((v, t) => v + t.min, 0);
const names = ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"];
function add(ctx, d) {
  ctx.open("Nový úkol", { ...parse("", ctx.data.projects), due: d });
}
function Arrows({ select, unit }) {
  return (
    <div className="calendarNav">
      <button aria-label={"Předchozí " + unit} onClick={() => select(-1)}>
        <ChevronLeft />
      </button>
      <button aria-label={"Další " + unit} onClick={() => select(1)}>
        <ChevronRight />
      </button>
    </div>
  );
}
function monthStart(date, delta = 0) {
  const d = new Date(date + "T12:00Z");
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + delta, 1))
    .toISOString()
    .slice(0, 10);
}
export function Month({ ctx }) {
  const { active, agendaDate: date, selectDate, data } = ctx;
  const first = monthStart(date),
    start = move(first, -((new Date(first + "T12:00Z").getUTCDay() + 6) % 7));
  const next = monthStart(first, 1),
    days = Array.from({ length: 42 }, (_, i) => move(start, i)).filter(
      (d, i) => i < 35 || move(start, 35) < next,
    );
  const list = active.filter((t) => t.due === date);
  return (
    <>
      <div className="bar monthHeading">
        <h3>{fmt(first, { month: "long", year: "numeric" })}</h3>
        <button onClick={() => selectDate(null)}>Dnes</button>
        <Arrows
          unit="měsíc"
          select={(delta) => selectDate(monthStart(first, delta))}
        />
      </div>
      <div className="monthGrid">
        {names.map((n) => (
          <small key={n}>{n}</small>
        ))}
        {days.map((d) => {
          const tasks = active.filter((t) => t.due === d);
          return (
            <button
              key={d}
              aria-current={d === day() ? "date" : undefined}
              aria-pressed={d === date}
              className={d < first || d >= next ? "dim" : ""}
              aria-label={
                fmt(d, { dateStyle: "full" }) + " · úkoly " + tasks.length
              }
              onClick={() => selectDate(d)}
            >
              {Number(d.slice(-2))}
              <span>
                {tasks.slice(0, 3).map((t) => (
                  <u
                    key={t.id}
                    style={{
                      "--tone": t.overdue
                        ? "var(--red)"
                        : data.projects.find((p) => p.id === t.p)?.color ||
                          "var(--muted)",
                    }}
                  />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className="dayDetail">
        <button
          disabled={data.hideWeek}
          onClick={() =>
            document
              .querySelector(".agenda")
              ?.scrollIntoView({ block: "start" })
          }
        >
          <span>
            <b>
              {fmt(date, { weekday: "long", day: "numeric", month: "long" })}
            </b>
            <small>
              {list.length
                ? "Úkoly · " + list.length + "  /  " + duration(sum(list))
                : "Žádné otevřené úkoly"}
            </small>
          </span>
          {!data.hideWeek && <ArrowUpRight />}
        </button>
        <button
          aria-label="Přidat úkol na vybraný den"
          onClick={() => add(ctx, date)}
        >
          <Plus />
        </button>
      </div>
    </>
  );
}
export function Week({ ctx }) {
  const { agendaDate: date, selectDate, active, data, open } = ctx;
  const base = day(
    Math.floor((Date.parse(date) - Date.parse(day())) / 604800000) * 7,
  );
  const days = Array.from({ length: 7 }, (_, i) => move(base, i));
  return (
    <section className="panel outlook agenda">
      <div className="bar">
        <h3>
          <CalendarDays />
          Termíny
        </h3>
        <button onClick={() => add(ctx, date)}>
          <Plus />
          Přidat úkol
        </button>
      </div>
      <div className="agendaRange">
        <Arrows unit="týden" select={(n) => selectDate(move(base, 7 * n))} />
        <b>
          {fmt(base)} – {fmt(days[6], { day: "numeric", month: "long" })}
        </b>
        <button onClick={() => selectDate(null)}>Dnes</button>
      </div>
      <div className="agendaDays">
        {days.map((d) => {
          const items = active.filter((t) => t.due === d);
          return (
            <div
              key={d}
              className={"agendaDay" + (date === d ? " chosen" : "")}
            >
              <button
                className="dateKey"
                aria-pressed={d === date}
                onClick={() => selectDate(d)}
              >
                <b>{Number(d.slice(-2))}</b>
                <span>
                  {d === day() ? when(d) : fmt(d, { weekday: "short" })}
                </span>
              </button>
              <div className="agendaRows">
                {items.map((t) => (
                  <div key={t.id}>
                    <button
                      onClick={() => open("Stav", t.id)}
                      aria-label={"Stav v kalendáři · " + t.title}
                    >
                      <Dot status={t.status} />
                    </button>
                    <button onClick={() => open("Upravit úkol", t.id)}>
                      <b>{t.title}</b>
                      <span>
                        <ProjectGlyph
                          project={data.projects.find((p) => p.id === t.p)}
                        />
                        {data.projects.find((p) => p.id === t.p)?.name ||
                          "Bez projektu"}
                      </span>
                      <small>
                        <Clock />
                        {duration(t.min)}
                      </small>
                    </button>
                  </div>
                ))}
                {!items.length && <small>Bez termínů</small>}
              </div>
              <button
                className="agendaPlus"
                onClick={() => add(ctx, d)}
                aria-label={"Přidat na " + fmt(d)}
              >
                <Plus />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
