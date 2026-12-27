import { History, CalendarClock, CalendarDays, Clock, Inbox, ListFilter, SlidersHorizontal } from "lucide-react";
import { Art } from "../projects/ProjectArt.jsx";
import { clock, time } from "./model.js";

/** Hlavní plocha Plánu: kolik se do dne nebo období ještě vejde a co čeká na rozplánování. */
export function Hero({ compact, title, used, limit, end, counts, action, onLoad, onCount, onFilter, filtered, onHistory, onSettings }) {
  const left = limit - used;
  const _Go = action?.icon;
  return (
    <header className="pv-hero" data-compact={compact || undefined}>
      <Art i={0} themed />
      <div className="pv-hero-top">
        <span className="pv-hero-mark" aria-hidden="true"><CalendarDays /></span>
        <div>
          <h1>Plán</h1>
          <p>{title}</p>
        </div>
        {onHistory && <button type="button" className="pv-glass" aria-label="Historie plánu" title="Historie plánu" onClick={onHistory}><History /></button>}
        <button type="button" className="pv-glass" aria-label="Filtry plánu" title="Filtry plánu" data-on={filtered || undefined} onClick={onFilter}><ListFilter /></button>
        <button type="button" className="pv-glass" aria-label="Nastavení plánu" title="Nastavení plánu" onClick={onSettings}><SlidersHorizontal /></button>
      </div>
      <button type="button" className="pv-load" aria-label="Vytížení dní" onClick={onLoad}>
        <span className="pv-load-ring" data-over={left < 0 || undefined} style={{ "--fill": `${Math.min(100, limit ? (used / limit) * 100 : used ? 100 : 0)}%` }}>
          <b>{limit ? Math.round((used / limit) * 100) : 0}%</b>
        </span>
        <span>
          <strong>{left < 0 ? `${time(-left)} navíc` : left ? `Zbývá ${time(left)}` : limit ? "Plný den" : "Volno"}</strong>
          <small>{compact && end != null ? `Hotovo v ${clock(end)}` : `${time(used)} z ${time(limit)}${end != null ? ` · hotovo v ${clock(end)}` : ""}`}</small>
        </span>
      </button>
      {!compact && <div className="pv-hero-counts">
        {[[Inbox, "Bez plánu", "all"], [Clock, "Bez odhadu", "missing"], [CalendarClock, "Po termínu", "overdue"]].map(([_Icon, label, mode]) => (
          <button type="button" key={mode} className="pv-count" onClick={() => onCount(mode)}>
            <_Icon aria-hidden="true" /><b>{counts[mode]}</b><span>{label}</span>
          </button>
        ))}
      </div>}
      {action && (
        <button type="button" className="pv-hero-go" aria-label={action.name} disabled={action.disabled} onClick={action.run}><_Go aria-hidden="true" /> {action.label}</button>
      )}
    </header>
  );
}
