import React, { useEffect, useReducer } from "react";
import { readSyncLog } from "../../offline/syncLog.js";

export default function SyncHistory({ scope }) {
  const [, refresh] = useReducer(n => n + 1, 0);
  useEffect(() => {
    window.addEventListener("zentero-sync-log", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("zentero-sync-log", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  const rows = readSyncLog(scope);
  if (!rows.length) return <p>Žádné zaznamenané potíže.</p>;
  return <details>
    <summary style={{ cursor: "pointer", paddingBlock: 12 }}>Historie neúspěšných pokusů ({rows.length})</summary>
    {rows.map((r, i) => <div key={i} style={{ borderTop: "1px solid var(--border)", paddingBlock: 10 }}>
      <strong>{r.action} · {r.reason}</strong>
      <div style={{ color: "var(--text-3)" }}>{new Date(r.at).toLocaleString("cs-CZ")}{r.waiting && " · odloženo k opakování"}</div>
    </div>)}
  </details>;
}
