import { holiday } from "../../context/workCalendar.js";
import { useState } from "react";
import * as D from "@radix-ui/react-dialog";
import {
  CalendarOff,
  AlarmClock,
  Hourglass,
  ChevronRight,
  Copy,
  Check,
  X,
  CalendarRange,
  TriangleAlert,
} from "lucide-react";

export const segments = [
  { name: "Po termínu", icon: AlarmClock, match: (t) => t.due < 0 },
  { name: "Bez termínu", icon: CalendarOff, match: (t) => t.due == null },
  { name: "Čekám", icon: Hourglass, match: (t) => t.status === "wait" },
];
export const duration = (m) =>
  (m >= 60 ? Math.floor(m / 60) + " h " : "") +
  (m % 60 ? (m % 60) + " min" : m === 0 ? "0 h" : "");
const label = (d) =>
  new Date(d + "T12:00").toLocaleDateString("cs-CZ", {
    day: "numeric",
    month: "numeric",
  });
function tone({ cap, minutes }) {
  return !cap && !minutes
    ? "off"
    : minutes > cap
      ? "peak"
      : minutes >= cap * 0.85
        ? "busy"
        : "";
}
function Bars({ week }) {
  return (
    <span className="tinyWeek" aria-hidden="true">
      {week.map((x) => (
        <i
          key={x.d}
          className={tone(x)}
          style={{
            height:
              (x.cap
                ? Math.max(14, Math.min(100, (x.minutes / x.cap) * 100))
                : 10) + "%",
          }}
        />
      ))}
    </span>
  );
}
export function Insights({ queue, filter, change, plan, open }) {
  return (
    <div className="insights">
      {segments.map(({ name, icon, match }, i) => {
        const Icon = icon;
        const n = queue.filter(match).length;
        return (
          <button
            key={name}
            disabled={!n}
            aria-pressed={filter === i}
            onClick={() => change(i)}
          >
            <span className="tileStat">
              <Icon />
            </span>
            <span>{name}</span>
            <b>{n}</b>
          </button>
        );
      })}
      <button className="forecastBtn" onClick={open}>
        <Bars week={plan.week} />
        <span>Plán a souhrn</span>
        <ChevronRight />
      </button>
    </div>
  );
}
export function PickDay({ plan, t, day, setDay }) {
  const x = day ? plan.load(day, t.id) : null;
  const diff = x ? x.cap - x.minutes - t.minutes : 0;
  const options = plan.week.map((w) => ({ ...w, ...plan.load(w.d, t.id) }));
  const best = plan.dates[t.id]
    ? null
    : options
        .filter(
          (w) => w.cap > 0 && t.minutes > 0 && w.cap >= w.minutes + t.minutes,
        )
        .sort((a, b) => a.minutes - b.minutes)[0];
  return (
    <div className="pickDay">
      <div className="pair">
        <b>Příští týden</b>
        <small>
          {t.minutes ? "Odhad · " + duration(t.minutes) : "Bez odhadu"}
        </small>
      </div>
      <div className="weekDays">
        {options.map((w) => (
          <button
            key={w.d}
            aria-pressed={day === w.d}
            onClick={() => setDay(w.d)}
            title={
              w.cap
                ? "Volno " + duration(Math.max(0, w.cap - w.minutes))
                : holiday(w.d)
                  ? "Svátek"
                  : "Volno"
            }
          >
            <b>{w.name}</b>
            <small>{label(w.d)}</small>
            {!w.cap ? (
              <em>{holiday(w.d) ? "Svátek" : "Volno"}</em>
            ) : (
              <span className={"loadRail " + tone(w)}>
                <i
                  style={{
                    width:
                      (w.cap ? Math.min(100, (w.minutes / w.cap) * 100) : 0) +
                      "%",
                  }}
                />
              </span>
            )}
          </button>
        ))}
      </div>
      {x && !plan.dates[t.id] && t.minutes > 0 && (
        <div
          className={"afterLoad " + (diff < 0 ? "warning" : "")}
          role="status"
        >
          {diff < 0 ? <TriangleAlert /> : <Check />}
          <span>
            {x.cap === 0
              ? holiday(day)
                ? "Svátek mimo pracovní dobu."
                : "Den bez volné kapacity."
              : diff < 0
                ? "Přes kapacitu o " + duration(-diff)
                : "Při práci v tento den zbude " + duration(diff)}
            <small>
              Obsazeno {duration(x.minutes)} z {duration(x.cap)}
            </small>
          </span>
        </div>
      )}
      {best && best.d !== day && (
        <button className="best" onClick={() => setDay(best.d)}>
          Nejvíc času · {best.name} {label(best.d)}
          <ChevronRight />
        </button>
      )}
    </div>
  );
}
export function Report({
  open,
  close,
  plan,
  limitChange,
  log,
  records,
  verdict,
  queue,
}) {
  const [copied, mark] = useState(false),
    [fallback, show] = useState("");
  const { week, limit } = plan;
  const free = week.reduce((s, w) => s + Math.max(0, w.cap - w.minutes), 0);
  const total = week.reduce((s, w) => s + w.minutes, 0);
  const steps = log.flatMap((t) => records[t.id].steps || []);
  const copy = async () => {
    const text = [
      "Týdenní revize · " + label(week[0].d) + " – " + label(week[4].d),
      ...log.map((t) =>
        [
          t.title + " — " + verdict(records[t.id]),
          ...(records[t.id].steps || []).map((s) => "  • " + s),
        ].join("\n"),
      ),
      "Zbývá projít · " + queue.length,
      ...queue.map((t) => "• " + t.title),
      ...(plan.ideas.length
        ? [
            "Navržené priority",
            ...plan.ideas.map(
              (t, i) => i + 1 + ". " + t.title + " — " + t.next,
            ),
          ]
        : []),
      "Plán na příští týden",
      ...week.map(
        (w) =>
          w.name +
          " " +
          label(w.d) +
          " · " +
          duration(w.minutes) +
          " / " +
          duration(w.cap),
      ),
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      mark(true);
      setTimeout(() => mark(false), 2500);
    } catch {
      show(text);
    }
  };
  return (
    <D.Root
      open={open}
      onOpenChange={(v) => {
        if (!v) {
          show("");
          close();
        }
      }}
    >
      <>
        <D.Overlay className="zr-overlay" />
        <D.Content className="reviewSheet report" aria-describedby={undefined}>
          <div className="sheetBar">
            <D.Title>
              <CalendarRange /> Plán a souhrn
            </D.Title>
            <D.Close aria-label="Zavřít">
              <X />
            </D.Close>
          </div>
          <div className="reportBody">
            <div className="weekHead">
              <b>Příští týden</b>
              <small>
                {label(week[0].d)} – {label(week[4].d)}
              </small>
            </div>
            <div className="reportStats">
              <div>
                Odhad práce<b>{duration(total)}</b>
              </div>
              <div>
                Volná kapacita<b>{duration(free)}</b>
              </div>
            </div>
            {week.map((w) => (
              <div key={w.d} className={"loadRow" + (!w.cap ? " dayOff" : "")}>
                <b>{w.name}</b>
                <span className={"loadRail " + tone(w)}>
                  <i
                    style={{
                      width:
                        (w.cap ? Math.min(100, (w.minutes / w.cap) * 100) : 0) +
                        "%",
                    }}
                  />
                </span>
                <small>
                  {w.cap
                    ? duration(w.minutes)
                    : holiday(w.d)
                      ? "Svátek"
                      : "Volno"}
                </small>
                {w.minutes > w.cap && (
                  <em>Navíc {duration(w.minutes - w.cap)}</em>
                )}
                {w.booked.map((t) => (
                  <span className="booked" key={t.id}>
                    {t.title} · {t.minutes ? duration(t.minutes) : "Bez odhadu"}{" "}
                    · {t.planned ? "V plánu" : "Termín"}
                  </span>
                ))}
              </div>
            ))}
            <label className="capacity">
              Zkusit kapacitu{" "}
              <input
                aria-label="Denní kapacita"
                type="range"
                min="1"
                step="0.5"
                max="10"
                value={limit}
                onChange={(e) => {
                  limitChange(+e.target.value);
                  show("");
                  mark(false);
                }}
              />
              <b>{limit} h</b>
            </label>
            <small>
              {plan.loading
                ? "Načítám osobní plán…"
                : plan.fallback
                  ? "Osobní plán není dostupný. Výhled vychází jen z termínů."
                  : "Den práce má přednost před termínem. Změna kapacity zde je pouze náhled."}{" "}
              Svátky jsou volné, pokud nemají vlastní nastavení.
            </small>
            {!!plan.ideas.length && (
              <section className="zr-ideas">
                <h3>Navržené priority</h3>
                {plan.ideas.map((t, i) => (
                  <div className="reportTask" key={t.id}>
                    <b>{i + 1}</b>
                    <span>
                      {t.title}
                      <small>{t.next}</small>
                    </span>
                  </div>
                ))}
              </section>
            )}
            <h3>Výsledek revize</h3>
            <div className="results">
              <span>
                Projito <b>{log.length}</b>
              </span>
              <span>
                Zbývá <b>{queue.length}</b>
              </span>
              <span>
                Nové kroky <b>{steps.length}</b>
              </span>
            </div>
            {log.map((t) => (
              <div
                key={t.id}
                className="reportTask"
                data-kind={records[t.id].kind}
              >
                {records[t.id].kind === "later" ? (
                  <AlarmClock />
                ) : records[t.id].kind === "keep" ? (
                  <Hourglass />
                ) : (
                  <Check />
                )}
                <span>
                  {t.title}
                  <small>{verdict(records[t.id])}</small>
                </span>
              </div>
            ))}
            {fallback && (
              <textarea
                readOnly
                aria-label="Souhrn ke zkopírování"
                value={fallback}
                onFocus={(e) => e.target.select()}
              />
            )}
          </div>
          <button className="primary copyReport" onClick={copy}>
            {copied ? <Check /> : <Copy />}
            {copied ? "Zkopírováno" : "Kopírovat souhrn"}
          </button>
        </D.Content>
      </>
    </D.Root>
  );
}
