import { NavGlyph } from "./parts.jsx";
import "./shell.css";

const ITEMS = [["layout-grid"], ["list-checks", 8], ["plus"], ["calendar-days"], ["ellipsis", 2]];

/** Nehybný náhled mobilní lišty pro Vzhled: stejné styly jako MobileDock, bez ovládání. */
export default function DockSample({ material, badges }) {
  return (
    <div className="zs-dock-sample" data-material={material} aria-hidden="true">
      <div className="zs-dock-surface">
        <div className="zs-dock-row">
          <span className="zs-dock-track" style={{ "--zs-slot": 1 }}><span className="zs-dock-indicator" /></span>
          {ITEMS.map(([name, count]) => name === "plus" ? (
            <span key={name} className="zs-dock-plus"><span className="zs-dock-plus-disc"><NavGlyph name={name} /></span></span>
          ) : (
            <span key={name} className="zs-dock-item" aria-current={count === 8 ? "page" : undefined}>
              <span className="zs-dock-icon">
                <NavGlyph name={name} solid={count === 8} />
                {count && badges ? <span className="zs-badge">{count}</span> : null}
              </span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
