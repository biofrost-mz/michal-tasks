// Spodní list v novém stylu (etapa 9) pro mobilní akce nad úkolem.
// Renderuje se přes portál mimo DesignRoot, proto styly v sheets.css berou --zt-* se zálohou.
import React, { useEffect } from "react";
import { ChevronLeft } from "lucide-react";
import "./sheets.css";

export function BottomSheet({ title, subtitle, onClose, onBack, children }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <>
      <div className="bs-backdrop" onClick={onClose} aria-hidden="true" />
      <div className="bs" role="dialog" aria-modal="true" aria-label={title}>
        <span className="bs-grip" aria-hidden="true" />
        <div className="bs-head">
          {onBack && (
            <button type="button" className="bs-back" onClick={onBack} aria-label="Zpět">
              <ChevronLeft size={18} strokeWidth={1.75} />
            </button>
          )}
          <div className="bs-titles">
            <strong>{title}</strong>
            {subtitle && <small>{subtitle}</small>}
          </div>
        </div>
        <div className="bs-body">{children}</div>
      </div>
    </>
  );
}

export function SheetAction({ icon: Icon, tone, danger, children, ...props }) {
  return (
    <button type="button" className="bs-action" data-danger={danger || undefined} style={tone ? { "--tone": tone } : undefined} {...props}>
      {Icon && <span className="bs-icon" aria-hidden="true"><Icon size={17} strokeWidth={1.75} /></span>}
      <span className="bs-label">{children}</span>
    </button>
  );
}
