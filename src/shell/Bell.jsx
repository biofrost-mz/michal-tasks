import React, { useRef, useState } from "react";
import {
  AlarmClock, ArrowRight, Bell as BellIcon, BellOff, CalendarClock,
  CheckCheck, Inbox, Settings, UserPlus, Zap,
} from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import { needsAction, relativeLabel } from "../navigation/notifications.js";
import { useOpenNotification } from "./NotificationItem.jsx";
import { requestSettingsTab } from "../navigation/settingsTab.js";
import { useNotifications } from "./useNotifications.js";
import { ProjectGlyph } from "../components/pickers/pickers.jsx";
import { useDismiss } from "./parts.jsx";
import "./notifications-preview.css";

const ICON = { remind: AlarmClock, due: CalendarClock, assigned: UserPlus, quick: Zap };
const TONE = { remind: "gold", due: "red", assigned: "green", quick: "purple" };
const PRIMARY_LABEL = { remind: "Hotovo", due: "Otevřít úkol", assigned: "Otevřít úkol", quick: "Roztřídit" };

/** Zvonek: na desktopu náhled podle zentero-navigace preview, na mobilu stránka Upozornění. */
export default function Bell({ navigate }) {
  const { isMobile, page, activeWorkspaceId, workspaces, projects, tasks } = useApp();
  const { items, unread, muted, update, act, now } = useNotifications();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const trigger = useRef(null);
  useDismiss(ref, open, () => setOpen(false), trigger);
  const openItem = useOpenNotification(navigate);

  const ws = workspaces?.find((w) => w.id === activeWorkspaceId);
  const wsName = ws?.name || "Prostor";
  const projectById = new Map(projects.map((p) => [p.id, p]));

  const waiting = items.filter(needsAction);
  const waitingIds = new Set(waiting.map((n) => n.taskId || n.id));
  const fresh = items.filter((n) => !n.read && !needsAction(n) && !waitingIds.has(n.taskId || n.id));
  const shownW = waiting.slice(0, 3);
  const shownF = fresh.slice(0, 3);
  const hidden = (waiting.length - shownW.length) + (fresh.length - shownF.length);

  const handlePrimary = (n) => {
    if (n.kind === "remind" && n.taskId) {
      const task = tasks.find((t) => t.id === n.taskId);
      act([n.id], { resolved: true, read: true }, "Úkol dokončen", task && { task, patch: { status: "done" } });
      return;
    }
    if (!n.read) update([n.id], { read: true });
    setOpen(false);
    openItem(n);
  };

  const label = unread ? `Upozornění, ${unread} nepřečtených` : "Upozornění";

  return (
    <div className="zs-anchor zn-vars">
      <button
        ref={trigger}
        type="button"
        className="zs-round zs-bell"
        aria-label={label}
        title="Upozornění"
        aria-haspopup={isMobile ? undefined : "dialog"}
        aria-expanded={isMobile ? undefined : open}
        aria-current={page === "notifications" ? "page" : undefined}
        onClick={() => (isMobile ? navigate("notifications") : setOpen((v) => !v))}
      >
        {muted ? <BellOff size={18} /> : <BellIcon size={18} />}
        {unread > 0 && <span className="zs-badge" aria-hidden="true">{unread > 9 ? "9+" : unread}</span>}
      </button>

      {open && (
        <div ref={ref} className="zs-pop zs-peek zn-peek zn-vars" role="dialog" aria-label="Upozornění">
          <div className="zn-peek-head">
            <h2>Upozornění</h2>
            {muted && (
              <span className="zn-muted-pill" title="Ztlumeno do 7:00">
                <BellOff size={12} /> ztlumeno
              </span>
            )}
            <button
              type="button"
              className="zn-icon-btn"
              title="Nastavení doručování"
              aria-label="Nastavení doručování"
              onClick={() => { setOpen(false); navigate("workspace-settings"); requestSettingsTab("notifications"); }}
            >
              <Settings size={17} />
            </button>
          </div>

          {shownW.length === 0 && shownF.length === 0 ? (
            <div className="zn-empty" style={{ border: 0, padding: "28px 20px" }}>
              <CheckCheck size={24} aria-hidden="true" />
              <b>Vše vyřízeno</b>
              <span>Nic na tebe nečeká. Termíny a připomínky se ukážou tady.</span>
            </div>
          ) : (
            <div className="zn-peek-body">
              {shownW.length > 0 && (
                <>
                  <div className="zn-peek-label">
                    Čeká na tebe <i>{waiting.length}</i>
                  </div>
                  <ul className="zn-peek-list">
                    {shownW.map((n) => {
                      const Icon = ICON[n.kind] || AlarmClock;
                      const tone = n.severity === "high" ? "red" : (TONE[n.kind] || "gold");
                      return (
                        <li key={n.id} className="zn-peek-row">
                          <button
                            type="button"
                            className="zn-peek-main"
                            onClick={() => {
                              if (!n.read) update([n.id], { read: true });
                              setOpen(false);
                              openItem(n);
                            }}
                          >
                            <span className={`zn-icon tone-${tone}`} style={{ width: 34, height: 34 }} aria-hidden="true">
                              <Icon size={17} />
                            </span>
                            <span className="zn-peek-text">
                              <span className="zn-peek-reason">{n.reason}</span>
                              <span className="zn-peek-title">{n.title}</span>
                              <span className="zn-peek-meta">
                                {projectById.has(n.projectId) ? <ProjectGlyph project={projectById.get(n.projectId)} size={14} /> : null}
                                {n.meta || wsName} · {relativeLabel(n.at, now)}
                              </span>
                            </span>
                          </button>
                          <button type="button" className="zn-peek-cta" onClick={() => handlePrimary(n)}>
                            {PRIMARY_LABEL[n.kind] || "Otevřít"}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}

              {shownF.length > 0 && (
                <>
                  <div className="zn-peek-label">Nové</div>
                  <ul className="zn-peek-list">
                    {shownF.map((n) => {
                      const Icon = ICON[n.kind] || CalendarClock;
                      const tone = n.severity === "high" ? "red" : (TONE[n.kind] || "blue");
                      return (
                        <li key={n.id} className="zn-peek-row">
                          <button
                            type="button"
                            className="zn-peek-main"
                            style={{ paddingBlock: 7 }}
                            onClick={() => {
                              if (!n.read) update([n.id], { read: true });
                              setOpen(false);
                              openItem(n);
                            }}
                          >
                            <span className={`zn-icon tone-${tone}`} style={{ width: 26, height: 26, borderRadius: 9 }} aria-hidden="true">
                              <Icon size={14} />
                            </span>
                            <span className="zn-peek-slim-text">
                              {n.reason} · <b>{n.title}</b>
                            </span>
                            <span className="zn-peek-time">{relativeLabel(n.at, now).replace("před ", "")}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}

              {hidden > 0 && (
                <button
                  type="button"
                  className="zn-peek-more"
                  onClick={() => { setOpen(false); navigate("notifications"); }}
                >
                  a {hidden} další na stránce Upozornění
                </button>
              )}
            </div>
          )}

          <footer className="zn-peek-foot">
            <button
              type="button"
              className="zn-peek-link"
              disabled={!unread}
              onClick={() => update(items.filter((n) => !n.read).map((n) => n.id), { read: true })}
            >
              <CheckCheck size={16} /> Vše přečteno
            </button>
            <button
              type="button"
              className="zn-open-all"
              onClick={() => { setOpen(false); navigate("notifications"); }}
            >
              <Inbox size={15} />
              Otevřít upozornění
              <ArrowRight size={15} />
            </button>
          </footer>
        </div>
      )}
    </div>
  );
}
