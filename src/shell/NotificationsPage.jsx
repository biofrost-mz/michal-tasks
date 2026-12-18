import React, { useState } from "react";
import { BellOff, CheckCheck } from "lucide-react";
import { NOTIF_FILTERS, filterNotifications } from "../navigation/notifications.js";
import NotificationItem, { useOpenNotification } from "./NotificationItem.jsx";
import { useNotifications } from "./useNotifications.js";
import { useShellNavigate } from "./useShellNavigate.js";

/** Stránka Upozornění (#notifications): filtry, hromadné přečtení, odložení a vyřízení. */
export default function NotificationsPage() {
  const navigate = useShellNavigate();
  const { items, unread, update } = useNotifications();
  const [filter, setFilter] = useState("all");
  const openItem = useOpenNotification(navigate);
  const shown = filterNotifications(items, filter);
  const count = (id) => filterNotifications(items, id).length;

  return (
    <section className="zs-notif-page" aria-labelledby="zs-notif-title">
      <header className="zs-notif-page-head">
        <div>
          <h1 id="zs-notif-title">Upozornění</h1>
          <p>{unread ? `${unread} nepřečtených` : "Vše přečteno"} · z termínů, připomínek a Rychlého seznamu tohoto prostoru</p>
        </div>
        {unread > 0 && (
          <button type="button" className="zs-btn" onClick={() => update(items.filter((n) => !n.read).map((n) => n.id), { read: true })}>
            <CheckCheck size={16} /> Označit vše jako přečtené
          </button>
        )}
      </header>
      <div className="zs-chips zs-notif-filters" role="group" aria-label="Filtr upozornění">
        {NOTIF_FILTERS.map((f) => (
          <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>
            {f.label} <small>{count(f.id)}</small>
          </button>
        ))}
      </div>
      {shown.length ? (
        <ul className="zs-notif-list page">
          {shown.map((n) => <NotificationItem key={n.id} n={n} update={update} onOpen={openItem} />)}
        </ul>
      ) : (
        <div className="zs-notif-empty" role="status">
          <BellOff size={28} aria-hidden="true" />
          <b>{filter === "all" ? "Nic nečeká" : "V tomto filtru nic není"}</b>
          <span>Odložená upozornění se vrátí ve zvolený čas. Vyřízená zmizí, dokud se nezmění termín.</span>
        </div>
      )}
    </section>
  );
}
