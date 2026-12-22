import React, { useRef, useState } from "react";
import { Check, LogOut, Moon, Search, Sun, X } from "lucide-react";
import { useApp } from "../context/AppContext.jsx";
import { useConfirm } from "../components/Confirm.jsx";
import { navCounts, visibleTargets } from "../navigation/model.js";
import { NavGlyph, ROLE_LABEL, SpaceTile, useDismiss } from "./parts.jsx";
import { openNewTask } from "../components/quickadd/openQuickAdd.js";
import { useKeyboardOpen } from "./useKeyboardOpen.js";

const BAR = ["dashboard", "tasks", "timeline"];
/** Sloupec ukazatele; prostřední (2) patří tlačítku Přidat. */
const SLOT = { dashboard: 0, tasks: 1, timeline: 3, more: 4 };

function DockIcon({ name, count }) {
  return (
    <span className="zs-dock-icon">
      <NavGlyph name={name} className="line" />
      <NavGlyph name={name} solid className="solid" />
      {count ? <span className="zs-badge" aria-hidden="true">{count > 99 ? "99+" : count}</span> : null}
    </span>
  );
}

/**
 * Mobilní lišta (< 768 px). Zachovává obal `mobile-nav-bar` / `mobile-nav-surface`
 * a proměnné --nav-* (PWA: 100dvh, neprůhledné kořenové pozadí, nulový overdraw).
 * Lišta splývá s pozadím aplikace; aktivní sekci z adresy ukazuje jeden posuvný ukazatel.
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
  const keyboard = useKeyboardOpen();
  const counts = navCounts({ tasks, quickTodos });
  const { primary, secondary } = visibleTargets({ isSystemAdmin });
  const current = page === "project-detail" ? "projects" : page;
  const rest = [...primary.filter((t) => !BAR.includes(t.id)), ...secondary];
  const inMore = rest.some((t) => t.id === current);
  const slot = inMore ? SLOT.more : SLOT[current];
  const go = (id) => { setMore(false); navigate(id); };
  const item = (t) => (
    <button key={t.id} type="button" className="zs-dock-item" aria-current={current === t.id ? "page" : undefined}
      aria-label={t.short} aria-description={t.count && counts[t.count] ? `${counts[t.count]} otevřených` : undefined} title={t.label}
      onClick={() => go(t.id)}>
      <DockIcon name={t.icon} count={t.count ? counts[t.count] : 0} />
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
                  <NavGlyph name={t.icon} solid={current === t.id} />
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
                if (await confirm("Odhlásit se?", { confirmLabel: "Odhlásit", danger: false })) await logout();
              }}><LogOut size={16} /> Odhlásit se</button>
            </div>
          </div>
        </div>
      )}

      <nav className={`mobile-nav-bar zs-dock${more ? " is-more" : ""}${keyboard ? " is-typing" : ""}`} aria-label="Rychlá navigace">
        <div className="mobile-nav-surface zs-dock-surface">
          <div className="zs-dock-row">
            <span className="zs-dock-track" aria-hidden="true" hidden={slot === undefined} style={{ "--zs-slot": slot ?? 0 }}>
              <span className="zs-dock-indicator" />
            </span>
            {item(bar[0])}
            {item(bar[1])}
            {canEditContent ? (
              <button type="button" className="zs-dock-plus" aria-label="Přidat úkol" onClick={() => openNewTask(setPage, page)}>
                <span className="zs-dock-plus-disc"><NavGlyph name="plus" /></span>
              </button>
            ) : <span className="zs-dock-spacer" aria-hidden="true" />}
            {item(bar[2])}
            <button ref={moreRef} type="button" className="zs-dock-item" aria-expanded={more} aria-haspopup="dialog" aria-label="Více" aria-description={counts.quick ? `${counts.quick} otevřených v Rychlém seznamu` : undefined} title="Více"
              aria-current={inMore ? "page" : undefined} onClick={() => setMore((v) => !v)}>
              <DockIcon name="ellipsis" count={counts.quick} />
            </button>
          </div>
        </div>
      </nav>
    </>
  );
}
