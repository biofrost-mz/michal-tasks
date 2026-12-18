// Karta První kroky (etapa 7) v novém stylu. Počítá jen vlastní obsah (ne ukázková data),
// ukáže se 14 dní po dokončení průvodce a zavření platí pro konkrétní účet.
import React, { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { DesignRoot } from "../design/DesignRoot.jsx";
import { IconButton } from "../design/Controls.jsx";
import Button from "./ui/Button.jsx";
import { useApp } from "../context/AppContext.jsx";
import { dismissedKey, gettingStartedItems, shouldShowGettingStarted } from "../onboarding/onboarding.js";
import "../onboarding/onboarding.css";

const LS_AI_TRIED = "mt3:ai_tried";
const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };

export default function GettingStartedCard() {
  const { tasks, projects, notes, setPage, activeWorkspaceId, onboarding, userId, uiSettings } = useApp();
  const [dismissed, setDismissed] = useState(() => Boolean(userId && read(dismissedKey(userId))));
  const [aiTried, setAiTried] = useState(() => Boolean(read(LS_AI_TRIED)));

  useEffect(() => {
    const handler = () => setAiTried(true);
    window.addEventListener("mt3:ai_tried", handler);
    return () => window.removeEventListener("mt3:ai_tried", handler);
  }, []);

  const [now] = useState(() => Date.now());
  if (!shouldShowGettingStarted({ onboardedAt: onboarding?.at, dismissed, now })) return null;
  // Úplně prázdný prostor má na přehledu vlastní uvítání; dvě uvítání najednou nechceme.
  if (tasks.length === 0 && projects.length === 0) return null;

  const items = gettingStartedItems({ tasks, projects, notes, aiTried, workspaceId: activeWorkspaceId });
  const done = items.filter((i) => i.done).length;
  const allDone = done === items.length;

  const dismiss = () => {
    setDismissed(true);
    try { if (userId) localStorage.setItem(dismissedKey(userId), new Date().toISOString()); } catch { /* omezený prohlížeč */ }
  };
  const open = (item) => {
    setPage(item.page);
    if (item.ai) window.dispatchEvent(new Event("openQuickAddAI"));
  };

  return (
    <DesignRoot settings={uiSettings} className="gs-root">
      <section className="gs-card" aria-labelledby="gs-title">
        <div className="gs-head">
          <h2 id="gs-title">První kroky</h2>
          <span className="gs-count">{done} ze {items.length}</span>
          <IconButton label="Skrýt První kroky" icon={X} onClick={dismiss} />
        </div>
        <div className="gs-bar" aria-hidden="true"><i style={{ width: `${Math.round((done / items.length) * 100)}%` }} /></div>
        {allDone ? (
          <div className="gs-head">
            <p className="gs-done">Hotovo. Základy máš vyzkoušené.</p>
            <Button variant="secondary" size="sm" onClick={dismiss}>Skrýt kartu</Button>
          </div>
        ) : (
          <ul className="gs-list">
            {items.map((item) => (
              <li key={item.id} data-done={item.done || undefined}>
                <span className="gs-mark" aria-hidden="true">{item.done && <Check size={13} strokeWidth={2.5} />}</span>
                <span className="gs-text">{item.text}<span className="ag-sr">{item.done ? " – hotovo" : ""}</span></span>
                {!item.done && <Button variant="ghost" size="sm" onClick={() => open(item)}>{item.actionLabel}</Button>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </DesignRoot>
  );
}
