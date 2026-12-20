import { useState } from "react";
import {
  ArrowUpRight,
  CalendarCheck2,
  Clock3,
  Plus,
  ChevronRight,
  ChevronDown,
  AlarmClock,
  ChartColumn,
  SlidersHorizontal as FiltersIcon,
  FolderPlus,
  FilePenLine,
  Check,
  Sun,
  Activity,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Timer,
  CalendarDays,
  StickyNote,
  ListChecks,
  Layers,
  Settings2,
  Pencil,
  Ellipsis,
  Flag,
  LayoutDashboard,
  AlignJustify,
  ArrowDownUp,
} from "lucide-react";
import {
  day,
  duration,
  when,
  eligibleDayAddition,
  fillDayCapacity,
} from "./model.js";
export const scheduled = (t) => t.inToday;
export const schedule = (include) =>
  include
    ? { planDay: day(), skipDay: null }
    : { skipDay: day(), planDay: null };
const minutes = (items) => items.reduce((sum, t) => sum + t.min, 0);
function Gauge({ done, total }) {
  const pc = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className="gauge">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="44" />
        <circle
          cx="50"
          cy="50"
          r="44"
          strokeDasharray={pc + " 100"}
          pathLength="100"
        />
      </svg>
      <b>
        {total ? (
          <>
            {pc}
            <small>%</small>
          </>
        ) : (
          "–"
        )}
      </b>
    </div>
  );
}
export function DailyCard({
  active,
  doneToday,
  open,
  data,
  choose,
  late,
  patch,
}) {
  const list = active.filter(scheduled),
    total = list.length + doneToday.length,
    used = minutes(doneToday),
    left = minutes(list),
    sum = used + left;
  return (
    <section className="daily">
      <div className="bar">
        <h2>
          <CalendarCheck2 />
          Můj den
        </h2>
        <button disabled={!data.planReady} onClick={() => open("Můj den")}>
          Upravit
          <ArrowUpRight />
        </button>
      </div>
      <button
        className="dayBody"
        aria-label="Zobrazit dnešní úkoly"
        onClick={() => choose("Dnes")}
      >
        <Gauge done={doneToday.length} total={total} />
        <span>
          <b>
            {total
              ? doneToday.length + " z " + total + " hotovo"
              : "Den bez plánu"}
          </b>
          <small>
            {left
              ? "Zbývá práce na " + duration(left)
              : list.length
                ? "Zbývají úkoly bez odhadu"
                : total
                  ? "Nic dalšího na dnes"
                  : "Vyber úkoly, až budeš připraven."}
          </small>
        </span>
        <ChevronRight />
      </button>
      <div className="bar load">
        <small>
          {!data.planReady
            ? "Kapacita dne"
            : sum > data.capacity
              ? "Nad kapacitu o " + duration(sum - data.capacity)
              : !data.capacity
                ? "Volný den"
                : "Kapacita dne"}
        </small>
        <b className={sum > data.capacity ? "red" : ""}>
          {data.planReady
            ? data.capacity || sum
              ? duration(sum) + " / " + duration(data.capacity)
              : "Bez plánované práce"
            : "Načítání plánu…"}
        </b>
      </div>
      <div
        className={"loadTrack" + (sum > data.capacity ? " overloaded" : "")}
        aria-hidden="true"
      >
        <div
          style={{
            width: (100 * used) / Math.max(1, data.capacity, sum) + "%",
          }}
        />
        <div
          style={{
            width: (100 * left) / Math.max(1, data.capacity, sum) + "%",
          }}
        />
      </div>
      <div className="dayFoot">
        {late.length ? (
          <button className="red" onClick={() => choose("Po termínu")}>
            <AlarmClock />
            {late.length} po termínu
          </button>
        ) : (
          <small>
            <Check /> Vše včas
          </small>
        )}
        {!data.hideStats && (
          <button
            aria-controls="metrics"
            aria-expanded={!!data.showMobileStats}
            onClick={() => patch({ showMobileStats: !data.showMobileStats })}
          >
            <ChartColumn />
            Statistiky
            <ChevronDown />
          </button>
        )}
      </div>
    </section>
  );
}
export function DayCapacity({ list, doneToday, capacity, heading }) {
  const completed = minutes(doneToday);
  const sum = minutes(list) + completed;
  const free = capacity - sum;
  return (
    <div className="daycard" aria-live="polite">
      <div className="bar">
        <h3>
          {heading} · {list.length}
        </h3>
        <b className={free < 0 ? "red" : ""}>
          {duration(sum)} / {duration(capacity)}
        </b>
      </div>
      <div
        className="track"
        style={{ "--tone": free < 0 ? "var(--red)" : "var(--theme)" }}
      >
        <div
          style={{
            width: Math.min(100, (sum / Math.max(1, capacity)) * 100) + "%",
          }}
        />
      </div>
      <small>
        {capacity === 0 && sum === 0
          ? "Volný den · bez plánované práce"
          : free < 0
            ? "Nad kapacitu o " + duration(-free)
            : free
              ? "Volno " + duration(free)
              : "Kapacita naplněna"}
        {completed > 0 && " · hotovo " + duration(completed)}
      </small>
    </div>
  );
}
export function DayPicker({ ctx }) {
  const { active, doneToday, commit, data } = ctx;
  const [ids, select] = useState(active.filter(scheduled).map((t) => t.id)),
    [q, query] = useState(""),
    [only, setOnly] = useState("all");
  const [initialSelection] = useState(ids);
  const selectedTasks = active.filter((t) => ids.includes(t.id));
  const unknown = selectedTasks.filter((t) => !t.min).length;
  const free = data.capacity - minutes(doneToday) - minutes(selectedTasks);
  const urgent = (t) => t.overdue || t.status === "doing" || t.starred;
  const { additions, remaining } = fillDayCapacity(active, ids, free, day());
  const eligible = (t) => eligibleDayAddition(t, ids, day());
  const addUrgent = active
    .filter((t) => eligible(t) && urgent(t))
    .map((t) => t.id);
  const clearable = selectedTasks.some((t) => !t.locked);
  const normalize = (s) =>
    s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const project = (t) =>
    data.projects.find((p) => p.id === t.p)?.name || "Bez projektu";
  const matches = active
    .filter(
      (t) =>
        only === "all" ||
        (only === "selected"
          ? ids.includes(t.id)
          : only === "urgent"
            ? urgent(t)
            : !t.min),
    )
    .filter((t) =>
      normalize(t.title + " " + project(t)).includes(normalize(q.trim())),
    )
    .sort(
      (a, b) =>
        Number(initialSelection.includes(b.id)) -
        Number(initialSelection.includes(a.id)),
    );
  return (
    <>
      <DayCapacity
        list={selectedTasks}
        doneToday={doneToday}
        capacity={data.capacity}
        heading="Vybráno"
      />
      <div className="daySmart">
        <div>
          <b>Využít volný čas</b>
          <small>
            {unknown
              ? unknown + " bez odhadu · kapacita je orientační"
              : free <= 0
                ? "Denní kapacita je využitá."
                : additions.length
                  ? "Vejde se ještě " + duration(free - remaining) + " práce."
                  : "Další úkol se do volné kapacity nevejde."}
          </small>
        </div>
        <button
          disabled={!additions.length}
          onClick={() => select([...ids, ...additions])}
        >
          <Sparkles /> Doplnit
        </button>
      </div>
      <div className="dayPickerActions">
        <button
          disabled={!addUrgent.length}
          onClick={() => select([...ids, ...addUrgent])}
        >
          <AlarmClock /> Vybrat naléhavé
        </button>
        <button
          disabled={!clearable}
          onClick={() =>
            select(selectedTasks.filter((t) => t.locked).map((t) => t.id))
          }
        >
          Vyčistit výběr
        </button>
      </div>
      <input
        aria-label="Najít úkol"
        placeholder="Hledat úkol nebo projekt"
        value={q}
        onChange={(e) => query(e.target.value)}
      />
      <div className="pickerTabs" aria-label="Filtrovat výběr">
        {[
          ["all", "Vše"],
          ["selected", "Vybrané (" + ids.length + ")"],
          ["urgent", "Naléhavé"],
          ["noestimate", "Bez odhadu"],
        ].map(([key, label]) => (
          <button
            key={key}
            aria-pressed={only === key}
            onClick={() => setOnly(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="choices dayChoices">
        {matches.map((t) => (
          <button
            key={t.id}
            disabled={t.locked}
            aria-pressed={ids.includes(t.id)}
            onClick={() =>
              select(
                ids.includes(t.id)
                  ? ids.filter((i) => i !== t.id)
                  : [...ids, t.id],
              )
            }
          >
            <span className="pickSquare">
              {ids.includes(t.id) && <Check />}
            </span>
            <span className="pickCopy">
              <b>
                <i data-status={t.status} aria-hidden="true" />
                {t.title}
              </b>
              <small>
                {project(t)}
                {t.locked
                  ? " · Zamčeno v Plánu"
                  : t.planDay && t.planDay !== day()
                    ? " · Původní plán · " + when(t.planDay)
                    : ""}{" "}
                · <span className={t.overdue ? "red" : ""}>{when(t.due)}</span>
              </small>
            </span>
            <small className="pickTime">
              {t.min ? duration(t.min) : "Bez odhadu"}
            </small>
          </button>
        ))}
        {!matches.length && <p>Žádné úkoly.</p>}
      </div>
      <div className="daySave">
        <small>Termíny odevzdání zůstávají stejné.</small>
        <button
          className="primary stick"
          onClick={() =>
            commit(
              data.tasks.map((t) =>
                t.status === "done" ||
                t.locked ||
                scheduled(t) === ids.includes(t.id)
                  ? t
                  : { ...t, ...schedule(ids.includes(t.id)) },
              ),
            )
          }
        >
          Uložit výběr · {ids.length}
        </button>
      </div>
    </>
  );
}
export function LayoutChoice({ data, patch }) {
  return (
    <div className="layouts">
      {["Dnes", "Klasické"].map((label, i) => (
        <button
          key={label}
          aria-pressed={!!data.classic === !!i}
          onClick={() => patch({ classic: !!i })}
        >
          {i ? <AlignJustify /> : <LayoutDashboard />}
          {label}
        </button>
      ))}
    </div>
  );
}
export function ModalIcon({ name }) {
  const Icon =
    {
      "Můj den": CalendarCheck2,
      "Všechny filtry": FiltersIcon,
      "Nová poznámka": FilePenLine,
      "Dnešní den": Sun,
      Aktivita: Activity,
      Hledat: Search,
      "Přizpůsobit přehled": SlidersHorizontal,
      "Plán dne": Sparkles,
      "Hlavní úkol": Star,
      "Mám chvíli": Clock3,
      Soustředění: Timer,
      "Délka soustředění": Timer,
      Projekty: Layers,
      Projekt: Layers,
      "Nový projekt": FolderPlus,
      Poznámky: StickyNote,
      Poznámka: StickyNote,
      "Řazení a skupiny": ArrowDownUp,
      "Nový úkol": Plus,
      "Upravit úkol": Pencil,
      Možnosti: Ellipsis,
      Priorita: Flag,
      Stav: ListChecks,
      "Rozdělit zadání": Sparkles,
      "První kroky": Settings2,
    }[name] || CalendarDays;
  return (
    <span className="modalicon">
      <Icon />
    </span>
  );
}
export function Slot({ time, budget, count }) {
  return (
    <>
      <div className="slotpick">
        {[15, 30, 45, 60].map((j) => (
          <button
            key={j}
            aria-label={duration(j)}
            aria-pressed={j === time}
            onClick={() => budget(j)}
          >
            <svg viewBox="0 0 36 36">
              <circle cx="18" cy="18" r="15" />
              <circle
                cx="18"
                cy="18"
                r="11"
                pathLength="60"
                strokeDasharray={j + " 60"}
              />
            </svg>
            {duration(j)}
          </button>
        ))}
      </div>
      <small>Ve vybraném čase stihneš kterýkoli z těchto úkolů · {count}</small>
    </>
  );
}
