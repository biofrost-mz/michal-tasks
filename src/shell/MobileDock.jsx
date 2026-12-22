import React, { useRef, useState } from "react";
import { Check, Ellipsis, LogOut, Moon, Plus, Search, Sun, X } from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import { useConfirm } from "../components/Confirm.jsx";
import { navCounts, visibleTargets } from "../navigation/model.js";
import { NavIcon, ROLE_LABEL, SpaceTile, useDismiss } from "./parts.jsx";
import { openNewTask } from "./Sidebar.jsx";

const BAR = ["dashboard", "tasks", "timeline"];

/**
 * Mobilní lišta (< 768 px). Zachovává obal `mobile-nav-bar` / `mobile-nav-surface`
 * a proměnné --nav-* (PWA: 100dvh, neprůhledné kořenové pozadí, nulový overdraw).
 * Plovoucí glass lišta používá bezpečný okraj mimo samotný řádek.
 */
export default function MobileDock({ navigate }) {
  const {
    page, setPage, tasks, quickTodos, canEditContent, isSystemAdmin, setCmdOpen, dk, setDk,
    workspaces, activeWorkspaceId, switchWorkspace, loaded, logout,
  } = useApp();
  const confirm = useConfirm();
  const [more, setMore] = useState(false);
  const sheetRef = useRef(null);
  const moreRef = useRef(null);
  useDismiss(sheetRef, more, () => setMore(false), moreRef);
  const counts = navCounts({ tasks, quickTodos });
  const { primary, secondary } = visibleTargets({ isSystemAdmin });
  const current = page === "project-detail" ? "projects" : page;
  const rest = [...primary.filter((t) => !BAR.includes(t.id)), ...secondary];
  const inMore = rest.some((t) => t.id === current);
  const go = (id) => { setMore(false); navigate(id); };
  const item = (t) => (
    <button key={t.id} type="button" className="zs-dock-item" aria-current={current === t.id ? "page" : undefined}
      aria-label={t.short} aria-description={t.count && counts[t.count] ? `${counts[t.count]} otevřených` : undefined} title={t.label}
      onClick={() => go(t.id)}>
      <span className="zs-dock-icon"><NavIcon name={t.icon} size={19} />
        {t.count && counts[t.count] ? <span className="zs-badge" aria-hidden="true">{counts[t.count] > 99 ? "99+" : counts[t.count]}</span> : null}
      </span>
    </button>
  );
  const bar = BAR.map((id) => primary.find((t) => t.id === id));

  return (
    <>
      {more && (
        <div className="zs-sheet-backdrop">
          <div ref={sheetRef} className="zs-sheet" role="dialog" aria-modal="true" aria-label="Více">
            <div className="zs-sheet-head">
              <b>Více</b>
              <button type="button" className="zs-icon-btn" aria-label="Zavřít" onClick={() => setMore(false)}><X size={18} /></button>
            </div>
            <button type="button" className="zs-search-pill wide" onClick={() => { setMore(false); setCmdOpen(true); }}>
              <Search size={18} aria-hidden="true" /> <span>Hledat v Zenteru…</span>
            </button>
            <div className="zs-sheet-grid">
              {rest.map((t) => (
                <button key={t.id} type="button" aria-current={current === t.id ? "page" : undefined} onClick={() => go(t.id)}>
                  <NavIcon name={t.icon} size={20} />
                  <span>{t.label}</span>
                  {t.count && counts[t.count] ? <small>{counts[t.count]}</small> : null}
                </button>
              ))}
            </div>
            <div className="zs-sheet-section">Pracovní prostory</div>
            <ul className="zs-space-list">
              {workspaces.map((w) => (
                <li key={w.id}>
                  <button type="button" className="zs-space-row" aria-current={w.id === activeWorkspaceId ? "true" : undefined}
                    disabled={!loaded && w.id !== activeWorkspaceId}
                    onClick={async () => { setMore(false); if (w.id !== activeWorkspaceId) await switchWorkspace(w.id); }}>
                    <SpaceTile space={w} size={28} />
                    <span className="zs-space-name">{w.name}</span>
                    <span className="zs-space-role">{ROLE_LABEL[w.role] || ""}</span>
                    <span className="zs-space-check">{w.id === activeWorkspaceId ? <Check size={16} aria-label="Aktivní" /> : null}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="zs-sheet-actions">
              <button type="button" className="zs-menu-item" onClick={() => setDk(!dk)}>
                {dk ? <Sun size={16} /> : <Moon size={16} />} {dk ? "Světlý režim" : "Tmavý režim"}
              </button>
              <button type="button" className="zs-menu-item danger" onClick={async () => {
                setMore(false);
                if (await confirm("Odhlásit se?", { confirmLabel: "Odhlásit" })) await logout();
              }}><LogOut size={16} /> Odhlásit se</button>
            </div>
          </div>
        </div>
      )}

      <nav className="mobile-nav-bar zs-dock" aria-label="Rychlá navigace">
        <div className="mobile-nav-surface zs-dock-surface">
          <div className="zs-dock-row">
            {item(bar[0])}
            {item(bar[1])}
            {canEditContent ? (
              <button type="button" className="zs-dock-plus" aria-label="Přidat úkol" onClick={() => openNewTask(setPage, page)}>
                <Plus size={20} aria-hidden="true" />
              </button>
            ) : <span className="zs-dock-spacer" aria-hidden="true" />}
            {item(bar[2])}
            <button ref={moreRef} type="button" className="zs-dock-item" aria-expanded={more} aria-haspopup="dialog" aria-label="Více" aria-description={counts.quick ? `${counts.quick} otevřených v Rychlém seznamu` : undefined} title="Více"
              aria-current={inMore ? "page" : undefined} onClick={() => setMore((v) => !v)}>
              <span className="zs-dock-icon"><Ellipsis size={19} />
                {counts.quick ? <span className="zs-badge" aria-hidden="true">{counts.quick > 99 ? "99+" : counts.quick}</span> : null}
              </span>
            </button>
          </div>
        </div>
      </nav>
    </>
  );
}
