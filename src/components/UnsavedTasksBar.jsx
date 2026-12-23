// Změny, které zůstaly jen v tomto zařízení (bez signálu). Odesílají se samy (src/offline/useOutbox.js);
// lišta dává jistotu, že se neztratily, a ruční ovládání.
import React, { useEffect, useRef, useState } from "react";
import { CloudOff, X } from "lucide-react";
import { DesignRoot } from "../design/DesignRoot.jsx";
import { Dialog } from "../design/Controls.jsx";
import Button from "./ui/Button.jsx";
import { useApp } from "../context/AppContext.jsx";
import { waitingLabel, waitingRows } from "../offline/waitingRows.js";
import "../boot/update.css";

export default function UnsavedTasksBar() {
  const { uiSettings, unsavedTasks, waitingChanges, flushChanges, discardUnsavedTask, tasks, deletedTasks, quickTodos } = useApp();
  const [hiddenFor, setHiddenFor] = useState(0);
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const rows = waitingRows({ unsavedTasks, waitingChanges, tasks: [...tasks, ...deletedTasks], quickTodos });
  const count = rows.length;

  // Hlášky se skládají nad lištu, jinak by ji překryly.
  const bar = useRef(null);
  const shown = count > 0 && hiddenFor !== count && !open;
  useEffect(() => {
    if (!shown || !bar.current) return undefined;
    const style = document.documentElement.style;
    style.setProperty("--toast-lift", `${bar.current.offsetHeight + 12}px`);
    return () => style.removeProperty("--toast-lift");
  }, [shown]);

  if (!count) return null;

  const send = async () => {
    setSending(true);
    try { await flushChanges({ silent: false }); } finally { setSending(false); }
  };

  return (
    <DesignRoot settings={uiSettings} className="upd-root">
      {shown && (
        <div ref={bar} className="upd-bar uns-bar" role="status">
          <span className="upd-mark" aria-hidden="true"><CloudOff size={18} strokeWidth={1.75} /></span>
          <span className="upd-text">
            <strong>{waitingLabel(rows)} na odeslání</strong>
            <span>Uložené v tomto zařízení. Odešlou se, až bude spojení.</span>
          </span>
          <span className="upd-actions">
            <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>Zobrazit</Button>
            <Button variant="primary" size="sm" onClick={send} loading={sending}>Odeslat</Button>
            <Button variant="ghost" size="sm" aria-label="Skrýt" onClick={() => setHiddenFor(count)}><X size={16} aria-hidden="true" /></Button>
          </span>
        </div>
      )}
      <Dialog open={open} title="Čeká na odeslání" onClose={() => setOpen(false)}>
        <ul className="uns-list">
          {rows.map((row) => (
            <li key={row.id}>
              <span>{row.title}</span>
              {row.isNewTask
                ? <Button variant="ghost" size="sm" onClick={() => discardUnsavedTask(row.id)}>Zahodit</Button>
                : <small>{row.what}</small>}
            </li>
          ))}
        </ul>
        <Button variant="primary" onClick={send} loading={sending}>Odeslat vše</Button>
      </Dialog>
    </DesignRoot>
  );
}
