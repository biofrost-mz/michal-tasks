import React from 'react'
import { InlineErrorFallback, FullErrorFallback } from '../feedback/ErrorFallback.jsx'
import { saveError } from '../utils/errorLogger.js'

/* ─────────────────────────────────────────────
   ErrorBoundary — zachytí JS chyby v podstromu.
   Zobrazí fallback UI místo prázdné bílé stránky.

   Použití:
     <ErrorBoundary>               — základní, jen reload
     <ErrorBoundary label="Notes"> — označí odkud chyba pochází
     <ErrorBoundary inline>        — malý inline box místo fullscreen
───────────────────────────────────────────── */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, info: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    this.setState({ info });
    console.error("[ErrorBoundary]", this.props.label ?? "", error, info?.componentStack);
    // Chyba zachycená Reactem se nedostane do window.onerror: zapíšeme ji do chybového logu
    // (Administrace → logy). Redakce tajemství proběhne v errorLogsService.
    try {
      saveError({
        id: Date.now() + "_" + Math.random().toString(36).slice(2, 7),
        timestamp: new Date().toISOString(),
        type: "render_error",
        message: error?.message || String(error),
        filename: this.props.label || (this.props.inline ? "sekce" : "aplikace"),
        lineno: 0,
        colno: 0,
        stack: [error?.stack, info?.componentStack].filter(Boolean).join("\n--\n").slice(0, 4000) || null,
      });
    } catch { /* log nesmí shodit chybovou obrazovku */ }
  }

  handleReset() {
    this.setState({ hasError: false, error: null, info: null });
  }

  render() {
    const { hasError, error } = this.state;
    const { children, inline, label, fallback } = this.props;

    if (!hasError) return children;

    // Custom fallback prop
    if (typeof fallback === "function") {
      return fallback({ error, reset: () => this.handleReset() });
    }

    const title = label ? `Chyba v sekci „${label}“` : "Nastala neočekávaná chyba";
    const msg = error?.message || String(error);
    const reset = () => this.handleReset();

    // Etapa 9: nový styl (src/feedback/ErrorFallback.jsx)
    return inline
      ? <InlineErrorFallback title={title} message={msg} onReset={reset} />
      : <FullErrorFallback title={title} message={msg} onReset={reset} />;
  }
}

/* ─────────────────────────────────────────────
   PageErrorBoundary — lehčí wrapper pro stránky.
   Zobrazí chybu uvnitř main layoutu (ne fullscreen).
───────────────────────────────────────────── */
export function PageErrorBoundary({ children, label }) {
  return (
    <ErrorBoundary inline label={label}>
      {children}
    </ErrorBoundary>
  );
}
