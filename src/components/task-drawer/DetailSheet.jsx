import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";

/**
 * In-drawer floating glass modal sheet matching the zentero-ukoly prototype.
 * Renders inside `.td-detail` over a dimmed `.td-veil` backdrop.
 */
export default function DetailSheet({
  open,
  title,
  onClose,
  footer,
  className = "",
  children,
}) {
  const sheetRef = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const prevFocused = document.activeElement;

    const focusTimer = setTimeout(() => {
      const node = sheetRef.current;
      if (!node) return;
      node.focus?.({ preventScroll: true });
    }, 20);

    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (e.target?.closest?.(".zt-dialog, .zt-options")) return;
      e.preventDefault();
      e.stopPropagation();
      onCloseRef.current?.();
    };

    // Capture on window so Escape closes only the active sheet before TaskDrawer sees it.
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown, true);
      if (prevFocused && prevFocused.isConnected && typeof prevFocused.focus === "function") {
        prevFocused.focus({ preventScroll: true });
      }
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="td-sheet-layer" onClick={(e) => { e.stopPropagation(); onClose?.(); }}>
      <div className="td-veil" aria-hidden="true" />
      <div
        ref={sheetRef}
        className={`td-sheet ${className}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="td-sheet-head">
          <h3>{title}</h3>
          <button
            type="button"
            className="td-sheet-close"
            aria-label="Zavřít nabídku"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        <div className="td-sheet-body">{children}</div>
        {footer && <div className="td-sheet-foot">{footer}</div>}
      </div>
    </div>
  );
}
