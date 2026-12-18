import React from "react";
import { AlarmClock, BellRing, CalendarClock, Check, CheckCheck, Clock3, UserPlus, Zap } from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import { rememberReturn } from "../navigation/returnStore.js";
import { snoozeUntil } from "../navigation/notifications.js";
import { PAGE_LABELS } from "../navigation/model.js";

const ICON = { remind: BellRing, due: CalendarClock, assigned: UserPlus, quick: Zap };

/** Otevře cíl upozornění; u úkolu nechá návrat na původní stránku. */
export function useOpenNotification(navigate) {
  const { userId, activeWorkspaceId, page, selProject, setTaskDetail } = useApp();
  return (n) => {
    if (n.kind === "quick") {
      rememberReturn({ userId, workspaceId: activeWorkspaceId, page, id: page === "project-detail" ? selProject : null, label: PAGE_LABELS[page] });
      navigate("quick-todos", { keepReturn: true });
      return;
    }
    if (n.taskId) setTaskDetail(n.taskId);
  };
}

export default function NotificationItem({ n, update, onOpen, compact = false }) {
  const Icon = ICON[n.kind] || BellRing;
  const open = () => { if (!n.read) update([n.id], { read: true }); onOpen(n); };
  return (
    <li className={`zs-notif ${n.read ? "read" : "unread"} sev-${n.severity}`}>
      <button type="button" className="zs-notif-main" onClick={open}>
        <span className="zs-notif-icon" aria-hidden="true"><Icon size={17} /></span>
        <span className="zs-notif-text">
          <small>{n.reason}{!n.read ? <span className="zs-sr"> · nepřečtené</span> : null}</small>
          <b>{n.title}</b>
          {n.meta ? <span className="zs-notif-meta">{n.meta}</span> : null}
        </span>
        {!n.read ? <span className="zs-unread-dot" aria-hidden="true" /> : null}
      </button>
      {!compact && (
        <span className="zs-notif-actions">
          {!n.read ? (
            <button type="button" className="zs-icon-btn" aria-label={`Označit jako přečtené: ${n.title}`} title="Přečteno"
              onClick={() => update([n.id], { read: true })}><Check size={16} /><span className="zs-act-label">Přečteno</span></button>
          ) : null}
          <button type="button" className="zs-icon-btn" aria-label={`Odložit o 3 hodiny: ${n.title}`} title="Odložit o 3 hodiny"
            onClick={() => update([n.id], { snoozedUntil: snoozeUntil("3h"), read: false })}><Clock3 size={16} /><span className="zs-act-label">Za 3 h</span></button>
          <button type="button" className="zs-icon-btn" aria-label={`Odložit na zítra 8:00: ${n.title}`} title="Zítra v 8:00"
            onClick={() => update([n.id], { snoozedUntil: snoozeUntil("tomorrow"), read: false })}><AlarmClock size={16} /><span className="zs-act-label">Zítra</span></button>
          <button type="button" className="zs-icon-btn" aria-label={`Vyřízeno: ${n.title}`} title="Vyřízeno (skrýt)"
            onClick={() => update([n.id], { resolved: true, read: true })}><CheckCheck size={16} /><span className="zs-act-label">Vyřízeno</span></button>
        </span>
      )}
    </li>
  );
}
