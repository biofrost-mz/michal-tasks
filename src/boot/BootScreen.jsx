import React, { useEffect, useState } from "react";
import { MARK_PATHS } from "../brand/ZenteroLogo.jsx";
import { bootView } from "./bootState.js";
import { useOnline } from "./useOnline.js";
import { APP_VERSION } from "../appMeta.js";

// Startovací obrazovka (etapa 7). Vzhled je v index.html (sdílí ho statický start
// před načtením JS), takže předání ze statické verze na React nebliká.
// Nový pokus o načtení: rodič změní `key`, čas se počítá znovu.
export default function BootScreen({ phase, loadError = null, hasWorkspace = false, visible = true, onRetry, onLogout }) {
  const online = useOnline();
  const [startedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);

  const elapsed = Math.max(0, now - startedAt);
  const view = bootView({ phase, loadError, hasWorkspace, online, elapsed });
  const ticking = visible && view.kind === "loading" && !view.stuck;

  useEffect(() => {
    if (!ticking) return undefined;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [ticking]);

  useEffect(() => {
    if (visible) return undefined;
    const id = window.setTimeout(() => setMounted(false), 200);
    return () => window.clearTimeout(id);
  }, [visible]);

  if (!mounted) return null;

  const retry = () => (onRetry ? onRetry() : window.location.reload());

  return (
    <div className={`boot boot--steady${visible ? "" : " boot--hide"}`} role="status" aria-live="polite" aria-busy={view.kind === "loading"} data-boot={view.kind === "loading" ? phase : view.kind}>
      <div className="boot-center">
        <svg className="boot-logo" viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
          {MARK_PATHS.map((d) => <path key={d.slice(0, 12)} d={d} />)}
        </svg>
        <div className="boot-word">zentero</div>
        <div className="boot-status">
          {view.kind === "loading" && view.showStatus && (
            <div className="boot-fade" style={{ display: "contents" }}>
              <span className="boot-bar" aria-hidden="true" />
              <div className="boot-label">{view.label}</div>
              {view.text && <p className="boot-text">{view.text}</p>}
              {view.action === "reload" && (
                <div className="boot-actions">
                  <button type="button" className="boot-btn boot-btn--primary" onClick={() => window.location.reload()}>Načíst znovu</button>
                </div>
              )}
            </div>
          )}
          {(view.kind === "error" || view.kind === "offline") && (
            <div className="boot-card boot-fade" role="alert">
              <h1>{view.title}</h1>
              <p className="boot-text" style={{ marginInline: "auto" }}>{view.text}</p>
              {view.detail && <p className="boot-detail">Podrobnosti: {view.detail}</p>}
              <div className="boot-actions">
                <button type="button" className="boot-btn boot-btn--primary" onClick={retry}>Zkusit znovu</button>
                {view.kind === "error" && onLogout && <button type="button" className="boot-btn" onClick={onLogout}>Odhlásit se</button>}
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="boot-foot">verze {APP_VERSION}</div>
    </div>
  );
}
