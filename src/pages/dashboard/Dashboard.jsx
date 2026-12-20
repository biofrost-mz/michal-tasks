import { createPortal } from "react-dom";
import { Batch } from "./assistant";
import { ProjectList, Notes, NoteEditor, NewProject } from "./library";
import { Activity, Filters, Sorting } from "./panels";
import { Flag } from "lucide-react";
import {
  scheduled,
  schedule,
  DayPicker,
  LayoutChoice,
  ModalIcon,
  Slot,
} from "./today";
import { CalendarCheck2 } from "lucide-react";
import { Week, Month } from "./week";
import { SlidersVertical } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { DesignRoot } from "../../design/DesignRoot.jsx";
import { useDashboard } from "./useDashboard.js";
import GettingStartedCard from "../../components/GettingStartedCard.jsx";
import QuickAdd from "../../components/QuickAdd.jsx";
import AIDailyPlan from "../../components/AIDailyPlan.jsx";
import { fetchWeather, getCachedWeather } from "../../data/weather.js";
import "./dashboard.css";
import "./dashboard-ux.css";
import * as D from "@radix-ui/react-dialog";
import {
  ArrowUpRight,
  Check,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  Search,
  SlidersHorizontal,
  X,
  Star,
  ListFilter,
  Sparkles,
  ArrowRight,
  Timer,
  Trash2,
  Pencil,
} from "lucide-react";

