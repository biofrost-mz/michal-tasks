// Hlavní plocha: kolik je dnes hotovo, kolik zbývá a co je na řadě. Na telefonu se při posunutí zmenší do proužku.
import { useEffect, useRef, useState } from "react";
import { ListFilter, Pause, Play } from "lucide-react";
import { formatEstimate } from "../../utils/taskDetailFields.js";
import { tasksCount } from "../plan/model.js";
import { Tick } from "./parts.jsx";
import { Waves } from "./Waves.jsx";

const LENGTH = 25 * 60 * 1000;
const read = (key) => { try { return JSON.parse(sessionStorage.getItem(key)) || null; } catch { return null; } };

export function useFocus(key, onEnd) {
  const [run, setRun] = useState(() => read(key));
  const end = useRef(onEnd);
  useEffect(() => { end.current = onEnd; });
  const set = (value) => {
    setRun(value);
    try { if (value) sessionStorage.setItem(key, JSON.stringify(value)); else sessionStorage.removeItem(key); } catch { /* jen v paměti */ }
  };
  useEffect(() => {
    if (!run) return undefined;
    const timer = setTimeout(() => {
      setRun(null);
      try { sessionStorage.removeItem(key); } catch { /* jen v paměti */ }
      end.current?.(run.id);
    }, Math.max(0, run.until - Date.now()));
    return () => clearTimeout(timer);
  }, [run, key]);
  return { run, toggle: (id) => set(run?.id === id ? null : { id, until: Date.now() + LENGTH }) };
}

function Clock({ until }) {
  const [now, tick] = useState(() => Date.now());
  useEffect(() => { const timer = setInterval(() => tick(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const s = Math.max(0, Math.ceil((until - now) / 1000));
  return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
}
function Go({ task, focus }) {
  const on = focus.run?.id === task.id;
  return (
    <button type="button" className="mu-go" aria-label={on ? "Zastavit soustředění" : "Soustředit se 25 minut"} onClick={() => focus.toggle(task.id)}>
      {on ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}<span>{on ? <Clock until={focus.run.until} /> : "Začít"}</span>
    </button>
  );
}

export function TaskHero({ day, next, ctx, focus, filters, onFilter }) {
  const hero = useRef(null);
  const [away, setAway] = useState(false);
  useEffect(() => {
    if (!ctx.phone || !hero.current || typeof IntersectionObserver === "undefined") return undefined;
    const watch = new IntersectionObserver(([entry]) => setAway(!entry.isIntersecting && entry.boundingClientRect.top < 0), { rootMargin: "-60px 0px 0px 0px" });
    watch.observe(hero.current);
    return () => watch.disconnect();
  }, [ctx.phone]);
  const open = day.total - day.done;
  const left = day.minutes ? "Zbývá " + formatEstimate(day.minutes) : open ? "Zbývá " + tasksCount(open) : day.done ? "Na dnešek hotovo" : "Dnes máš volno";
  return (
    <>
      {ctx.phone && next && (
        <div className="mu-mini" data-on={away || undefined} inert={!away}>
          <div>
            <button type="button" className="mu-next-name" onClick={() => ctx.open(next.id)}><strong>{next.title}</strong></button>
            <Go task={next} focus={focus} />
          </div>
        </div>
      )}
      <header className="mu-hero" ref={hero}>
        <Waves />
        <div className="mu-hero-top">
          <span className="mu-ring" role="img" aria-label={`Dnes hotovo ${day.done} z ${day.total}`} style={{ "--fill": (day.total ? (day.done / day.total) * 100 : 0) + "%" }}><b>{day.done}/{day.total}</b></span>
          <div><h1>Moje úkoly</h1><p>{left}</p></div>
          {ctx.phone && <button type="button" className="mu-glass" aria-label="Filtry" data-active={filters || undefined} onClick={onFilter}><ListFilter /></button>}
        </div>
        {next && (
          <div className="mu-next">
            <Tick task={next} ctx={{ ...ctx, selection: null }} />
            <button type="button" className="mu-next-name" onClick={() => ctx.open(next.id)}>
              <small>Na řadě{next.estimateMinutes ? " · " + formatEstimate(next.estimateMinutes) : ""}</small>
              <strong>{next.title}</strong>
            </button>
            <Go task={next} focus={focus} />
          </div>
        )}
      </header>
    </>
  );
}
