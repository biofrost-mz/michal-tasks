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
import { day, duration, when } from "./model.js";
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
        {pc}
        <small>%</small>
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
            {doneToday.length} z {total} hotovo
          </b>
          <small>
            {left
              ? "Zbývá práce na " + duration(left)
              : list.length
                ? "Zbývají úkoly bez odhadu"
                : "Nic dalšího na dnes"}
          </small>
        </span>
        <ChevronRight />
      </button>
      <div className="bar load">
        <small>Kapacita dne</small>
        <b className={sum > data.capacity ? "red" : ""}>
          {duration(sum)} / {duration(data.capacity)}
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
        {free < 0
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
    [q, query] = useState("");
  const [initialSelection] = useState(ids);
  const normalize = (s) =>
    s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const project = (t) =>
    data.projects.find((p) => p.id === t.p)?.name || "Bez projektu";
  const matches = active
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
        list={active.filter((t) => ids.includes(t.id))}
        doneToday={doneToday}
        capacity={data.capacity}
        heading="Vybráno"
      />
      <p>Vyber si práci na dnešek. Termíny odevzdání se nezmění.</p>
      <input
        aria-label="Najít úkol"
        placeholder="Hledat úkol nebo projekt"
        value={q}
        onChange={(e) => query(e.target.value)}
      />
      <div className="choices">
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
            <i>{ids.includes(t.id) && <Check />}</i>
            <span>
              {t.title}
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
            <small>{t.min ? duration(t.min) : "Bez odhadu"}</small>
          </button>
        ))}
        {!matches.length && <p>Žádné úkoly.</p>}
      </div>
      <button
        className="primary stick"
        onClick={() =>
          commit(
            data.tasks.map((t) =>
              t.status === "done" || scheduled(t) === ids.includes(t.id)
                ? t
                : { ...t, ...schedule(ids.includes(t.id)) },
            ),
          )
        }
      >
        Uložit výběr · {ids.length}
      </button>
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
