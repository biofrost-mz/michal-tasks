// Jediný kalendář aplikace. Calendar je samotný panel, DateField pole, které ho otevře.
import { useContext, useEffect, useRef, useState, useSyncExternalStore } from "react";
import * as Popover from "@radix-ui/react-popover";
import { CalendarDays, CalendarOff, ChevronLeft, ChevronRight } from "lucide-react";
import { formatDate } from "../locale.js";
import { PortalHost, WindowPages, useWindowHost } from "./DesignRoot.jsx";
import { Dialog, FieldLabel, isPhone, watchPhone } from "./Controls.jsx";
import { clampKey, dayOf, monthCells, moveKey, todayKey } from "./calendarDays.js";
import "./calendar.css";

const WEEK = ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"];
const PRESETS = [{ label: "Dnes", days: 0 }, { label: "Zítra", days: 1 }, { label: "+7 dní", days: 7 }];
const STEPS = {
  ArrowLeft: { days: -1 }, ArrowRight: { days: 1 }, ArrowUp: { days: -7 }, ArrowDown: { days: 7 },
  PageUp: { months: -1 }, PageDown: { months: 1 },
};
const fullDay = (key) => formatDate(key, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const monthName = (key) => {
  const name = formatDate(`${key.slice(0, 7)}-01`, { month: "long" });
  return `${name[0].toUpperCase()}${name.slice(1)} ${Number(key.slice(0, 4))}`;
};

export function Calendar({ value, onChange, min, max, presets = PRESETS, clearLabel, disabled = false }) {
  const today = todayKey();
  const selected = dayOf(value);
  const start = clampKey(selected || today, min, max);
  const [cursor, setCursor] = useState(start);
  const [seen, setSeen] = useState(selected);
  if (seen !== selected) { setSeen(selected); setCursor(start); }
  const grid = useRef(null);
  const follow = useRef(false);
  useEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    grid.current?.querySelector("[tabindex='0']")?.focus();
  }, [cursor]);
  const blocked = (key) => disabled || Boolean((min && key < min) || (max && key > max));
  const onKeyDown = (e) => {
    const step = STEPS[e.key];
    if (!step) return;
    e.preventDefault();
    const next = clampKey(moveKey(cursor, step), min, max);
    if (next === cursor) return;
    follow.current = true;
    setCursor(next);
  };
  const turn = (months) => setCursor(clampKey(moveKey(cursor, { months }), min, max));
  return (
    <div className="zt-cal">
      {presets.length > 0 && (
        <div className="zt-cal-presets">
          {presets.map(({ label, days }) => {
            const key = moveKey(today, { days });
            return <button type="button" key={label} disabled={blocked(key)} onClick={() => onChange(key)}>{label}</button>;
          })}
        </div>
      )}
      <div className="zt-cal-head">
        <span aria-live="polite">{monthName(cursor)}</span>
        <button type="button" aria-label="Předchozí měsíc" onClick={() => turn(-1)}><ChevronLeft aria-hidden="true" /></button>
        <button type="button" aria-label="Další měsíc" onClick={() => turn(1)}><ChevronRight aria-hidden="true" /></button>
      </div>
      <div className="zt-cal-grid" ref={grid} role="group" aria-label={monthName(cursor)} onKeyDown={onKeyDown}>
        {WEEK.map((d) => <span key={d} aria-hidden="true">{d}</span>)}
        {monthCells(cursor.slice(0, 7)).map((c) => (
          <button type="button" key={c.key} data-outside={c.outside || undefined} aria-label={fullDay(c.key)}
            aria-current={c.key === today ? "date" : undefined} aria-pressed={c.key === selected}
            tabIndex={c.key === cursor ? 0 : -1} disabled={blocked(c.key)} onClick={() => onChange(c.key)}>
            {c.day}
          </button>
        ))}
      </div>
      {clearLabel && selected && (
        <button type="button" className="zt-cal-clear" disabled={disabled} onClick={() => onChange("")}>
          <CalendarOff aria-hidden="true" /> {clearLabel}
        </button>
      )}
    </div>
  );
}

/**
 * Pole s datem. Na počítači otevře kalendář u pole, na telefonu ve stejném okně jako ostatní výběry.
 * clearLabel: text pro zrušení data; bez něj datum zrušit nejde.
 */
export function DateField({ value, onChange, label, placeholder = "Vybrat datum", clearLabel, min, max, presets, disabled, compact = false, className = "", ...props }) {
  const [open, setOpen] = useState(false);
  const panel = useRef(null);
  const phone = useSyncExternalStore(watchPhone, isPhone, () => false);
  const fieldLabel = useContext(FieldLabel);
  const pageHost = useContext(PortalHost);
  const inWindow = Boolean(useContext(WindowPages));
  const windowHost = useWindowHost(inWindow);
  const name = label || fieldLabel || "Datum";
  const day = dayOf(value);
  const text = day ? formatDate(day, { weekday: "short", day: "numeric", month: "numeric", ...(day.slice(0, 4) === todayKey().slice(0, 4) ? {} : { year: "numeric" }) }) : placeholder;
  const button = {
    type: "button", disabled, ...props,
    className: `${compact ? "zt-date-chip" : "zt-trigger"} zt-date ${className}`,
    "aria-label": label ? (day ? `${label}: ${text}` : label) : undefined,
    "data-filled": day ? "" : undefined,
  };
  const inside = <><span data-placeholder={day ? undefined : ""}>{text}</span><CalendarDays aria-hidden="true" /></>;
  const calendar = (
    <Calendar value={day} min={min} max={max} presets={presets} clearLabel={clearLabel}
      onChange={(key) => { setOpen(false); if (key !== day) onChange(key); }} />
  );
  if (phone) {
    return (
      <>
        <button {...button} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>{inside}</button>
        <Dialog open={open} title={name} icon={CalendarDays} onClose={() => setOpen(false)}>{calendar}</Dialog>
      </>
    );
  }
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger {...button}>{inside}</Popover.Trigger>
      <Popover.Portal container={(inWindow ? windowHost : pageHost) || undefined}>
        <Popover.Content ref={panel} className="zt-cal-pop" aria-label={name} align="end" sideOffset={8} collisionPadding={12}
          onOpenAutoFocus={(e) => { e.preventDefault(); panel.current?.querySelector(".zt-cal-grid [tabindex='0']")?.focus({ preventScroll: true }); }}>
          {calendar}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
