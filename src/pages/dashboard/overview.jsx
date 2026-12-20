import { SlidersHorizontal } from "lucide-react";
import { Waves } from "./waves";
import { DailyCard, scheduled } from "./today";
import { fetchWeather } from "../../data/weather";
import { useState } from "react";
import { Scene } from "./scene";
import {
  Sunrise,
  Clock3,
  Sunset,
  Wind,
  CloudSun,
  CalendarDays,
  ArrowUpRight,
  AlarmClock,
  Layers,
  Check,
  CheckCheck,
  Flame,
  ListChecks,
  CircleCheck,
  Star,
  Play,
  Pause,
  RotateCcw,
  ChevronRight,
  ChevronDown,
  Sun,
} from "lucide-react";
import { getGreeting, getSunTimes } from "../../data/sunCalc";
import { getNameday } from "../../data/czechNamedays";
import { day, fmt, duration, labels } from "./model.js";
export function Banner({
  patch,
  weather,
  data,
  now,
  open,
  stats,
  active,
  late,
  choose,
  week,
  doneToday,
}) {
  const time = now.toLocaleTimeString("cs-CZ", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Prague",
    }),
    clockLabel = "Dnešní den · " + time;
  const diff = stats.doneWeekAvg
    ? Math.round(100 * (stats.doneLast7Days / stats.doneWeekAvg - 1))
    : null;
  const info = [
    [
      ListChecks,
      "Aktivní",
      active.length,
      "+" + stats.addedTodayCount + " dnes",
      () => choose("Aktivní"),
      "#02996a",
    ],
    [
      AlarmClock,
      "Po termínu",
      late.length,
      late.length ? "K vyřízení" : "Vše včas",
      () => choose("Po termínu"),
      "#e34957",
    ],
    [
      CircleCheck,
      "Dnes hotovo",
      stats.doneTodayCount,
      "z " +
        (stats.doneTodayCount + active.filter(scheduled).length) +
        " na dnes",
      () => choose("Dnes hotovo"),
      "#009c54",
    ],
    [
      CheckCheck,
      "Za 7 dní",
      week.length,
      diff === null ? "Dokončeno" : (diff > 0 ? "+" : "") + diff + " %",
      () => choose("Za 7 dní"),
      "#307af2",
    ],
    [
      Flame,
      "Série",
      stats.streak.current,
      "Rekord · " + stats.streak.best,
      () => open("Aktivita"),
      "#ea8d24",
    ],
    [
      Layers,
      "Projekty",
      data.projects.filter((p) => p.status === "active").length,
      "z " + data.projects.length + " celkem",
      () => open("Projekty"),
      "#835bda",
    ],
  ];
  return (
    <>
      <div className="heropair">
        <section className={"banner " + (data.simple ? "simple" : "")}>
          {!data.simple && <Scene dark={data.dark} />}
          <div className="hello">
            <div className="date">
              <CalendarDays />
              {fmt(day(), {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </div>
            <h1>
              {getGreeting(parseInt(time))}
              {data.name ? ", " + data.name : ""}
            </h1>
            <button className="sky" onClick={() => open("Dnešní den")}>
              <CloudSun />
              {weather ? weather.city + " · " + weather.temp + " °C" : "Počasí"}
              <span />
              Svátek má {getNameday(now)}
              <ChevronRight />
            </button>
          </div>
          <button
            className="heroSettings"
            aria-label="Přizpůsobit přehled"
            onClick={() => open("Přizpůsobit přehled")}
          >
            <SlidersHorizontal />
          </button>
          <button
            className="glass"
            aria-label={clockLabel}
            onClick={() => open("Dnešní den")}
          >
            <b>{time}</b>
          </button>
        </section>
        {!data.classic && (
          <DailyCard
            {...{ data, active, doneToday, open, choose, late, patch }}
          />
        )}
      </div>
      {!data.hideStats && (
        <div
          id="metrics"
          className={"metrics" + (data.showMobileStats ? " expanded" : "")}
        >
          {info.map(([_Icon, label, num, sub, click, c]) => (
            <button key={label} onClick={click} style={{ "--tone": c }}>
              <span>
                <_Icon />
                {label}
              </span>
              <b>{num}</b>
              <small
                aria-label={
                  label === "Za 7 dní" && diff !== null
                    ? sub + " oproti průměru za minulé čtyři týdny"
                    : undefined
                }
              >
                {sub}
              </small>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
export function DayInfo({ now, weather, setWeather }) {
  const [state, status] = useState("");
  async function request() {
    status("Načítám…");
    const value = await Promise.race([
      fetchWeather(),
      new Promise((resolve) => setTimeout(() => resolve(null), 8000)),
    ]);
    if (value) {
      setWeather({ ...value, fetched: Date.now() });
      status("");
    } else status("Počasí se nepodařilo načíst.");
  }
  const sun = getSunTimes(now) || {};
  return (
    <>
      <div className="bigtime">
        {now.toLocaleTimeString("cs-CZ", { timeZone: "Europe/Prague" })}
      </div>
      <p>
        {fmt(day(), { weekday: "long", day: "numeric", month: "long" })} ·{" "}
        {getNameday(now)}
      </p>
      {[
        [
          CloudSun,
          weather ? weather.city + " · " + weather.label : "Počasí",
          weather ? weather.temp + " °C" : "—",
        ],
        [Wind, "Vítr", weather ? weather.wind + " km/h" : "—"],
        [Sunrise, "Východ slunce", sun.sunrise],
        [Sunset, "Západ slunce", sun.sunset],
        [Sun, "Délka dne", sun.dayLength],
      ].map(([_Icon, label, value]) => (
        <div className="option" key={label}>
          <_Icon />
          {label}
          <b>{value}</b>
        </div>
      ))}
      <small>
        {weather?.fetched
          ? "Počasí · načteno " +
            new Date(weather.fetched).toLocaleTimeString("cs-CZ")
          : weather
            ? "Počasí z mezipaměti."
            : "Počasí zatím není dostupné."}{" "}
        Sluneční časy se počítají pro Brno.
      </small>
      {state && <p role="status">{state}</p>}
      <button disabled={state === "Načítám…"} onClick={request}>
        Obnovit počasí
      </button>
    </>
  );
}
export function Ring({ tasks, active, choose }) {
  let from = 0;
  const items = Object.entries(labels).map(([id, label], j) => {
    const count = tasks.filter((t) => t.status === id).length,
      start = from;
    from += (count / Math.max(1, tasks.length)) * 100;
    return {
      label,
      count,
      start,
      end: from,
      c: ["#a4aeb9", "#448af7", "#ffb43d", "#23bd78"][j],
    };
  });
  return (
    <>
      <div className="bar">
        <h3>Stav úkolů</h3>
        <small>{tasks.length} celkem</small>
      </div>
      <div className="ringbox">
        <div
          className="ring"
          style={{
            background:
              "conic-gradient(" +
              items
                .map((i) => i.c + " " + i.start + "% " + i.end + "%")
                .join(",") +
              ")",
          }}
        >
          <b>
            {active.length}
            <small>aktivních</small>
          </b>
        </div>
        <div>
          {items.map((i) => (
            <button
              key={i.label}
              onClick={() => choose(i.label)}
              style={{ "--tone": i.c }}
            >
              <u />
              {i.label}
              <b>{i.count}</b>
            </button>
          ))}
        </div>
      </div>
    </>
  );
}
export function Focus({ data, active, open, patch, now, update }) {
  const t =
    active.find((t) => t.id === data.focus) ||
    active.find((t) => t.starred && t.status !== "waiting") ||
    active.find((t) => t.status !== "waiting") ||
    active[0];
  if (!t)
    return (
      <>
        <h3>Hlavní úkol</h3>
        <p>Vše hotovo.</p>
      </>
    );
  const timer = data.timer?.id === t.id ? data.timer : null,
    left = timer?.end
      ? Math.max(0, Math.ceil((timer.end - +now) / 1000))
      : (timer?.left ?? (data.session || 25) * 60);
  const label =
    Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
  return (
    <>
      <Waves />
      <button className="focushead" onClick={() => open("Hlavní úkol")}>
        <Star fill="currentColor" />
        Hlavní úkol
        <ChevronDown />
      </button>
      <button className="focusname" onClick={() => open("Upravit úkol", t.id)}>
        {t.title}
        <ArrowUpRight />
      </button>
      <small>
        {data.projects.find((p) => p.id === t.p)?.name || "Bez projektu"} ·{" "}
        {t.min ? duration(t.min) : "Bez odhadu"}
      </small>
      {t.steps.length > 0 && (
        <div className="progressline">
          <div className="track" style={{ "--tone": "var(--accent)" }}>
            <div
              style={{
                width:
                  (100 * t.steps.filter((s) => s.done).length) /
                    t.steps.length +
                  "%",
              }}
            />
          </div>
          <small>
            {t.steps.filter((s) => s.done).length} / {t.steps.length}
          </small>
        </div>
      )}
      {t.steps.map((s, i) => (
        <button
          disabled={!data.can}
          className={"step " + (s.done ? "checked" : "")}
          key={i}
          onClick={() =>
            update(t, {
              steps: t.steps.map((x) =>
                s === x ? { ...x, done: !x.done } : x,
              ),
            })
          }
        >
          <i>{s.done && <Check />}</i>
          {s.title}
        </button>
      ))}
      <div className="timer">
        <button
          className="primary"
          onClick={() =>
            patch({
              focus: t.id,
              timer: {
                id: t.id,
                ...(timer?.end && left
                  ? { left }
                  : {
                      end:
                        Date.now() + (left || (data.session || 25) * 60) * 1000,
                    }),
              },
            })
          }
        >
          {timer?.end && left ? <Pause /> : <Play />}
          {left === 0
            ? "Nové kolo"
            : timer
              ? label
              : `Soustředit se · ${data.session || 25} min`}
        </button>
        {timer && (
          <button aria-label="Vynulovat" onClick={() => patch({ timer: null })}>
            <RotateCcw />
          </button>
        )}
        <button
          aria-label="Délka soustředění"
          title="Délka soustředění"
          onClick={() => open("Délka soustředění", t.id)}
        >
          <Clock3 />
        </button>
        <button
          aria-label="Dokončit hlavní úkol"
          onClick={() => update(t, { status: "done" })}
        >
          <Check />
        </button>
      </div>
    </>
  );
}
