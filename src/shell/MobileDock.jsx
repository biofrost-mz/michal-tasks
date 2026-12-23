import React, { useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { DOCK_IDS as BAR, navCounts, visibleTargets } from "../navigation/model.js";
import MoreSheet from "./MoreSheet.jsx";
import { NavGlyph, useDismiss } from "./parts.jsx";
import { openNewTask } from "../components/quickadd/openQuickAdd.js";
import { useKeyboardOpen } from "./useKeyboardOpen.js";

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
    page, setPage, tasks, quickTodos, canEditContent, isSystemAdmin,
  } = useApp();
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
        <MoreSheet sheetRef={sheetRef} current={current} quickCount={counts.quick} go={go} close={() => setMore(false)} />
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
