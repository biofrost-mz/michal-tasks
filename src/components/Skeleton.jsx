// Načítání v novém stylu (etapa 9). Barvy bere z tokenů (states.css), takže nepotřebuje motiv z kontextu.
import React from "react";
import "./states/states.css";

export function SkeletonLine({ width = "100%", height = 14 }) {
  return <div className="skeleton" aria-hidden="true" style={{ width, height }} />;
}

export function SkeletonCard() {
  return (
    <div className="skeleton-card" aria-hidden="true">
      <div className="skeleton" style={{ width: 20, height: 20, borderRadius: "50%" }} />
      <div className="skeleton-card-body">
        <div className="skeleton" style={{ height: 14, width: "65%" }} />
        <div className="skeleton-card-meta">
          <div className="skeleton" style={{ height: 10, width: 48 }} />
          <div className="skeleton" style={{ height: 10, width: 64 }} />
        </div>
      </div>
    </div>
  );
}
