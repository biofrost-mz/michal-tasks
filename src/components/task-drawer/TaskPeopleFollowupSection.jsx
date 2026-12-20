import React from "react";
import { Hourglass } from "lucide-react";
import { Button } from "../ui/index.js";
import Icon from "../Icon.jsx";
import { taskDetailPilot } from "../tasks/taskPilot.js";
import { allowed } from "../../context/workspacePreferences.js";

export default function TaskPeopleFollowupSection({
  task,
  canEditContent,
  space,
  waitingForDraft,
  setWaitingForDraft,
  newCollab,
  setNewCollab,
  onAddCollaborator,
  onRemoveCollaborator,
  onUpdate,
  onOpenWaitingModal,
  followupTone,
  setFollowupTone,
  followupLoading,
  followupDraft,
  setFollowupDraft,
  recordingFollowup,
  onGenerateFollowup,
  onCopyFollowup,
  onRecordFollowupSent,
}) {
  return (
    <div className="detail-sect td-people">
      <div className="detail-h">{taskDetailPilot ? "Lidé a komunikace" : "Lidé & stav čekání"}</div>
      {taskDetailPilot && (
        <div className="td-communication">
          <Button variant="secondary" disabled={!canEditContent} onClick={onOpenWaitingModal}>
            <Hourglass size={16} /> Upravit čekání
          </Button>
        </div>
      )}
      {!taskDetailPilot && (
        <div className="row" style={{ gap: 8, marginBottom: 10 }}>
          <input
            className="detail-input"
            value={waitingForDraft}
            disabled={!canEditContent}
            onChange={(e) => setWaitingForDraft(e.target.value)}
            onBlur={() => {
              if (!canEditContent) return;
              const next = waitingForDraft.trim() || null;
              if (next !== (task.waitingFor ?? null)) onUpdate({ waitingFor: next });
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && canEditContent) {
                e.preventDefault();
                const next = waitingForDraft.trim() || null;
                if (next !== (task.waitingFor ?? null)) onUpdate({ waitingFor: next });
              }
            }}
            placeholder="Čeká na… (např. reakce mailem od Malone)"
          />
          {waitingForDraft && canEditContent && (
            <button
              type="button"
              className="btn"
              onClick={() => { setWaitingForDraft(""); onUpdate({ waitingFor: null }); }}
              title="Vymazat čekání"
              style={{ flexShrink: 0 }}
            >
              ×
            </button>
          )}
        </div>
      )}

      {(task.collaborators || []).length > 0 && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
          {(task.collaborators || []).map((person) => (
            <span
              key={person}
              style={{
                display: "inline-flex", alignItems: "center", gap: 6,
                padding: "3px 9px", borderRadius: 999,
                background: "var(--bg-2)", border: "1px solid var(--border)",
                fontSize: 12, color: "var(--text)",
              }}
            >
              <span>👥 {person}</span>
              {canEditContent && (
                <button
                  type="button"
                  onClick={() => onRemoveCollaborator(person)}
                  style={{ background: "none", border: "none", color: "var(--text-3)", cursor: "pointer", padding: 0, lineHeight: 1 }}
                  title="Odebrat"
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      {canEditContent && (
        <div className="row" style={{ gap: 8 }}>
          <input
            className="detail-input"
            value={newCollab}
            onChange={(e) => setNewCollab(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onAddCollaborator(); } }}
            placeholder="Kdo na tom pracuje… (Enter přidá jméno)"
          />
          <button type="button" className="btn" onClick={onAddCollaborator} style={{ flexShrink: 0 }}>+</button>
        </div>
      )}

      {(task.status === "waiting" || Boolean(task.waitingFor || waitingForDraft.trim())) && (
        <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px dashed var(--border-soft)", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <div style={{ display: "flex", gap: 4, background: "var(--bg-2)", padding: 2, borderRadius: 8, border: "1px solid var(--border-soft)" }}>
              <button
                type="button"
                onClick={() => setFollowupTone("friendly")}
                style={{
                  padding: "3px 9px", borderRadius: 6, fontSize: 11.5, fontWeight: 600, border: "none", cursor: "pointer",
                  background: followupTone === "friendly" ? "var(--surface)" : "transparent",
                  color: followupTone === "friendly" ? "var(--text)" : "var(--text-3)",
                }}
              >
                Tykání
              </button>
              <button
                type="button"
                onClick={() => setFollowupTone("formal")}
                style={{
                  padding: "3px 9px", borderRadius: 6, fontSize: 11.5, fontWeight: 600, border: "none", cursor: "pointer",
                  background: followupTone === "formal" ? "var(--surface)" : "transparent",
                  color: followupTone === "formal" ? "var(--text)" : "var(--text-3)",
                }}
              >
                Vykání
              </button>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn"
                onClick={onGenerateFollowup}
                disabled={followupLoading || !allowed(space, "follow", task.projectId)}
                title={allowed(space, "follow", task.projectId) ? undefined : "Vypnuto v předvolbách prostoru"}
                style={{ fontSize: 12 }}
              >
                <Icon name="sparkles" size={12} color="var(--accent)" /> {followupLoading ? "Píšu návrh…" : "Napsat follow-up"}
              </button>
              <button
                type="button"
                className="btn"
                onClick={onRecordFollowupSent}
                disabled={!canEditContent || recordingFollowup}
                style={{ fontSize: 12 }}
              >
                <Icon name="check" size={12} color="currentColor" /> {recordingFollowup ? "Ukládám…" : "Zaznamenat odeslání"}
              </button>
            </div>
          </div>

          {followupDraft && (
            <div style={{ padding: "10px 12px", borderRadius: 10, background: "var(--bg-2)", border: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5 }}>
              {followupDraft.subject && (
                <div style={{ fontWeight: 600, color: "var(--text)" }}>Předmět: {followupDraft.subject}</div>
              )}
              <div style={{ whiteSpace: "pre-wrap", color: "var(--text-2)", lineHeight: 1.45 }}>{followupDraft.body}</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end", marginTop: 2 }}>
                <button type="button" className="btn" onClick={() => setFollowupDraft(null)} style={{ fontSize: 11.5 }}>Zavřít</button>
                <button type="button" className="btn primary" onClick={onCopyFollowup} style={{ fontSize: 11.5 }}>Kopírovat zprávu</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
