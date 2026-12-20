import React, { useState } from "react";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { Button } from "../ui/index.js";
import Icon from "../Icon.jsx";
import { taskDetailPilot } from "../tasks/taskPilot.js";
import { formatDateTime } from "../../locale.js";

export default function TaskPhasesSection({ task, canEditContent, onUpdate, updateTask }) {
  const [newPhase, setNewPhase] = useState("");
  const [phaseMenu, setPhaseMenu] = useState(null);
  const [phaseEdit, setPhaseEdit] = useState(null);
  const [phaseText, setPhaseText] = useState("");

  const addPhase = () => {
    const text = newPhase.trim();
    if (!text || !canEditContent) return;
    const next = [
      ...(task.phases || []),
      { id: crypto.randomUUID?.() || String(Date.now()), text, date: Date.now() },
    ];
    onUpdate({ phases: next });
    setNewPhase("");
  };

  return (
    <div className="detail-sect td-phases">
      <div className="detail-h">Průběh a fáze</div>

      {(task.phases || []).length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 10 }}>
          {(task.phases || []).slice().reverse().map((ph) => (
            <div
              key={ph.id}
              style={{
                padding: "10px 14px",
                background: "var(--bg-2)",
                borderRadius: "var(--r, 14px)",
                border: "1px solid var(--border-soft)",
                display: "flex", gap: 10, alignItems: "flex-start",
              }}
            >
              <div style={{ flex: 1 }}>
                {taskDetailPilot && canEditContent && phaseEdit === ph.id ? (
                  <div className="td-dialog-stack">
                    <textarea className="detail-input" value={phaseText} onChange={(e) => setPhaseText(e.target.value)} rows={2} />
                    <div className="row">
                      <Button variant="secondary" onClick={() => setPhaseEdit(null)}>Zrušit</Button>
                      <Button
                        disabled={!phaseText.trim()}
                        onClick={async () => {
                          const result = await updateTask(task.id, (current) => ({
                            phases: (current.phases || []).map((p) => (p.id === ph.id ? { ...p, text: phaseText.trim() } : p)),
                          }));
                          if (result?.ok) setPhaseEdit(null);
                        }}
                      >
                        Uložit
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: 13, lineHeight: 1.4, overflowWrap: "anywhere" }}>{ph.text}</div>
                )}
                <div style={{ fontFamily: "var(--mono)", fontSize: 12, color: "var(--text-3)", marginTop: 4 }}>
                  {formatDateTime(ph.date)}
                </div>
              </div>
              {taskDetailPilot && canEditContent && (
                <div className="td-sub-menu">
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label="Možnosti fáze"
                    onClick={() => setPhaseMenu(phaseMenu === ph.id ? null : ph.id)}
                  >
                    <MoreHorizontal size={17} />
                  </button>
                  {phaseMenu === ph.id && (
                    <div className="td-inline-menu">
                      <button type="button" onClick={() => { setPhaseText(ph.text); setPhaseEdit(ph.id); setPhaseMenu(null); }}>
                        <Pencil size={14} /> Upravit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPhaseMenu(null);
                          updateTask(task.id, (current) => ({ phases: (current.phases || []).filter((x) => x.id !== ph.id) }));
                        }}
                      >
                        <Trash2 size={14} /> Smazat
                      </button>
                    </div>
                  )}
                </div>
              )}
              {!taskDetailPilot && canEditContent && (
                <button
                  className="icon-btn"
                  onClick={() => {
                    const next = (task.phases || []).filter((x) => x.id !== ph.id);
                    onUpdate({ phases: next });
                  }}
                  title="Smazat"
                >
                  <Icon name="x" size={14} color="var(--text-3)" strokeWidth={2} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {canEditContent && (
        <div className="row" style={{ gap: 8 }}>
          <input
            className="detail-input"
            value={newPhase}
            onChange={(e) => setNewPhase(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") addPhase(); }}
            placeholder="Nová fáze / záznam průběhu…"
          />
          <button className="btn primary" onClick={addPhase} style={{ flexShrink: 0 }}>+</button>
        </div>
      )}
    </div>
  );
}
