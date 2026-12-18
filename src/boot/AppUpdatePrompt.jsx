// Aktualizace aplikace (etapa 9): nová verze se nenačte sama, aby se neztratil
// rozepsaný text. Lišta ji nabídne a načte až po potvrzení. Nová verze, která čeká
// už při startu (nic ještě není rozepsané), se použije rovnou v src/main.jsx.
import React, { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { DesignRoot } from "../design/DesignRoot.jsx";
import Button from "../components/ui/Button.jsx";
import { useApp } from "../context/AppContext.jsx";
import "./update.css";

export default function AppUpdatePrompt() {
  const { uiSettings } = useApp();
  const [updateSW, setUpdateSW] = useState(() => window.__appUpdate || null);
  const [later, setLater] = useState(false);
  const [updating, setUpdating] = useState(false);
  const timers = useRef([]);

  useEffect(() => {
    const ready = (event) => {
      if (event.detail?.updateSW) setUpdateSW(() => event.detail.updateSW);
    };
    window.addEventListener("app:update-ready", ready);
    const list = timers.current;
    return () => {
      window.removeEventListener("app:update-ready", ready);
      list.forEach(clearTimeout);
    };
  }, []);

  if (!updateSW || later) return null;

  const apply = () => {
    if (updating) return;
    setUpdating(true);
    // Načtení po převzetí novou verzí řeší src/main.jsx (controllerchange); pojistka pro případ, že nepřijde.
    timers.current.push(window.setTimeout(() => window.location.reload(), 4000));
    try {
      updateSW();
    } catch {
      window.location.reload();
    }
  };

  return (
    <DesignRoot settings={uiSettings} className="upd-root">
      <div className="upd-bar" role="status">
        <span className="upd-mark" aria-hidden="true"><RefreshCw size={18} strokeWidth={1.75} /></span>
        <span className="upd-text">
          <strong>Je dostupná nová verze</strong>
          <span>Načte se po potvrzení. Rozepsané změny nejdřív dokonči.</span>
        </span>
        <span className="upd-actions">
          <Button variant="ghost" size="sm" onClick={() => setLater(true)} disabled={updating}>Později</Button>
          <Button variant="primary" size="sm" onClick={apply} loading={updating}>{updating ? "Načítám…" : "Aktualizovat"}</Button>
        </span>
      </div>
    </DesignRoot>
  );
}
