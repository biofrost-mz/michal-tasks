// Načítání stránky nebo sekce (verze 2.2.1): znak Zentera s jemným dýcháním
// a běžící linkou, místo holého textu „Načítám…“. Text zůstává pro čtečky obrazovky.
import "./loading.css";

export function ZenteroMark({ size = 44 }) {
  return (
    <svg className="pl-mark" viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <path className="pl-top" d="M 8.96 12.46 Q 8.96 8.96 12.46 8.96 L 50.54 8.96 Q 55.04 8.96 52.13 12.39 L 40.3 26.33 Q 38.04 29 34.54 29 L 12.46 29 Q 8.96 29 8.96 25.5 Z" />
      <path className="pl-bottom" d="M 23.7 37.67 Q 25.96 35 29.46 35 L 51.54 35 Q 55.04 35 55.04 38.5 L 55.04 51.54 Q 55.04 55.04 51.54 55.04 L 13.46 55.04 Q 8.96 55.04 11.87 51.61 Z" />
    </svg>
  );
}

export default function PageLoading({ label = "Načítám…", compact = false }) {
  return (
    <div className={`pl-root${compact ? " pl-compact" : ""}`} role="status" aria-live="polite">
      <ZenteroMark size={compact ? 28 : 44} />
      {!compact && <span className="pl-bar" aria-hidden="true" />}
      <span className="pl-label">{label}</span>
    </div>
  );
}
