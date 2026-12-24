import React, { useState } from 'react'
import { useApp } from '../context/AppContext.jsx'
import Icon from './Icon.jsx'
import { getRelatedNotes, stripNotePlainText } from '../services/noteRelationsService.js'

export default function NotesMiniList({ taskId, projectId }) {
  const { notes, addNote, openNote, activeWorkspaceId, canEditContent } = useApp();
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const relevant = getRelatedNotes(notes, {
    taskId,
    projectId,
    workspaceId: activeWorkspaceId,
    includeArchived: false,
  });

  const handleCreate = () => {
    const trimmed = newTitle.trim();
    if (canEditContent === false || !trimmed) return;
    const n = addNote({ title: trimmed, primaryTaskId: taskId || null, primaryProjectId: projectId || null });
    setNewTitle("");
    setCreating(false);
    if (n?.id) openNote(n.id);
  };

  return (
    <div>
      {relevant.length === 0 && (
        <div style={{ color: "var(--text-3)", fontSize: "var(--zf-2)", marginBottom: 8 }}>Zatím žádné poznámky</div>
      )}
      {relevant.map((n) => (
        <div
          key={n.id}
          onClick={() => openNote(n.id)}
          style={{ padding: "10px 12px", minHeight: 48, borderRadius: "var(--zr-2)", background: "var(--surface)", border: "1px solid var(--border-soft)", marginBottom: 5, cursor: "pointer" }}
          onMouseEnter={(e) => (e.currentTarget.style.borderColor = "var(--accent-2)")}
          onMouseLeave={(e) => (e.currentTarget.style.borderColor = "var(--border-soft)")}
        >
          <div style={{ fontSize: "var(--zf-3)", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              {n.pinned && <Icon name="pin" size={10} color="var(--accent)" strokeWidth={2} />}
              {n.title || <em style={{ fontWeight: 400, color: "var(--text-3)" }}>Bez názvu</em>}
            </span>
          </div>
          {n.content && (
            <div style={{ fontSize: "var(--zf-2)", color: "var(--text-3)", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {stripNotePlainText(n.content)}
            </div>
          )}
        </div>
      ))}
      {canEditContent !== false && (
        creating ? (
          <div className="td-note-create">
            <input
              autoFocus
              className="detail-input"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && newTitle.trim()) { e.preventDefault(); handleCreate(); }
                if (e.key === "Escape") { e.stopPropagation(); setCreating(false); setNewTitle(""); }
              }}
              placeholder="Název poznámky…"
              aria-label="Název nové poznámky"
            />
            <div className="td-note-create-actions">
              <button
                type="button"
                className="td-link-btn is-muted"
                onClick={() => { setCreating(false); setNewTitle(""); }}
              >
                Zrušit
              </button>
              <button
                type="button"
                className="td-primary-pill"
                disabled={!newTitle.trim()}
                onClick={handleCreate}
              >
                Vytvořit
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="td-context-add"
            onClick={() => setCreating(true)}
            style={{ width: "100%", padding: "6px 12px", minHeight: 44, borderRadius: "var(--zr-2)", border: "1px dashed var(--border-soft)", background: "transparent", color: "var(--text-3)", fontSize: "var(--zf-2)", marginTop: 2 }}
            onMouseEnter={(e) => (e.currentTarget.style.color = "var(--accent)")}
            onMouseLeave={(e) => (e.currentTarget.style.color = "var(--text-3)")}
          >
            + Přidat poznámku
          </button>
        )
      )}
    </div>
  );
}
