import { useState, useEffect } from "react";
import {
  AlarmClock,
  Sunrise,
  MoonStar,
  Smartphone,
  Mail,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from "lucide-react";
import { Panel, Button } from "../components/ui/index.js";
import {
  IconButton,
  SegmentedControl,
  Select,
  Switch,
} from "../design/Controls.jsx";
import {
  clock,
  localDate,
  nextDelivery,
  sampleSchedule,
  weekdayNames,
} from "../context/deliveryPreview.js";
import { MailPreview, PushPreview } from "./DeliveryArt.jsx";

export const types = [
  {
    value: "daily_digest",
    label: (
      <>
        <Sunrise />
        Denní souhrn
      </>
    ),
  },
  {
    value: "task_reminders",
    label: (
      <>
        <AlarmClock />
        Připomínka
      </>
    ),
  },
];
const channels = [
  {
    value: "push",
    label: (
      <>
        <Smartphone />
        Push
      </>
    ),
  },
  {
    value: "email",
    label: (
      <>
        <Mail />
        E-mail
      </>
    ),
  },
];
const hours = Array.from({ length: 24 }, (_, i) => ({
  label: clock(i),
  value: String(i),
}));
export function Hour({ label, hour, change, disabled, except }) {
  return (
    <Select
      aria-label={label}
      options={hours.filter((o) => Number(o.value) !== except)}
      disabled={disabled}
      value={String(hour)}
      onChange={(v) => change(Number(v))}
    />
  );
}

function Schedule({ value: s, update }) {
  const patch = (next) => update({ ...s, ...next });
  return (
    <div className="dn-experiment">
      <small>
        Jen pro tento náhled. Dny ani čas klidu zatím odesílání neovlivní.
      </small>
      <strong>Dny souhrnu</strong>
      <div className="dn-days">
        {weekdayNames.map((day, i) => {
          const pressed = s.days.includes(i);
          return (
            <button
              type="button"
              key={day}
              aria-label={day}
              aria-pressed={pressed}
              disabled={pressed && s.days.length === 1}
              onClick={() =>
                patch({
                  days: pressed
                    ? s.days.filter((d) => d !== i)
                    : [...s.days, i],
                })
              }
            >
              {day.slice(0, 2)}
            </button>
          );
        })}
      </div>
      <div className="dn-between">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => patch({ days: [0, 1, 2, 3, 4] })}
        >
          Pracovní dny
        </Button>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => patch({ days: sampleSchedule.days })}
        >
          Každý den
        </Button>
      </div>
      <Switch checked={s.quiet} onChange={(quiet) => patch({ quiet })}>
        Čas klidu pro push
      </Switch>
      {s.quiet && (
        <div className="dn-interval">
          <span>Od</span>
          <Hour
            label="Začátek klidu"
            hour={s.from}
            except={s.to}
            change={(from) => patch({ from })}
          />
          <span>Do</span>
          <Hour
            label="Konec klidu"
            hour={s.to}
            except={s.from}
            change={(to) => patch({ to })}
          />
        </div>
      )}
    </div>
  );
}
export function DeliveryPreview({
  prefs,
  hidden,
  device,
  channel,
  setChannel,
  type,
  setType,
  anchor,
}) {
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const [expanded, expand] = useState(false);
  const [sample, update] = useState(sampleSchedule);
  const push = channel === "push";
  const digest = type === "daily_digest";
  const { at, deferred, planned } = nextDelivery(
    { ...prefs, ...(expanded ? sample : sampleSchedule) },
    channel,
    type,
    now,
  );
  const { time, date } = localDate(at);
  const reason = !prefs[channel + "_" + type]
    ? "V účtu vypnuto"
    : push && !device
      ? "Push na zařízení je vypnutý"
      : "";
  return (
    <div className="dn-preview" ref={anchor} tabIndex={-1}>
      <Panel>
        <div className="dn-between">
          <h3>
            <i />
            Náhled
          </h3>
          <SegmentedControl
            label="Kanál náhledu"
            options={channels}
            value={channel}
            onChange={setChannel}
          />
        </div>
        {push ? (
          <PushPreview
            digest={digest}
            time={time}
            date={date}
            privateMode={hidden}
          />
        ) : (
          <MailPreview digest={digest} time={time} date={date} />
        )}
        <SegmentedControl
          label="Obsah náhledu"
          options={types}
          value={type}
          onChange={setType}
        />
        {expanded && (
          <div className="dn-summary">
            <span>{digest ? "Simulace souhrnu" : "Simulace připomínky"}</span>
            <b>{time} · Praha</b>
          </div>
        )}
        {deferred && (
          <small>
            V simulaci odloženo z {localDate(planned).time} do konce klidu.
          </small>
        )}
        {reason && <small className="dn-warning">{reason}</small>}

        <div className="dn-between dn-lab">
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={expanded}
            onClick={() => expand(!expanded)}
          >
            <MoonStar />
            {expanded ? "Zavřít simulaci" : "Vyzkoušet rozvrh"}
            {expanded ? <ChevronUp /> : <ChevronDown />}
          </Button>
          {!expanded && <small>Jen ukázka bez odeslání</small>}
          {expanded && (
            <IconButton
              label="Obnovit simulaci"
              icon={RotateCcw}
              onClick={() => update(sampleSchedule)}
            />
          )}
        </div>
        {expanded && <Schedule value={sample} update={update} />}
      </Panel>
    </div>
  );
}
