import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";

/**
 * In-drawer floating glass modal sheet matching the zentero-ukoly prototype.
 * Renders inside `.td-detail` over a dimmed `.td-veil` backdrop.
 */
export default function DetailSheet({
  open,
  title,
  subtitle,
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
    const drawer = sheetRef.current?.closest(".td-detail");

    const focusTimer = setTimeout(() => {
      const node = sheetRef.current;
      if (!node) return;
      node.focus?.({ preventScroll: true });
    }, 20);

    const onKeyDown = (e) => {
      if (e.target?.closest?.(".zt-dialog, .zt-options")) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current?.();
      } else if (e.key === "Tab") {
        const sheet = sheetRef.current;
        const focusable = [...(sheet?.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])') || [])]
          .filter((element) => element.offsetParent !== null);
        const first = focusable[0];
        const last = focusable.at(-1);
        if (!first) return;
        if (!sheet.contains(document.activeElement) || document.activeElement === sheet || (e.shiftKey && document.activeElement === first) || (!e.shiftKey && document.activeElement === last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }
    };

    // Capture on window so Escape closes only the active sheet before TaskDrawer sees it.
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown, true);
      const restore = drawer?.isConnected && !drawer.contains(prevFocused) ? drawer : prevFocused;
      if (restore?.isConnected && typeof restore.focus === "function") {
        restore.focus({ preventScroll: true });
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
          {subtitle ? (
            <div className="td-sheet-title-inline">
              <h3>{title}</h3>
              <span className="td-sheet-slash" aria-hidden="true">/</span>
              <span className="td-sheet-context" title={subtitle}>{subtitle}</span>
            </div>
          ) : (
            <h3>{title}</h3>
          )}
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
