// Úkoly, které zůstaly jen v tomto zařízení (bez signálu). Po každém úspěšném načtení
// dat se zkusí odeslat samy; lišta dává jistotu, že se neztratily, a ruční ovládání.
import React, { useEffect, useRef, useState } from "react";
import { CloudOff, X } from "lucide-react";
import { DesignRoot } from "../design/DesignRoot.jsx";
import { Dialog } from "../design/Controls.jsx";
import Button from "./ui/Button.jsx";
import { useApp } from "../context/AppContext.jsx";
import "../boot/update.css";

const countLabel = (n) => (n === 1 ? "1 úkol čeká" : n < 5 ? `${n} úkoly čekají` : `${n} úkolů čeká`);

export default function UnsavedTasksBar() {
  const { uiSettings, unsavedTasks, retryUnsavedTasks, discardUnsavedTask, dataLoadedAt, canEditContent } = useApp();
  const [hiddenFor, setHiddenFor] = useState(0);
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const retryRef = useRef(retryUnsavedTasks);
  retryRef.current = retryUnsavedTasks;
  const count = unsavedTasks.length;

  useEffect(() => {
    if (dataLoadedAt && canEditContent) retryRef.current({ silent: true });
  }, [dataLoadedAt, canEditContent]);

  if (!count) return null;

  const send = async () => {
    setSending(true);
    try { await retryUnsavedTasks(); } finally { setSending(false); }
  };

  return (
    <DesignRoot settings={uiSettings} className="upd-root">
      {hiddenFor !== count && !open && (
        <div className="upd-bar uns-bar" role="status">
          <span className="upd-mark" aria-hidden="true"><CloudOff size={18} strokeWidth={1.75} /></span>
          <span className="upd-text">
            <strong>{countLabel(count)} na odeslání</strong>
            <span>Uložené v tomto zařízení. Odešlou se, až bude spojení.</span>
          </span>
          <span className="upd-actions">
            <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>Zobrazit</Button>
            <Button variant="primary" size="sm" onClick={send} loading={sending}>Odeslat</Button>
            <Button variant="ghost" size="sm" aria-label="Skrýt" onClick={() => setHiddenFor(count)}><X size={16} aria-hidden="true" /></Button>
          </span>
        </div>
      )}
      <Dialog open={open} title="Neodeslané úkoly" onClose={() => setOpen(false)}>
        <ul className="uns-list">
          {unsavedTasks.map((task) => (
            <li key={task.id}>
              <span>{task.title || "Bez názvu"}</span>
              <Button variant="ghost" size="sm" onClick={() => discardUnsavedTask(task.id)}>Zahodit</Button>
            </li>
          ))}
        </ul>
        <Button variant="primary" onClick={send} loading={sending}>Odeslat vše</Button>
      </Dialog>
    </DesignRoot>
  );
}
