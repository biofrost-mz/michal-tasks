import React, { useState } from "react";
import { Check, ChevronDown, ChevronRight, LogOut, Moon, Sun, X } from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import { useConfirm } from "../components/Confirm.jsx";
import { moreTargets } from "../navigation/model.js";
import { NavGlyph, ROLE_LABEL, SpaceTile } from "./parts.jsx";
import { useNotifications } from "./useNotifications.js";

function Row({ icon, label, value, end = <ChevronRight size={18} aria-hidden="true" />, className = "", ...props }) {
  return (
    <button type="button" className={`zs-more-row ${className}`} {...props}>
      <span className="zs-more-icon" aria-hidden="true">{icon}</span>
      <span className="zs-more-label">{label}</span>
      {value ? <small>{value}</small> : null}
      {end}
    </button>
  );
}

/** Nabídka Více: nahoře obsah v mřížce 3 × 2, pod ním prostor a účet jako řádky. */
export default function MoreSheet({ sheetRef, current, quickCount, go, close }) {
  const { isSystemAdmin, dk, setDk, workspaces, activeWorkspaceId, switchWorkspace, loaded, logout } = useApp();
  const confirm = useConfirm();
  const { unread } = useNotifications();
  const [spaces, setSpaces] = useState(false);
  const { tiles, space, account } = moreTargets({ isSystemAdmin });
  const badges = { "quick-todos": quickCount, notifications: unread };
  const active = workspaces.find((w) => w.id === activeWorkspaceId);
  const page = (t) => (
    <Row key={t.id} icon={<NavGlyph name={t.icon} solid={current === t.id} size={20} />} label={t.label}
      aria-current={current === t.id ? "page" : undefined} onClick={() => go(t.id)} />
  );
  return (
    <div className="zs-sheet-backdrop">
      <div ref={sheetRef} className="zs-sheet zs-more" role="dialog" aria-modal="true" aria-label="Více">
        <div className="zs-sheet-head">
          <b>Více</b>
          <button type="button" className="zs-icon-btn" aria-label="Zavřít" onClick={close}><X size={18} /></button>
        </div>
        <div className="zs-more-body">
          <div className="zs-more-tiles">
            {tiles.map((t) => (
              <button key={t.id} type="button" aria-current={current === t.id ? "page" : undefined} onClick={() => go(t.id)}>
                <NavGlyph name={t.icon} solid={current === t.id} size={24} />
                <span>{t.label}</span>
                {badges[t.id] ? <small>{badges[t.id] > 99 ? "99+" : badges[t.id]}</small> : null}
              </button>
            ))}
          </div>

          <h3>Prostor</h3>
          <div className="zs-more-group">
            <Row icon={active ? <SpaceTile space={active} size={26} /> : null} label={active?.name || "Prostor"}
              value={workspaces.length > 1 ? "Přepnout" : ROLE_LABEL[active?.role]} aria-expanded={spaces} disabled={workspaces.length < 2}
              end={workspaces.length > 1 ? <ChevronDown size={18} aria-hidden="true" className={spaces ? "is-open" : ""} /> : null}
              onClick={() => setSpaces((v) => !v)} />
            {spaces && workspaces.filter((w) => w.id !== activeWorkspaceId).map((w) => (
              <Row key={w.id} className="is-space" icon={<SpaceTile space={w} size={26} />} label={w.name} value={ROLE_LABEL[w.role]} end={null}
                disabled={!loaded} onClick={async () => { close(); await switchWorkspace(w.id); }} />
            ))}
            {space.map(page)}
          </div>

          <h3>Účet a aplikace</h3>
          <div className="zs-more-group">
            {account.map(page)}
            <Row icon={dk ? <Moon size={20} /> : <Sun size={20} />} label="Tmavý režim" role="switch" aria-checked={dk}
              end={<span className="zs-more-switch" aria-hidden="true">{dk ? <Check size={13} strokeWidth={3} /> : null}</span>} onClick={() => setDk(!dk)} />
            <Row className="danger" icon={<LogOut size={20} />} label="Odhlásit se" end={null} onClick={async () => {
              close();
              if (await confirm("Odhlásit se?", { confirmLabel: "Odhlásit", danger: false })) await logout();
            }} />
          </div>
        </div>
      </div>
    </div>
  );
}
