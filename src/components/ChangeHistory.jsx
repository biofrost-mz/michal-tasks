import { ArrowRight, LockKeyhole, UsersRound } from "lucide-react";
import "./change-history.css";

const date = new Intl.DateTimeFormat("cs-CZ", { dateStyle: "long" });
const time = new Intl.DateTimeFormat("cs-CZ", { timeStyle: "short" });

export function ChangeHistory({ events, renderEvent, personal = false }) {
  const Scope = personal ? LockKeyhole : UsersRound;
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  return <section className={personal ? "change-log pv-history" : "change-log"}>
    <div className="log-scope">
      <Scope size={15} aria-hidden="true" />
      {personal ? "Vidíš jen ty" : "Vidí všichni s přístupem k úkolu"}
      {events.length === 50 && <span>Posledních 50</span>}
    </div>
    {events.map((event, index) => {
      const when = new Date(event.occurred_at);
      const day = date.format(when);
      const heading = day === date.format(today) ? "Dnes" : day === date.format(yesterday) ? "Včera" : day;
      const { icon: Icon, tone, title, before, after, note } = renderEvent(event);
      return <div key={event.id}>
        {(!index || day !== date.format(new Date(events[index - 1].occurred_at))) &&
          <div className="log-day">{heading}</div>}
        <article data-tone={tone}>
          <div className="log-icon"><Icon size={19} aria-hidden="true" /></div>
          <strong>{title}</strong>
          <time dateTime={event.occurred_at} title={day}>{time.format(when)}</time>
          <div className="log-values">
            {note || <><span>{before}</span><ArrowRight size={15} aria-label="změněno na" /><b>{after}</b></>}
          </div>
        </article>
      </div>;
    })}
  </section>;
}
