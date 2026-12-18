// Chybové obrazovky v novém stylu (etapa 9). Leží i nad AppProvider, proto vzhled
// čtou z uloženého nastavení (readFeedbackSettings).
import React from "react";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { DesignRoot } from "../design/DesignRoot.jsx";
import { Notice } from "../design/Feedback.jsx";
import Button from "../components/ui/Button.jsx";
import { readFeedbackSettings } from "./settings.js";
import "./feedback.css";

export function InlineErrorFallback({ title, message, onReset }) {
  return (
    <DesignRoot settings={readFeedbackSettings()} className="fb-root fb-inline-error">
      <Notice
        type="error"
        title={title}
        action={<Button variant="secondary" size="sm" onClick={onReset}>Zkusit znovu</Button>}
      >
        Tato část stránky narazila na chybu. Ostatní části fungují dál.
        <details className="fb-details">
          <summary>Technické detaily</summary>
          <code>{message}</code>
        </details>
      </Notice>
    </DesignRoot>
  );
}

export function FullErrorFallback({ title, message, onReset }) {
  return (
    <DesignRoot settings={readFeedbackSettings()} className="fb-root fb-full-error">
      <main className="fb-full" role="alert">
        <div className="fb-full-card">
          <span className="fb-full-mark" aria-hidden="true"><TriangleAlert size={26} strokeWidth={1.75} /></span>
          <h1>{title}</h1>
          <p>Aplikace narazila na neočekávanou chybu. Uložená data jsou v bezpečí na serveru; neuložené úpravy na této obrazovce se mohly ztratit.</p>
          <div className="fb-full-actions">
            <Button variant="primary" onClick={onReset}>Zkusit znovu</Button>
            <Button variant="secondary" onClick={() => window.location.reload()}>
              <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" /> Načíst stránku znovu
            </Button>
          </div>
          <details className="fb-details">
            <summary>Technické detaily</summary>
            <code>{message}</code>
          </details>
          <p className="fb-full-hint">Když se chyba opakuje, otevři aplikaci s parametrem <code>?reset-sw</code>, který vymaže uloženou verzi.</p>
        </div>
      </main>
    </DesignRoot>
  );
}
