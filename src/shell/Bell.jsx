import React, { useRef, useState } from "react";
import { Bell as BellIcon } from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import NotificationItem, { useOpenNotification } from "./NotificationItem.jsx";
import { useNotifications } from "./useNotifications.js";
import { useDismiss } from "./parts.jsx";

/** Zvonek: na desktopu náhled (5 nejnovějších), na mobilu rovnou stránka Upozornění. */
export default function Bell({ navigate }) {
  const { isMobile, page } = useApp();
  const { items, unread, update } = useNotifications();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const trigger = useRef(null);
  useDismiss(ref, open, () => setOpen(false), trigger);
  const openItem = useOpenNotification(navigate);
  const peek = items.slice(0, 5);
  const label = unread ? `Upozornění, ${unread} nepřečtených` : "Upozornění";

  return (
    <div className="zs-anchor">
      <button ref={trigger} type="button" className="zs-round zs-bell" aria-label={label} title="Upozornění (g i)"
        aria-haspopup={isMobile ? undefined : "dialog"} aria-expanded={isMobile ? undefined : open}
        aria-current={page === "notifications" ? "page" : undefined}
        onClick={() => (isMobile ? navigate("notifications") : setOpen((v) => !v))}>
        <BellIcon size={18} />
        {unread > 0 && <span className="zs-badge" aria-hidden="true">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div ref={ref} className="zs-pop zs-peek" role="dialog" aria-label="Upozornění">
          <div className="zs-peek-head">
            <b>Upozornění</b>
            {unread > 0 && (
              <button type="button" onClick={() => update(items.filter((n) => !n.read).map((n) => n.id), { read: true })}>
                Označit vše jako přečtené
              </button>
            )}
          </div>
          {peek.length ? (
            <ul className="zs-notif-list">
              {peek.map((n) => (
                <NotificationItem key={n.id} n={n} update={update} compact onOpen={(x) => { setOpen(false); openItem(x); }} />
              ))}
            </ul>
          ) : (
            <p className="zs-peek-empty">Nic nečeká. Termíny, připomínky a nové položky v Rychlém seznamu se ukážou tady.</p>
          )}
          <button type="button" className="zs-menu-item zs-peek-all" onClick={() => { setOpen(false); navigate("notifications"); }}>
            Zobrazit všechna upozornění{items.length > peek.length ? ` (${items.length})` : ""}
          </button>
        </div>
      )}
    </div>
  );
}
