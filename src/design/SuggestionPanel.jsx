import "./suggestionPanel.css";

export default function SuggestionPanel({ label, className = "", children }) {
  return <section aria-label={label} className={`zt-suggestions ${className}`}>
    {children}
  </section>;
}
