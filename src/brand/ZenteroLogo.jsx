// Logo Zentero podle brand kitu Z1.1 „Přesný řez“ (docs/design-system/brand-kit-plan.md).
// Znak má pevné brand barvy a nemění se s akcentem zvoleným ve Vzhledu (kit jiné barvy loga zakazuje).
import React from "react";
import "./brand.css";

export const MARK_PATHS = [
  "M 8.96 12.46 Q 8.96 8.96 12.46 8.96 L 50.54 8.96 Q 55.04 8.96 52.13 12.39 L 40.3 26.33 Q 38.04 29 34.54 29 L 12.46 29 Q 8.96 29 8.96 25.5 Z",
  "M 23.7 37.67 Q 25.96 35 29.46 35 L 51.54 35 Q 55.04 35 55.04 38.5 L 55.04 51.54 Q 55.04 55.04 51.54 55.04 L 13.46 55.04 Q 8.96 55.04 11.87 51.61 Z",
];
export const CLAIM = "Vše na místě. V hlavě klid.";

/** Samotný znak. variant: auto (podle motivu), light, dark, mono (currentColor). */
export function ZenteroMark({ size = 26, variant = "auto", title, className = "" }) {
  return (
    <svg
      className={`zb-mark ${className}`.trim()}
      data-variant={variant}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      role={title ? "img" : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {MARK_PATHS.map((d) => <path key={d.slice(0, 12)} d={d} />)}
    </svg>
  );
}

/** Samotný nápis „zentero“ (Space Grotesk 600, doladěné dvojice nt a te). */
export function ZenteroWordmark({ variant = "auto", className = "" }) {
  return (
    <span className={`zb-word ${className}`.trim()} data-variant={variant} aria-label="Zentero">
      <span aria-hidden="true" className="zb-k-z">z</span>
      <span aria-hidden="true" className="zb-k-e1">e</span>
      <span aria-hidden="true" className="zb-k-n">n</span>
      <span aria-hidden="true" className="zb-k-t">t</span>
      <span aria-hidden="true" className="zb-k-e2">e</span>
      <span aria-hidden="true" className="zb-k-r">r</span>
      <span aria-hidden="true">o</span>
    </span>
  );
}

/** Lockup: znak + nápis „zentero“, volitelně claim pod ním (jen přihlášení a web, ne start). */
export default function ZenteroLogo({ size = 26, variant = "auto", showWordmark = true, claim = false, className = "" }) {
  if (!showWordmark) return <ZenteroMark size={size} variant={variant} title="Zentero" className={className} />;
  return (
    <span className={`zb-logo ${className}`.trim()} data-variant={variant} style={{ "--zb-size": `${size}px` }}>
      <span className="zb-lockup">
        <ZenteroMark size={size} variant={variant} />
        <ZenteroWordmark variant={variant} />
      </span>
      {claim && <span className="zb-claim">{CLAIM}</span>}
    </span>
  );
}