import { Banner, Focus, Ring, DayInfo } from "./overview";
import { Quick, Row, Dot, Group, Recommendations, Editor } from "./tasks";
import {
  fmt,
  day,
  labels,
  priorities,
  duration,
  score,
  widgets,
  parse,
  when,
} from "./model.js";
import {
  computeCompletionStats,
  getPragueDateKey,
} from "../../services/taskStatsService";
import { partitionDashboardTasks } from "../../services/dashboardService";
function useCompletions(tasks) {
  return useMemo(() => {
    const stats = computeCompletionStats(tasks);
    const done = tasks
      .filter((t) => t.status === "done")
      .sort((a, b) => b.completedAt - a.completedAt);
    const start = day(-6),
      end = day();
    const week = done.filter((t) => {
      const key = getPragueDateKey(t.completedAt);
      return key >= start && key <= end;
    });
    return {
      stats,
      done,
      week,
      doneToday: week.filter((t) => getPragueDateKey(t.completedAt) === end),
    };
  }, [tasks]);
}
function useClock(ticking) {
  const [now, set] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => set(new Date()), ticking ? 1000 : 15000);
    return () => clearInterval(id);
  }, [ticking]);
  return now;
}
const norm = (s) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
export default function Dashboard({ app }) {
  const [view, filter] = useState("Aktivní"),
    [stack, push] = useState([]),
    [q, search] = useState(""),
    [showAI, expand] = useState(false),
    [weather, setWeather] = useState(() => getCachedWeather()),
    [time, budget] = useState(15),
    [inputText, type] = useState(""),
    [query, querySet] = useState("");
  const [agendaDate, selectDate] = useState(null);
  const close = () => push([]);
  const {
    data,
    patch,
    defaults,
    settings,
    remove,
    update,
    commit,
    batch,
    busy,
    schedule: personal,
    error,
    warn,
  } = useDashboard(app, close);
  const now = useClock(
      Boolean(data.timer?.end) || stack.at(-1)?.name === "Dnešní den",
    ),
    quick = useRef(),
    anchor = useRef(),
    { name, arg } = stack.at(-1) || {};
  const open = (name, arg) => {
    if (busy) return;
    if (
      name === "Detail" ||
      (!data.can &&
        ["Stav", "Priorita", "Možnosti", "Upravit úkol"].includes(name))
    )
      return data.detail(arg);
    if (name === "Poznámka") {
      close();
      app.openNote(arg);
      return;
    }
    if (name === "Projekt") {
      close();
      app.openProject(arg);
      return;
    }
    if (
      !data.can &&
      [
        "Nový projekt",
        "Nová poznámka",
        "Nový úkol",
        "Rozdělit zadání",
        "Plán dne",
        "Můj den",
      ].includes(name)
    )
      return;
    if (name === "Nový úkol") arg = defaults(arg);
    if (name === "Přizpůsobit přehled") patch({ customized: true });
    if (name === "Plán dne" || name === "Rozdělit zadání")
      patch({ tried: true });
    if (name === "Hledat") querySet(q);
    push((old) => [...old, { name, arg }]);
  };

  const back = () => push((old) => old.slice(0, -1));
  useEffect(() => {
    let live = true;
    fetchWeather()
      .then((v) => {
        if (live && v) setWeather({ ...v, fetched: Date.now() });
      })
      .catch(() => {});
    const focus = () => quick.current?.focus();
    window.addEventListener("focusQuickAdd", focus);
    return () => {
      live = false;
      window.removeEventListener("focusQuickAdd", focus);
    };
  }, []);
  const tasks = data.tasks,
    active = tasks.filter((t) => t.status !== "done"),
    late = active.filter((t) => t.overdue),
    { stats, done, week, doneToday } = useCompletions(tasks),
    today = active.filter(scheduled);
  const lists = {
    Aktivní: active,
    Dnes: today,
    "Po termínu": late,
    Top: active.filter((t) => t.starred),
    ...Object.fromEntries(
      Object.entries(labels).map(([v, s]) => [
        s,
        v === "done" ? done : active.filter((t) => t.status === v),
      ]),
    ),
    "Dnes hotovo": doneToday,
    "Za 7 dní": week,
  };
  function choose(next) {
    close();
    filter(next);
    search("");
    requestAnimationFrame(() =>
      anchor.current?.scrollIntoView({ block: "start" }),
    );
  }
  useEffect(() => {
    const tabs = anchor.current?.parentElement?.querySelector(".tabscroll"),
      selected = tabs?.querySelector("[aria-pressed=true]");
    if (!selected) return;
    const a = selected.getBoundingClientRect(),
      b = tabs.getBoundingClientRect();
    if (a.right > b.right) tabs.scrollLeft += a.right - b.right;
    if (a.left < b.left) tabs.scrollLeft -= b.left - a.left;
  }, [view]);
  const matches = (t, term = q) =>
    norm(
      [
        t.title,
        t.desc,
        data.projects.find((p) => p.id === t.p)?.name,
        ...t.tags,
      ].join(" "),
    ).includes(norm(term.trim()));
  const suggestions = active
    .filter((t) => matches(t))
    .sort((a, b) => score(b) - score(a))
    .slice(0, 4);
  async function save(item, initial) {
    if (item.id != null)
      return update(initial || tasks.find((x) => x.id === item.id), item);
    if (await batch([name === "Nový úkol" ? item : defaults(item)])) {
      filter(item.status === "done" ? "Hotovo" : "Aktivní");
      search("");
      type("");
    }
  }
  async function apply(selected) {
    if (await batch(selected.map((t) => ({ ...t, starred: true }))))
      choose("Top");
  }
  const ctx = {
    agendaDate: agendaDate || day(),
    selectDate,
    commit,
    weather,
    inputText,
    type,
    data,
    now,
    active,
    late,
    stats,
    week,
    doneToday,
    choose,
    open,
    update,
    save,
    patch,
    suggestions,
    apply,
  };
  const current = tasks.find((t) => t.id === arg);
  const rank = (t) => Object.keys(priorities).indexOf(t.priority);
  const list = lists[view]
    .filter((t) => matches(t))
    .sort((a, b) =>
      data.sort === "Název"
        ? a.title.localeCompare(b.title, "cs")
        : data.sort === "Termín"
          ? (a.due || "z").localeCompare(b.due || "z")
          : data.sort === "Priorita"
            ? rank(a) - rank(b)
            : 0,
    );
  const groups = new Map();
  if (data.group === "Stav" && list[0]?.status !== "done") {
    const parts = partitionDashboardTasks(list);
    Object.values(parts).forEach((items, i) =>
      groups.set(["Po termínu", "Rozpracováno", "Čekám", "To do"][i], items),
    );
  } else
    for (const t of list) {
      const k =
        data.group === "Projekt"
          ? data.projects.find((p) => p.id === t.p)?.name || "Bez projektu"
          : data.group === "Priorita"
            ? priorities[t.priority]
            : data.group === "Termín"
              ? when(t.due)
              : view;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(t);
    }
  const selected =
    name === "Dokončené úkoly"
      ? done.filter((t) => getPragueDateKey(t.completedAt) === arg)
      : active
          .filter((t) => t.min > 0 && t.min <= time && t.status !== "waiting")
          .sort((a, b) => score(b) - score(a));
  const empty = data.tasks.length === 0;
  return (
    <>
      {data.can && (
        <div hidden>
          <QuickAdd />
        </div>
      )}
      <DesignRoot
        settings={app.uiSettings}
        className={"zd" + (data.noPattern ? "" : " zd-pattern")}
      >
        <div
          aria-busy={busy}
          className={
            "zd-page " +
            (!data.can ? "readonly " : "") +
            (data.compact ? "compact " : "") +
            (data.classic ? "classic" : "fresh")
          }
        >
          <div className="zd-tools">
            <h2>Přehled</h2>
            <button
              className="pageSearch"
              aria-label="Hledat v přehledu"
              onClick={() => open("Hledat")}
            >
              <Search />
            </button>
            <button
              className="pageSettings"
              aria-label="Přizpůsobit přehled"
              onClick={() => open("Přizpůsobit přehled")}
            >
              <SlidersHorizontal />
            </button>
          </div>
          {error && !name && (
            <div className="zd-alert" role="alert">
              {error}
              <button
                onClick={() => {
                  warn("");
                  if (personal.error) personal.reload();
                }}
              >
                {personal.error ? "Načíst znovu" : "Zavřít"}
              </button>
            </div>
          )}
          <Banner {...ctx} />
          {data.can && <GettingStartedCard />}
          {empty && data.can && (
            <button className="primary" onClick={() => open("První kroky")}>
              Začít s přehledem
            </button>
          )}
          <div
            className={
              "zd-work " +
              (data.hidden.length === data.widgets.length ? "solo" : "")
            }
          >
            <div className="feed">
              {!data.hideAI && (
                <section className="ai">
                  <div className="bar">
                    <span className="spark">
                      <Sparkles />
                    </span>
                    <button
                      className="suggest"
                      aria-expanded={showAI}
                      onClick={() => expand(!showAI)}
                    >
                      Doporučení na dnes
                      <small>
                        {suggestions.length}{" "}
                        {suggestions.length === 1
                          ? "návrh"
                          : suggestions.length
                            ? "návrhy"
                            : "návrhů"}{" "}
                        · podle priority <ChevronDown />
                      </small>
                    </button>
                    <button
                      hidden={!data.can}
                      className="plan"
                      onClick={() => open("Plán dne")}
                    >
                      Naplánovat den <ArrowRight />
                    </button>
                  </div>
                  {showAI && <Recommendations ctx={ctx} />}
                </section>
              )}
              {data.can && <Quick ctx={ctx} quick={quick} />}
              {!data.hideAI &&
                showAI &&
                data.can &&
                settings.features.ai &&
                (settings.ai.excluded.length ? (
                  <p>
                    AI plán pracuje s celým prostorem. Kvůli vyloučeným
                    projektům jsou dostupná jen místní doporučení.
                  </p>
                ) : (
                  <AIDailyPlan />
                ))}
              <div className="bar controls" ref={anchor}>
                <h2>Moje úkoly</h2>
                <button
                  className="localSearch"
                  aria-label="Hledat v přehledu"
                  onClick={() => open("Hledat")}
                >
                  <Search />
                </button>
                <button
                  className="shortTime"
                  aria-label="Mám chvíli"
                  onClick={() => open("Mám chvíli")}
                >
                  <Timer />
                  <span>Mám chvíli</span>
                </button>
                <button
                  aria-label="Řazení a skupiny"
                  onClick={() => open("Řazení a skupiny")}
                >
                  <ListFilter />
                  <span>Řazení</span>
                </button>
              </div>
              <div className="tabs">
                <div className="tabscroll">
                  {Object.keys(lists)
                    .filter((s, i) => i < 4 || s === "Hotovo" || s === view)
                    .map((s) => (
                      <button
                        key={s}
                        aria-pressed={s === view}
                        onClick={() => filter(s)}
                      >
                        {s}
                        <small>{lists[s].length}</small>
                      </button>
                    ))}
                </div>
                <button
                  aria-label="Všechny filtry"
                  onClick={() => open("Všechny filtry")}
                >
                  <SlidersVertical />
                  <span>Filtry</span>
                </button>
              </div>
              {q && (
                <button className="clear" onClick={() => search("")}>
                  Hledání · {q}
                  <X />
                </button>
              )}
              {[...groups].map(([name, list]) => (
                <Group {...{ name, list, ctx }} key={name + view} />
              ))}
              {!list.length && (
                <p className="blank">Žádné úkoly v tomto výběru.</p>
              )}
              {!data.hideWeek && <Week ctx={ctx} />}
            </div>
            <aside>
              {data.widgets
                .filter((v) => !data.hidden.includes(v))
                .map((v) => (
                  <section key={v} className={"panel " + v}>
                    {v === "focus" ? (
                      <Focus {...ctx} />
                    ) : v === "status" ? (
                      <Ring {...ctx} tasks={tasks} />
                    ) : v === "calendar" ? (
                      <Month ctx={ctx} />
                    ) : v === "activity" ? (
                      <Activity {...ctx} />
                    ) : (
                      <>
                        <div className="bar">
                          <h3>{widgets[v]}</h3>
                          <button
                            onClick={() =>
                              open(v === "notes" ? "Poznámky" : "Projekty")
                            }
                          >
                            Vše
                            <ArrowUpRight />
                          </button>
                        </div>
                        {v === "notes" ? (
                          <Notes {...ctx} />
                        ) : (
                          <ProjectList {...ctx} />
                        )}
                      </>
                    )}
                  </section>
                ))}
            </aside>
          </div>
          <footer>
            {data.can && (
              <button
                onClick={() =>
                  window.dispatchEvent(new CustomEvent("openWeeklyCleanup"))
                }
              >
                Týdenní revize
              </button>
            )}
            <button onClick={() => app.setPage("timeline")}>
              Otevřít Plán
            </button>
            {data.can && (
              <button onClick={() => open("První kroky")}>První kroky</button>
            )}
          </footer>
          <D.Root
            open={
              !!name &&
              (!["Stav", "Priorita", "Možnosti", "Upravit úkol"].includes(
                name,
              ) ||
                !!current)
            }
            onOpenChange={(v) => !v && !busy && close()}
          >
            {name &&
              createPortal(
                <DesignRoot settings={app.uiSettings} className="zd">
                  <D.Overlay className="zd-overlay" />
                  <D.Content
                    className={data.classic ? "" : "freshSheet"}
                    onEscapeKeyDown={(e) => {
                      if (document.querySelector("[role=listbox]"))
                        e.preventDefault();
                    }}
                    data-panel={name}
                    aria-busy={busy}
                    key={stack.length}
                    aria-describedby={undefined}
                  >
                    <div className="bar head">
                      {stack.length > 1 && (
                        <button aria-label="Zpět" onClick={back}>
                          <ChevronLeft />
                        </button>
                      )}
                      {stack.length === 1 && <ModalIcon name={name} />}
                      <D.Title>{name}</D.Title>
                      <D.Close aria-label="Zavřít">
                        <X />
                      </D.Close>
                    </div>
                    {error && (
                      <div className="zd-alert" role="alert">
                        {error}
                        <button
                          onClick={() => {
                            warn("");
                            if (personal.error) personal.reload();
                          }}
                        >
                          {personal.error ? "Načíst znovu" : "Zavřít"}
                        </button>
                      </div>
                    )}
                    {name === "Délka soustředění" && (
                      <>
                        <p>Volbou délky se časovač nastaví od začátku.</p>
                        <div className="seg">
                          {[15, 25, 45, 60].map((m) => (
                            <button
                              key={m}
                              aria-pressed={(data.session || 25) === m}
                              onClick={() => {
                                patch({ session: m, timer: null });
                                back();
                              }}
                            >
                              {duration(m)}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                    {name === "Soustředění" && (
                      <section className="panel focus">
                        <Focus {...ctx} />
                      </section>
                    )}
                    {name === "Všechny filtry" && (
                      <Filters {...{ choose, lists, view }} />
                    )}
                    {name === "Můj den" && <DayPicker ctx={ctx} />}
                    {name === "Dnešní den" && (
                      <DayInfo
                        now={now}
                        weather={weather}
                        setWeather={setWeather}
                      />
                    )}
                    {name === "Plán dne" && <Recommendations plan ctx={ctx} />}
                    {name === "Projekty" && <ProjectList all {...ctx} />}
                    {name === "Poznámky" && <Notes all {...ctx} />}
                    {name === "Aktivita" && <Activity large {...ctx} />}
                    {name === "Hledat" && (
                      <>
                        <input
                          aria-label="Hledat úkoly"
                          placeholder="Název, popis, projekt nebo štítek"
                          value={query}
                          onChange={(e) => querySet(e.target.value)}
                        />
                        <button
                          className="primary"
                          onClick={() => {
                            filter("Aktivní");
                            search(query);
                            close();
                            anchor.current.scrollIntoView();
                          }}
                        >
                          Aktivní ·{" "}
                          {active.filter((t) => matches(t, query)).length}
                        </button>
                        {tasks
                          .filter((t) => matches(t, query))
                          .slice(0, 8)
                          .map((t) => (
                            <button
                              className="option"
                              key={t.id}
                              onClick={() => open("Detail", t.id)}
                            >
                              <Dot status={t.status} />
                              {t.title}
                            </button>
                          ))}
                      </>
                    )}
                    {name === "Nová poznámka" && (
                      <NoteEditor {...{ data, patch, back }} />
                    )}
                    {name === "Nový projekt" && (
                      <NewProject {...{ data, patch, back }} />
                    )}
                    {["Mám chvíli", "Dokončené úkoly"].includes(name) && (
                      <>
                        {name === "Mám chvíli" && (
                          <>
                            <Slot
                              time={time}
                              budget={budget}
                              count={selected.length}
                            />
                          </>
                        )}
                        {name === "Dokončené úkoly" && (
                          <p>
                            {fmt(arg)} · {selected.length} hotovo
                          </p>
                        )}
                        {selected.map((t) => (
                          <Row key={t.id} t={t} {...ctx} />
                        ))}
                        {!selected.length && <p>Žádné úkoly.</p>}
                      </>
                    )}
                    {name === "Hlavní úkol" &&
                      active.map((t) => (
                        <button
                          className="option"
                          key={t.id}
                          onClick={() => {
                            patch({ focus: t.id, timer: null });
                            close();
                          }}
                        >
                          <Dot status={t.status} />
                          {t.title}
                          <small>{duration(t.min)}</small>
                        </button>
                      ))}
                    {(name === "Stav" || name === "Priorita") &&
                      Object.entries(name === "Stav" ? labels : priorities).map(
                        ([v, s]) => (
                          <button
                            className="option"
                            key={v}
                            onClick={() =>
                              update(
                                current,
                                name === "Stav"
                                  ? { status: v }
                                  : { priority: v },
                              )
                            }
                          >
                            {name === "Stav" ? (
                              <Dot status={v} />
                            ) : (
                              <Flag
                                className={"priority " + v}
                                fill="currentColor"
                              />
                            )}
                            {s}
                            {current[
                              name === "Stav" ? "status" : "priority"
                            ] === v && <Check />}
                          </button>
                        ),
                      )}
                    {name === "Možnosti" && (
                      <>
                        <p className="contextTitle">{current.title}</p>
                        {current.status !== "done" && (
                          <button
                            className="option"
                            disabled={current.locked || !data.planReady}
                            onClick={() =>
                              commit(
                                tasks.map((t) =>
                                  t.id === current.id
                                    ? { ...t, ...schedule(!scheduled(current)) }
                                    : t,
                                ),
                              )
                            }
                          >
                            <CalendarCheck2 />
                            {current.locked
                              ? "Den zamčený v Plánu"
                              : scheduled(current)
                                ? "Odebrat z mého dne"
                                : "Přidat do mého dne"}
                          </button>
                        )}
                        <button
                          className="option"
                          onClick={() => open("Upravit úkol", arg)}
                        >
                          <Pencil />
                          Upravit nebo přesunout
                        </button>
                        <button
                          className="option"
                          onClick={() =>
                            update(current, {
                              status:
                                current.status === "done" ? "todo" : "done",
                            })
                          }
                        >
                          <Check />
                          {current.status === "done"
                            ? "Znovu otevřít"
                            : "Dokončit"}
                        </button>
                        <button
                          className="option"
                          onClick={() =>
                            update(current, { starred: !current.starred })
                          }
                        >
                          <Star />
                          {current.starred ? "Odebrat z Top" : "Přidat do Top"}
                        </button>
                        {current.status !== "done" && (
                          <button
                            className="option"
                            onClick={() => {
                              patch({ focus: arg, timer: null });
                              close();
                            }}
                          >
                            <Timer />
                            Nastavit jako hlavní
                          </button>
                        )}
                        <div className="seg">
                          {["Dnes", "Zítra", "Za týden"].map((s, i) => (
                            <button
                              key={s}
                              onClick={() =>
                                update(current, { due: day([0, 1, 7][i]) })
                              }
                            >
                              {s}
                            </button>
                          ))}
                        </div>
                        <button
                          className="option red"
                          onClick={() => remove(arg)}
                        >
                          <Trash2 />
                          Smazat úkol
                        </button>
                      </>
                    )}
                    {(name === "Upravit úkol" || name === "Nový úkol") && (
                      <Editor
                        update={patch}
                        back={back}
                        data={data}
                        save={save}
                        t={current || arg}
                      />
                    )}
                    {name === "Rozdělit zadání" && (
                      <Batch
                        {...ctx}
                        text={arg}
                        commit={async (items) => {
                          if (await batch(items)) {
                            type("");
                            choose("Aktivní");
                          }
                        }}
                      />
                    )}
                    {name === "Řazení a skupiny" && (
                      <Sorting {...{ data, patch, back }} />
                    )}
                    {name === "Přizpůsobit přehled" && (
                      <>
                        <div className="prefsBody">
                          <LayoutChoice data={data} patch={patch} />
                          <label>
                            Oslovení
                            <input
                              value={data.name}
                              maxLength={24}
                              onChange={(e) => patch({ name: e.target.value })}
                            />
                          </label>
                          <button
                            className="option"
                            onClick={() => app.setPage("timeline")}
                          >
                            <CalendarCheck2 />
                            Kapacita dnes · {duration(data.capacity)}
                            <ArrowUpRight />
                          </button>
                          {[
                            ["simple", "Jednoduché záhlaví"],
                            ["noPattern", "Skrýt vzor pozadí"],
                            ["hideStats", "Skrýt statistiky"],
                            ["hideAI", "Skrýt doporučení"],
                            ["compact", "Kompaktní úkoly"],
                            ["hideWeek", "Skrýt týdenní výhled"],
                          ].map(([k, label]) => (
                            <button
                              key={k}
                              className="option"
                              aria-pressed={!!data[k]}
                              onClick={() => patch({ [k]: !data[k] })}
                            >
                              {label}
                              <i>{data[k] && <Check />}</i>
                            </button>
                          ))}
                          <h3>Panely a jejich pořadí</h3>
                          {data.widgets.map((v, i) => (
                            <div className="bar pref" key={v}>
                              <button
                                aria-pressed={!data.hidden.includes(v)}
                                onClick={() =>
                                  patch({
                                    hidden: data.hidden.includes(v)
                                      ? data.hidden.filter((k) => k !== v)
                                      : [...data.hidden, v],
                                  })
                                }
                              >
                                <i>{!data.hidden.includes(v) && <Check />}</i>
                                {widgets[v]}
                              </button>
                              {[-1, 1].map((n) => (
                                <button
                                  key={n}
                                  aria-label={
                                    widgets[v] + (n < 0 ? " nahoru" : " dolů")
                                  }
                                  disabled={!data.widgets[i + n]}
                                  onClick={() => {
                                    const w = data.widgets.slice();
                                    w.splice(i, 1);
                                    w.splice(i + n, 0, v);
                                    patch({ widgets: w });
                                  }}
                                >
                                  {n < 0 ? <ChevronUp /> : <ChevronDown />}
                                </button>
                              ))}
                            </div>
                          ))}
                        </div>
                        <button className="primary" onClick={close}>
                          Hotovo
                        </button>
                      </>
                    )}
                    {name === "První kroky" && (
                      <>
                        <h3>
                          Začínáme ·{" "}
                          {
                            [
                              data.customized,
                              data.projects.length,
                              data.tasks.length,
                              data.tried,
                            ].filter(Boolean).length
                          }{" "}
                          ze 4
                        </h3>
                        {[
                          "Přizpůsobit přehled",
                          "Nový projekt",
                          "Nový úkol",
                          "Plán dne",
                        ].map((s) => (
                          <button
                            className="option"
                            key={s}
                            onClick={() =>
                              open(
                                s,
                                s === "Nový úkol"
                                  ? parse("", data.projects)
                                  : undefined,
                              )
                            }
                          >
                            <i>
                              {!!{
                                "Přizpůsobit přehled": data.customized,
                                "Nový projekt": data.projects.length,
                                "Nový úkol": data.tasks.length,
                                "Plán dne": data.tried,
                              }[s] && <Check />}
                            </i>
                            {s}
                            <ArrowUpRight />
                          </button>
                        ))}
                      </>
                    )}
                  </D.Content>
                </DesignRoot>,
                document.body,
              )}
          </D.Root>
        </div>
      </DesignRoot>
    </>
  );
}
